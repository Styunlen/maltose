import { createHash } from "node:crypto";
import { collectFallbackBlockNames, type SupportedBlock } from "@maltose/blocks";
import { logger } from "@/lib/logger";

export interface BlockAsset {
  handle: string;
  src: string;
  version?: string;
  /** `module` for `viewScriptModule`, empty/classic otherwise. */
  type?: string;
}

export interface BlockAssetBundle {
  styles: BlockAsset[];
  scripts: BlockAsset[];
}

const EMPTY: BlockAssetBundle = { styles: [], scripts: [] };
const TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, { at: number; value: BlockAssetBundle }>();

/** WP origin derived from the GraphQL endpoint (strip the /graphql suffix). */
function wpBaseUrl(): string {
  const url = process.env.WORDPRESS_API_URL || "https://styunlen.cn/graphql";
  return url.replace(/\/graphql\/?$/, "");
}

/** Same signature scheme as the GraphQL proxy; front-end asset endpoint. */
function signedHeaders(): Record<string, string> | null {
  const secret = process.env.WP_GRAPHQL_SECRET_KEY;
  if (!secret || secret.includes("change-me")) return null;
  const timestamp = String(Math.floor(Date.now() / 1000));
  return {
    "X-Maltose-Timestamp": timestamp,
    "X-Maltose-Signature": createHash("sha256")
      .update(secret + timestamp)
      .digest("hex"),
  };
}

/**
 * Stylesheets the *fallback* blocks need (plugin blocks we have no component
 * for). Core blocks are styled by our own theme, so they are not requested —
 * this keeps `wp-block-library` out of the page and avoids resetting the
 * design.
 *
 * Best effort: if the theme endpoint is missing (older deployment) the article
 * still renders through the HTML fallback, just without plugin CSS.
 */
export async function getBlockAssetsForBlocks(
  blocks: SupportedBlock[],
): Promise<BlockAssetBundle> {
  const names = collectFallbackBlockNames(blocks);
  if (names.length === 0) return EMPTY;

  const key = [...names].sort().join(",");
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;

  try {
    const res = await fetch(
      `${wpBaseUrl()}/wp-json/maltose/v1/block-assets?names=${encodeURIComponent(key)}&_=${Date.now()}`,
      { signal: AbortSignal.timeout(4000) },
    );
    if (!res.ok) throw new Error(`block-assets ${res.status}`);
    const data = (await res.json()) as Partial<BlockAssetBundle>;
    const value: BlockAssetBundle = {
      styles: Array.isArray(data.styles) ? data.styles : [],
      scripts: Array.isArray(data.scripts) ? data.scripts : [],
    };
    cache.set(key, { at: Date.now(), value });
    return value;
  } catch (err) {
    logger.warn(
      { err, module: "block-assets" },
      "block asset bridge unavailable; falling back to local styles",
    );
    cache.set(key, { at: Date.now(), value: EMPTY });
    return EMPTY;
  }
}

const inlineCache = new Map<string, { at: number; css: string }>();
const INLINE_TTL_MS = 12 * 60 * 60 * 1000;

/**
 * Per-block CSS, inlined (mirrors WordPress' `wp_maybe_inline_styles()` when
 * `should_load_separate_core_block_assets()` is on).
 *
 * The live WP site ships ~19 `<style id="wp-block-*-inline-css">` blocks and
 * only two external stylesheets, because small block styles are inlined
 * instead of linked. We ask the theme's REST bridge for the handles of the
 * blocks actually used by this post, fetch those files, and return one string.
 *
 * Empty string means "bridge unavailable" — callers fall back to the global
 * `/api/block-library` stylesheet.
 */
