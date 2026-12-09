import { collectFallbackBlockNames, type SupportedBlock } from "@maltose/blocks";
import { logger } from "@/lib/logger";

export interface BlockAsset {
  handle: string;
  src: string;
  version?: string;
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
      `${wpBaseUrl()}/wp-json/maltose/v1/block-assets?names=${encodeURIComponent(key)}`,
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
      `${wpBaseUrl()}/wp-json/maltose/v1/block-assets?includeGlobal=1&names=${encodeURIComponent(nameKey)}`,
      { signal: AbortSignal.timeout(4000) },
    );
    if (!res.ok) throw new Error(`block-assets ${res.status}`);
    const data = (await res.json()) as {
      styles?: BlockAsset[];
      wpVersion?: string;
    };
    const styles = Array.isArray(data.styles) ? data.styles : [];
    // WP upgrades rewrite block CSS in place; key on the version so a stale
    // copy cannot survive for 12h.
    const key = `${data.wpVersion ?? "unknown"}|${nameKey}`;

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
