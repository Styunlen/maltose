import { createHash } from "node:crypto";
import type { LeftSidebarModule } from "@maltose/core/site-config";
import { logger } from "@/lib/logger";

export interface CustomizationPreviewPayload {
  customHeadHtml: string;
  footerCopyright: string;
  footerHtml: string;
  leftSidebarModules: LeftSidebarModule[];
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
    return {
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
  } catch (err) {
    logger.warn(
      { err, module: "customization" },
      "customizer preview draft unavailable; falling back to published options",
    );
    return null;
  }
}