export async function getInlineBlockStyles(
  blocks: { name?: string | null }[],
): Promise<string> {
  const names = [...new Set(blocks.map((block) => block?.name).filter(Boolean))] as string[];
  if (names.length === 0) return "";

  const nameKey = [...names].sort().join(",");
  const cached = inlineCache.get(nameKey);
  if (cached && Date.now() - cached.at < INLINE_TTL_MS) return cached.css;

  try {
    const res = await fetch(
      `${wpBaseUrl()}/wp-json/maltose/v1/block-assets?includeGlobal=1&names=${encodeURIComponent(nameKey)}&_=${Date.now()}`,
      { signal: AbortSignal.timeout(4000) },
    );
    if (!res.ok) throw new Error(`block-assets ${res.status}`);
    const data = (await res.json()) as {
      styles?: BlockAsset[];
      cacheVersion?: string;
    };
    const styles = Array.isArray(data.styles) ? data.styles : [];
    // WP/theme/plugin upgrades rewrite block CSS in place; key on the opaque
    // version token so a stale copy cannot survive for 12h.
    const key = `${data.cacheVersion ?? "unknown"}|${nameKey}`;

    const parts = await Promise.all(
      styles.map(async (asset) => {
        try {
          const cssRes = await fetch(asset.src, {
            signal: AbortSignal.timeout(4000),
          });
          if (!cssRes.ok) return "";
          const css = await cssRes.text();
          // @charset is only valid at the very start of a stylesheet.
          return css.replace(/^\uFEFF?@charset[^;]+;\s*/i, "");
        } catch {
          return "";
        }
      }),
    );

    const css = parts.filter(Boolean).join("\n");
    inlineCache.set(key, { at: Date.now(), css });
    return css;
  } catch (err) {
    logger.warn(
      { err, module: "block-assets" },
      "inline block styles unavailable; falling back to the global sheet",
    );
    return "";
  }
}

/**
 * Build the `<script>` tags for plugin blocks that need client-side behaviour.
 * Pure so it can be unit-tested without rendering a page.
 *
 * - de-duplicates by handle (a page can reference the same block twice)
 * - skips anything that is not an absolute http(s) URL
 * - emits `type="module"` for `viewScriptModule`, classic otherwise
 * - interleaves WordPress inline scripts in print order:
 *   localized `data` → `before` → external tag → `after`
 */
