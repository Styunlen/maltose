import type { APIRoute } from "astro";
import { logger } from "@/lib/logger";

/**
 * Same-origin proxy for WordPress' core block stylesheet.
 *
 * The article page normally inlines the per-block CSS it needs (see
 * `getInlineBlockStyles`), mirroring `wp_maybe_inline_styles()`. This route is
 * the fallback when the theme's REST bridge is unavailable, and it also keeps
 * a version-aware cache:
 *   - WP upgrades rewrite block CSS in place, so the cache is keyed on the
 *     WordPress version reported by `/maltose/v1/block-assets`;
 *   - the version is re-checked at most once a minute, avoiding a REST call on
 *     every request while still picking upgrades up quickly.
 */

const TTL_MS = 12 * 60 * 60 * 1000;
const FAILURE_TTL_MS = 60 * 1000;
const VERSION_CHECK_MS = 60 * 1000;

function wpBaseUrl(): string {
  const url = process.env.WORDPRESS_API_URL || "https://styunlen.cn/graphql";
  return url.replace(/\/graphql\/?$/, "");
}

interface Resolved {
  url: string;
  version: string;
}

let cache: { at: number; css: string; ok: boolean; version: string } | null = null;
let resolved: Resolved | null = null;
let versionCheckedAt = 0;

async function resolveBlockLibraryUrl(): Promise<Resolved> {
  const base = wpBaseUrl();
  try {
    const res = await fetch(
      `${base}/wp-json/maltose/v1/block-assets?includeGlobal=1&_=${Date.now()}`,
      { signal: AbortSignal.timeout(3000) },
    );
    if (res.ok) {
      const data = (await res.json()) as {
        styles?: { handle?: string; src?: string }[];
        cacheVersion?: string;
      };
      const entry = (data.styles ?? []).find(
        (style) => style.handle === "wp-block-library" && style.src,
      );
      if (entry?.src) {
        // With `should_load_separate_core_block_assets()` the handle points at
        // `common.min.css` (shared utilities only, ~4 KB). The fallback page
        // needs the full library (columns, alignwide, image), so use its
        // sibling `style.min.css` — same WP version, same origin.
        return {
          url: entry.src.replace(/common\.min\.css$/, "style.min.css"),
          version: data.cacheVersion ?? "",
        };
      }
    }
  } catch {
    // Theme bridge unavailable — use the canonical path below.
  }
  return {
    url: `${base}/wp-includes/css/dist/block-library/style.min.css`,
    version: "",
  };
}

function cssResponse(css: string, ok: boolean, version: string): Response {
  return new Response(css, {
    status: 200,
    headers: {
      "Content-Type": "text/css; charset=utf-8",
      "Cache-Control": ok ? "public, max-age=43200" : "no-store",
      "X-Maltose-Cache-Version": version || "unknown",
    },
  });
}

export const GET: APIRoute = async () => {
  const now = Date.now();
  const fresh = cache && now - cache.at < (cache.ok ? TTL_MS : FAILURE_TTL_MS);

  if (!resolved || now - versionCheckedAt > VERSION_CHECK_MS) {
    resolved = await resolveBlockLibraryUrl();
    versionCheckedAt = now;
  }

  // Same WP version → the cached bytes are still valid.
  if (fresh && cache && resolved.version === cache.version) {
    return cssResponse(cache.css, cache.ok, cache.version);
  }

  try {
    const res = await fetch(resolved.url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`wp-block-library ${res.status}`);
    const css = await res.text();
    cache = { at: now, css, ok: true, version: resolved.version };
    return cssResponse(css, true, resolved.version);
  } catch (err) {
    logger.warn(
      { err, module: "block-library-css" },
      "wp-block-library proxy failed",
    );
    if (cache?.ok) return cssResponse(cache.css, true, cache.version);
    cache = {
      at: now,
      css: "/* wp-block-library unavailable */\n",
      ok: false,
      version: resolved.version,
    };
    return cssResponse(cache.css, false, cache.version);
  }
};
