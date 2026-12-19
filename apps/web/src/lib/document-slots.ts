import { createHash } from "node:crypto";
import type { HeadPolicy, HeadTag } from "@/lib/head-merge";
import { logger } from "@/lib/logger";

/**
 * Document shell slots from WordPress (ADR-0067).
 *
 * This is the single source of truth for every piece of WordPress-owned
 * markup that lands in the Astro document shell: head tags, body classes,
 * opening body markup, footer markup, shortcode HTML and content filters.
 * The endpoint is signed with the same secret as the GraphQL proxy.
 *
 * Both requests land in the real front-end context (the theme answers them on
 * `template_redirect`, not through a REST route), so `wp_head`/`wp_footer` have
 * actually run:
 * - `postId` → `GET {WP}/?maltose_document=<id>`
 * - `uri`    → `GET {WP}<uri>?maltose_document_uri=1` (archive/home/etc.)
 */
export interface DocumentSlots {
  cacheVersion: string;
  modified: string;
  document: {
    head: HeadTag[];
    bodyClasses: string[];
    bodyOpenHtml: string;
    footerHtml: string;
  };
  headPolicy?: HeadPolicy;
  shortcodesHtml: Record<string, string>;
  contentFilters?: {
    perBlockSafe?: string[];
    documentLevel?: unknown[];
  };
}

export interface DocumentSlotsQuery {
  postId?: number;
  uri?: string;
  modified?: string;
}

const TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, { at: number; value: DocumentSlots }>();

function wpBaseUrl(): string {
  const url = process.env.WORDPRESS_API_URL || "https://styunlen.cn/graphql";
  return url.replace(/\/graphql\/?$/, "");
}

function signature(timestamp: string): string | null {
  const secret = process.env.WP_GRAPHQL_SECRET_KEY;
  if (!secret || secret.includes("change-me")) return null;
  return createHash("sha256").update(secret + timestamp).digest("hex");
}

function endpointFor(
  query: DocumentSlotsQuery,
  timestamp: string,
): string | null {
  if (query.postId) {
    return `${wpBaseUrl()}/?maltose_document=${query.postId}&_=${timestamp}`;
  }
  if (query.uri) {
    const url = new URL(query.uri, wpBaseUrl());
    url.searchParams.set("maltose_document_uri", "1");
    url.searchParams.set("_", timestamp);
    return url.toString();
  }
  return null;
}

function cacheKeyFor(query: DocumentSlotsQuery): string | null {
  const id = query.postId
    ? `post:${query.postId}`
    : query.uri
      ? `uri:${query.uri}`
      : null;
  if (!id) return null;
  return `${id}|${query.modified ?? "na"}`;
}

export async function getDocumentSlots(
  query: DocumentSlotsQuery = {},
): Promise<DocumentSlots | null> {
  const key = cacheKeyFor(query);
  if (!key) return null;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;

  const timestamp = String(Math.floor(Date.now() / 1000));
  const sig = signature(timestamp);
  if (!sig) {
    logger.warn(
      { module: "document-slots" },
      "WP_GRAPHQL_SECRET_KEY unavailable; skipping document slots",
    );
    return null;
  }
  const endpoint = endpointFor(query, timestamp);
  if (!endpoint) return null;

  try {
    const res = await fetch(endpoint, {
      headers: {
        "X-Maltose-Timestamp": timestamp,
        "X-Maltose-Signature": sig,
      },
      // Never follow redirects: a canonical redirect to the public domain
      // used to re-enter Astro SSR and recursively call getDocumentSlots().
      redirect: "manual",
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`document-slots ${res.status}`);
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.toLowerCase().includes("application/json")) {
      throw new Error(`document-slots non-json ${res.status}`);
    }
    const data = (await res.json()) as Partial<DocumentSlots>;
    const doc = data.document;
    if (!doc || typeof doc !== "object") throw new Error("invalid document slots");

    const value: DocumentSlots = {
      cacheVersion: String(data.cacheVersion ?? ""),
      modified: String(data.modified ?? ""),
      document: {
        head: Array.isArray(doc.head) ? doc.head : [],
        bodyClasses: Array.isArray(doc.bodyClasses)
          ? doc.bodyClasses.map(String)
          : [],
        bodyOpenHtml: String(doc.bodyOpenHtml ?? ""),
        footerHtml: String(doc.footerHtml ?? ""),
      },
      shortcodesHtml:
        data.shortcodesHtml && typeof data.shortcodesHtml === "object"
          ? (data.shortcodesHtml as Record<string, string>)
          : {},
      contentFilters: data.contentFilters,
      headPolicy: data.headPolicy,
    };
    cache.set(key, { at: Date.now(), value });
    return value;
  } catch (err) {
    logger.warn(
      { err, module: "document-slots" },
      "document slots unavailable; falling back to block-only rendering",
    );
    return null;
  }
}
