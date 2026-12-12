import { createHash } from "node:crypto";
import type { InlineScript } from "@/lib/block-assets";
import type { HeadPolicy, HeadTag } from "@/lib/head-merge";
import { logger } from "@/lib/logger";

/**
 * Document shell slots from WordPress (ADR-0067).
 *
 * The endpoint is signed with the same secret as the GraphQL proxy. The body
 * is intentionally absent: it stays on the GraphQL block renderer. We consume
 * body classes/open, shortcode-only block HTML and footer-localized inline
 * configs; raw head/footer are kept for the upcoming head-policy work.
 */
export interface DocumentSlots {
  cacheVersion: string;
  modified: string;
  document: {
    headHtml?: string;
    head?: HeadTag[];
    bodyClasses: string[];
    bodyOpenHtml: string;
    footerHtml: string;
  };
  headPolicy?: HeadPolicy;
  shortcodesHtml: Record<string, string>;
  inlineScripts: InlineScript[];
  contentFilters?: {
    perBlockSafe?: string[];
    documentLevel?: unknown[];
  };
}

const TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, { at: number; value: DocumentSlots }>();
const headCache = new Map<string, { at: number; value: FrontendHead }>();

export interface FrontendHead {
  cacheVersion: string;
  modified: string;
  head: HeadTag[];
  headPolicy?: HeadPolicy;
}

function wpBaseUrl(): string {
  const url = process.env.WORDPRESS_API_URL || "https://styunlen.cn/graphql";
  return url.replace(/\/graphql\/?$/, "");
}

function signature(timestamp: string): string | null {
  const secret = process.env.WP_GRAPHQL_SECRET_KEY;
  if (!secret || secret.includes("change-me")) return null;
  return createHash("sha256").update(secret + timestamp).digest("hex");
}

export async function getFrontendHeadByUri(
  uri: string,
  modified?: string,
): Promise<FrontendHead | null> {
  if (!uri) return null;
  const key = `${uri}|${modified ?? "na"}`;
  const cached = headCache.get(key);
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;

  const timestamp = String(Math.floor(Date.now() / 1000));
  const sig = signature(timestamp);
  if (!sig) return null;
  try {
    const url = new URL(uri, wpBaseUrl());
    url.searchParams.set("maltose_head_uri", "1");
    url.searchParams.set("_", timestamp);
    const res = await fetch(url.toString(), {
      headers: {
        "X-Maltose-Timestamp": timestamp,
        "X-Maltose-Signature": sig,
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`frontend-head-uri ${res.status}`);
    const data = (await res.json()) as Partial<FrontendHead>;
    if (!Array.isArray(data.head)) throw new Error("invalid frontend head");
    const value: FrontendHead = {
      cacheVersion: String(data.cacheVersion ?? ""),
      modified: String(data.modified ?? ""),
      head: data.head as HeadTag[],
      headPolicy: data.headPolicy,
    };
    headCache.set(key, { at: Date.now(), value });
    return value;
  } catch (err) {
    logger.warn(
      { err, module: "document-slots" },
      "frontend head by URI unavailable; falling back to asset bridge",
    );
    return null;
  }
}

export async function getFrontendHead(
  postId: number,
  modified?: string,
): Promise<FrontendHead | null> {
  if (!postId) return null;
  const key = `${postId}|${modified ?? "na"}`;
  const cached = headCache.get(key);
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;

  const timestamp = String(Math.floor(Date.now() / 1000));
  const sig = signature(timestamp);
  if (!sig) return null;
  try {
    const res = await fetch(
      `${wpBaseUrl()}/?maltose_head=${postId}&_=${timestamp}`,
      {
        headers: {
          "X-Maltose-Timestamp": timestamp,
          "X-Maltose-Signature": sig,
        },
        signal: AbortSignal.timeout(6000),
      },
    );
    if (!res.ok) throw new Error(`frontend-head ${res.status}`);
    const data = (await res.json()) as Partial<FrontendHead>;
    if (!Array.isArray(data.head)) throw new Error("invalid frontend head");
    const value: FrontendHead = {
      cacheVersion: String(data.cacheVersion ?? ""),
      modified: String(data.modified ?? ""),
      head: data.head as HeadTag[],
      headPolicy: data.headPolicy,
    };
    headCache.set(key, { at: Date.now(), value });
    return value;
  } catch (err) {
    logger.warn(
      { err, module: "document-slots" },
      "frontend head unavailable; falling back to asset bridge",
    );
    return null;
  }
}

export async function getDocumentSlots(
  postId: number,
  modified?: string,
): Promise<DocumentSlots | null> {
  if (!postId) return null;
  const key = `${postId}|${modified ?? "na"}`;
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

  try {
    const res = await fetch(
      `${wpBaseUrl()}/wp-json/maltose/v1/document-slots?postId=${postId}&_=${timestamp}`,
      {
        headers: {
          "X-Maltose-Timestamp": timestamp,
          "X-Maltose-Signature": sig,
        },
        signal: AbortSignal.timeout(6000),
      },
    );
    if (!res.ok) throw new Error(`document-slots ${res.status}`);
    const data = (await res.json()) as Partial<DocumentSlots>;
    const doc = data.document;
    if (!doc || typeof doc !== "object") throw new Error("invalid document slots");

    const value: DocumentSlots = {
      cacheVersion: String(data.cacheVersion ?? ""),
      modified: String(data.modified ?? ""),
      document: {
        headHtml: String(doc.headHtml ?? ""),
        head: Array.isArray((doc as { head?: unknown }).head)
          ? ((doc as { head: HeadTag[] }).head as HeadTag[])
          : [],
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
      inlineScripts: Array.isArray(data.inlineScripts)
        ? data.inlineScripts.filter(
            (script): script is InlineScript =>
              !!script &&
              typeof script.handle === "string" &&
              typeof script.code === "string" &&
              script.code.trim().length > 0 &&
              (script.position === "data" ||
                script.position === "before" ||
                script.position === "after"),
          )
        : [],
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