export function buildScriptTags(
  assets: BlockAsset[],
  inlineScripts: InlineScript[] = [],
): string {
  const byHandle = new Map<string, InlineScript[]>();
  for (const inline of inlineScripts) {
    if (!inline?.handle || typeof inline.code !== "string") continue;
    if (!inline.code.trim()) continue;
    const list = byHandle.get(inline.handle) ?? [];
    list.push(inline);
    byHandle.set(inline.handle, list);
  }
  const emitInline = (
    handle: string,
    position: InlineScript["position"],
  ): string =>
    (byHandle.get(handle) ?? [])
      .filter((inline) => inline.position === position)
      .map(
        (inline) =>
          `<script>${inline.code.replace(/<\/script/gi, "<\\/script")}</script>`,
      )
      .join("");

  const seen = new Set<string>();
  const tags: string[] = [];
  for (const asset of assets) {
    if (!asset?.src || !asset.handle || seen.has(asset.handle)) continue;
    if (!/^https?:\/\//i.test(asset.src)) continue;
    seen.add(asset.handle);
    // WordPress prints these at the end of <body> without `defer`. Kadence's
    // accordion auto-init misbehaves when deferred, so match WP exactly.
    const isModule = (asset.type ?? "").includes("module");
    const attrs = isModule ? ' type="module"' : "";
    tags.push(
      emitInline(asset.handle, "data") +
        emitInline(asset.handle, "before") +
        `<script src="${asset.src.replace(/"/g, "&quot;")}"${attrs}></script>` +
        emitInline(asset.handle, "after"),
    );
  }
  // Inline-only handles (no external src) still need to run.
  for (const handle of byHandle.keys()) {
    if (seen.has(handle)) continue;
    tags.push(
      emitInline(handle, "data") +
        emitInline(handle, "before") +
        emitInline(handle, "after"),
    );
  }
  return tags.join("");
}

export interface InlineScript {
  handle: string;
  /** WordPress print order relative to the external script tag. */
  position: "data" | "before" | "after";
  code: string;
}

export interface PostAssets {
  cacheVersion?: string;
  /** Post modified time; part of the cache key so edits invalidate CSS/HTML. */
  modified?: string;
  styles: BlockAsset[];
  scripts: BlockAsset[];
  inlineStyles: { handle: string; css: string }[];
  /** `wp_localize_script` / `wp_add_inline_script` payloads. */
  inlineScripts?: InlineScript[];
}

const EMPTY_POST_ASSETS: PostAssets = {
  styles: [],
  scripts: [],
  inlineStyles: [],
};
const postCache = new Map<string, { at: number; value: PostAssets }>();
const POST_ASSETS_TTL_MS = 10 * 60 * 1000;

/**
 * Assets WordPress itself would enqueue for a published post.
 *
 * Plugins like Kadence never declare `style`/`viewScript` in block.json; they
 * enqueue while rendering. The theme's `/maltose/v1/post-assets` endpoint runs
 * `do_blocks()` + `wp_enqueue_scripts` for the post and returns the resulting
 * queue (theme assets filtered out). Empty when the endpoint is not deployed.
 */
export async function getPostAssets(
  postId: number,
  options: { modified?: string; cacheVersion?: string } = {},
): Promise<PostAssets> {
  if (!postId) return EMPTY_POST_ASSETS;
  // Content edits change per-instance CSS and localized config; the opaque
  // version token also invalidates when WP/theme/plugins change.
  const key = `${postId}|${options.modified ?? "na"}|${options.cacheVersion ?? "na"}`;
  const cached = postCache.get(key);
  if (cached && Date.now() - cached.at < POST_ASSETS_TTL_MS) return cached.value;

  try {
    const headers = signedHeaders();
    if (!headers) throw new Error("WP_GRAPHQL_SECRET_KEY is not configured");
    // template_redirect endpoint: REST_REQUEST is false, so plugins such as
    // NextGEN enqueue their front-end assets here.
    const res = await fetch(
      `${wpBaseUrl()}/?maltose_post_assets=${postId}${
        options.cacheVersion ? `&v=${encodeURIComponent(options.cacheVersion)}` : ""
      }&_=${Date.now()}`,
      { headers, signal: AbortSignal.timeout(6000) },
    );
    if (!res.ok) throw new Error(`post-assets ${res.status}`);
    const data = (await res.json()) as Partial<PostAssets>;
    // Defence in depth: older deployments returned every core block style.
    // Core blocks are already covered by the per-block inline sheet.
    const keepPluginAsset = (asset: BlockAsset): boolean =>
      !!asset?.handle &&
      !asset.handle.startsWith("wp-block-") &&
      ![
        "wp-block-library",
        "wp-block-library-theme",
        "classic-theme-styles",
        "global-styles",
        "wp-img-auto-sizes-contain",
      ].includes(asset.handle);
    const value: PostAssets = {
      cacheVersion: data.cacheVersion,
      styles: Array.isArray(data.styles) ? data.styles.filter(keepPluginAsset) : [],
      scripts: Array.isArray(data.scripts) ? data.scripts.filter(keepPluginAsset) : [],
      inlineStyles: Array.isArray(data.inlineStyles) ? data.inlineStyles : [],
      inlineScripts: Array.isArray(data.inlineScripts)
        ? data.inlineScripts.filter(
            (inline): inline is InlineScript =>
              !!inline &&
              typeof inline.handle === "string" &&
              typeof inline.code === "string" &&
              inline.code.trim().length > 0 &&
              (inline.position === "data" ||
                inline.position === "before" ||
                inline.position === "after"),
          )
        : [],
      modified: typeof data.modified === "string" ? data.modified : undefined,
    };
    postCache.set(key, { at: Date.now(), value });
    return value;
  } catch (err) {
    logger.warn(
      { err, module: "block-assets" },
      "post assets unavailable; falling back to block handles",
    );
    postCache.set(key, { at: Date.now(), value: EMPTY_POST_ASSETS });
    return EMPTY_POST_ASSETS;
  }
}

/** Inline the post-level stylesheets + `wp_add_inline_style` payloads. */
export async function getInlinePostCss(assets: PostAssets): Promise<string> {
  const parts = await Promise.all(
    assets.styles.map(async (asset) => {
      if (!/^https?:\/\//i.test(asset.src)) return "";
      try {
        const res = await fetch(asset.src, { signal: AbortSignal.timeout(4000) });
        if (!res.ok) return "";
        const css = await res.text();
        return css.replace(/^\uFEFF?@charset[^;]+;\s*/i, "");
      } catch {
        return "";
      }
    }),
  );
  for (const inline of assets.inlineStyles) {
    if (inline?.css) parts.push(inline.css);
  }
  return parts.filter(Boolean).join("\n");
}
