import { gql } from "@apollo/client/core";
import type { AstroGlobal } from "astro";
import { client } from "@/api/ssr";
import { logger } from "@/lib/logger";

/**
 * Public HTML cache policy (ADR-0067 / admin "HTML 缓存策略").
 *
 * - `swr`: CDN caches the page for `maxAge` seconds, then serves stale while
 *   revalidating for up to `staleWhileRevalidate` seconds.
 * - `no-cache`: every use must revalidate with the origin (EdgeOne treats it
 *   as a bypass/MISS).
 *
 * User-specific/noindex pages (me/login/search) must not use this helper.
 */
export interface HtmlCachePolicy {
  mode: "swr" | "no-cache";
  maxAge: number;
  staleWhileRevalidate: number;
}

const DEFAULT_POLICY: HtmlCachePolicy = {
  mode: "swr",
  maxAge: 30,
  staleWhileRevalidate: 120,
};

/** Safe fallback when the setting cannot be read: correctness over caching. */
const FAILSAFE_POLICY: HtmlCachePolicy = {
  mode: "no-cache",
  maxAge: 0,
  staleWhileRevalidate: 0,
};

export function cacheControlFor(policy: HtmlCachePolicy): string {
  if (policy.mode === "no-cache") {
    return "no-cache, must-revalidate";
  }
  const maxAge = Math.min(3600, Math.max(1, Math.floor(policy.maxAge)));
  const swr = Math.min(86400, Math.max(0, Math.floor(policy.staleWhileRevalidate)));
  return `public, s-maxage=${maxAge}${
    swr > 0 ? `, stale-while-revalidate=${swr}` : ""
  }`;
}

export async function getHtmlCachePolicy(): Promise<HtmlCachePolicy> {
  try {
    const { data } = await client.query({
      query: gql`
        query HtmlCachePolicy {
          siteConfig {
            htmlCache {
              mode
              maxAge
              staleWhileRevalidate
            }
          }
        }
      `,
      variables: {},
      // Reach LruLink every time (TTL 60s) instead of InMemoryCache.
      fetchPolicy: "no-cache",
    });
    const raw = (data as any)?.siteConfig?.htmlCache;
    if (!raw) return DEFAULT_POLICY;
    return {
      mode: raw.mode === "no-cache" ? "no-cache" : "swr",
      maxAge: Number(raw.maxAge) || DEFAULT_POLICY.maxAge,
      staleWhileRevalidate:
        Number.isFinite(Number(raw.staleWhileRevalidate))
          ? Number(raw.staleWhileRevalidate)
          : DEFAULT_POLICY.staleWhileRevalidate,
    };
  } catch (err) {
    logger.warn(
      { err, module: "html-cache" },
      "HTML cache policy unavailable; falling back to no-cache",
    );
    return FAILSAFE_POLICY;
  }
}

/** Apply the policy to an SSR HTML response. */
export function applyHtmlCacheHeaders(
  Astro: Pick<AstroGlobal, "response">,
  policy: HtmlCachePolicy,
): void {
  Astro.response.headers.set("Cache-Control", cacheControlFor(policy));
}
