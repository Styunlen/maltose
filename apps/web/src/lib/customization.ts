import { createHash } from "node:crypto";
import type { LeftSidebarModule } from "@maltose/core/site-config";
import { logger } from "@/lib/logger";

export interface CustomizationNavMenuPreviewNode {
  label: string;
  uri: string;
  url: string;
  order: number;
}

export interface CustomizationNavMenuPreview {
  id: number;
  name: string;
  menuItems: {
    nodes: CustomizationNavMenuPreviewNode[];
  };
}

export interface CustomizationPreviewPayload {
  customHeadHtml: string;
  footerCopyright: string;
  footerHtml: string;
  leftSidebarModules: LeftSidebarModule[];
  /** Omitted by old drafts; `null` means the preview hides the menu. */
  navMenu?: CustomizationNavMenuPreview | null;
}

function normalizePreviewNavMenu(value: unknown): CustomizationNavMenuPreview | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const menuItems = raw.menuItems;
  const rawNodes =
    menuItems && typeof menuItems === "object"
      ? (menuItems as Record<string, unknown>).nodes
      : null;
  const nodes = Array.isArray(rawNodes)
    ? rawNodes
        .filter((node): node is Record<string, unknown> => !!node && typeof node === "object")
        .map((node) => ({
          label: typeof node.label === "string" ? node.label : "",
          uri: typeof node.uri === "string" ? node.uri : "/",
          url: typeof node.url === "string" ? node.url : "",
          order: Number.isFinite(Number(node.order)) ? Number(node.order) : 0,
        }))
    : [];
  return {
    id: Number.isFinite(Number(raw.id)) ? Number(raw.id) : 0,
    name: typeof raw.name === "string" ? raw.name : "",
    menuItems: { nodes },
  };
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

/**
 * Fetch an unsaved Customizer draft payload for iframe preview.
 * Signed with the shared theme secret, same scheme as document slots.
 */
export async function getCustomizationPreview(
  token: string,
): Promise<CustomizationPreviewPayload | null> {
  if (!/^[A-Za-z0-9_-]{16,96}$/.test(token)) return null;
  const timestamp = String(Math.floor(Date.now() / 1000));
  const sig = signature(timestamp);
  if (!sig) {
    logger.warn(
      { module: "customization" },
      "WP_GRAPHQL_SECRET_KEY unavailable; skipping customizer preview",
    );
    return null;
  }
  const endpoint = `${wpBaseUrl()}/wp-json/maltose/v1/customization-preview?token=${encodeURIComponent(token)}&_=${timestamp}`;
  try {
    const res = await fetch(endpoint, {
      headers: {
        "X-Maltose-Timestamp": timestamp,
        "X-Maltose-Signature": sig,
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`customization-preview ${res.status}`);
    const data = (await res.json()) as Partial<CustomizationPreviewPayload>;
    const payload: CustomizationPreviewPayload = {
      customHeadHtml:
        typeof data.customHeadHtml === "string" ? data.customHeadHtml : "",
      footerCopyright:
        typeof data.footerCopyright === "string" ? data.footerCopyright : "",
      footerHtml: typeof data.footerHtml === "string" ? data.footerHtml : "",
      leftSidebarModules: Array.isArray(data.leftSidebarModules)
        ? data.leftSidebarModules
            .filter((item) => item && typeof item === "object")
            .map((item) => ({
              id: String(item.id ?? ""),
              type: String(item.type ?? ""),
              enabled: item.enabled !== false,
              title: String(item.title ?? ""),
              html: String(item.html ?? ""),
            }))
        : [],
    };
    if (Object.prototype.hasOwnProperty.call(data, "navMenu")) {
      payload.navMenu = normalizePreviewNavMenu(data.navMenu);
    }
    return payload;
  } catch (err) {
    logger.warn(
      { err, module: "customization" },
      "customizer preview draft unavailable; falling back to published options",
    );
    return null;
  }
}
