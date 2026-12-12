# ADR-0052: SSR Performance Observability and Cold-Start Budget

- Status: Accepted
- Date: 2026-11-30

## Context

The first mobile visit to `/` after a cold cache took ~7.7s TTFB in local
measurement, while the same page served from LruLink took ~43ms. Other pages
with uncached page-specific data were 1–6s. The only timing output was Astro's
dev request log (`POST /api/graphql-proxy 1234ms`) with no operation name,
cache status, or SSR/browser distinction. There was no repeatable page probe.

Root causes found while investigating:

- SSR Apollo used `APP_URL` (a public domain in production) for the loopback
  proxy, so every SSR query left the box and came back through EdgeOne/nginx.
  `getProxyUrl()` already existed for exactly this reason.
- LruLink deduped background revalidations but not concurrent cold misses, so
  `warmCache` and the first page request (and parallel components) fetched the
  same operations multiple times.
- Page data was fetched before `MainLayout`'s three chrome queries, adding a
  serial round; heavy pages issue 7–10 GraphQL operations.
- Homepage and stats pages performed duplicate full post scans for comment
  totals, and low-volatility queries lacked explicit TTLs.

## Decision

### Server

- SSR always uses `getProxyUrl()` (`http://localhost:PORT/api/graphql-proxy`).
  `APP_URL` remains for browser-facing links only.
- `LruLink` shares one in-flight network request per cache key on cold misses;
  every caller still gets its own cache/perf metric.
- `warmCache()` starts when the server process loads (production) and includes
  the layout bundle. Single-flight makes the first request join the warm work
  instead of duplicating it.
- Middleware starts `getLayoutData()` for page requests and stores the promise
  in `Astro.locals`; `MainLayout` awaits it after page data, so the two groups
  overlap. Non-page routes (`/api`, `/_astro`, static extensions) skip it.
- Query bundles: `LayoutBundle`, `CommentUiBundle`, and the shared total-comment
  helper avoid duplicate scans/requests. New queries must have an explicit TTL;
  dev logs a once-per-operation warning when one is missing.
- Nginx gzip covers SSR HTML/XML/JSON payloads; brotli is optional.

### Observability

- `src/lib/perf/context.ts` uses `AsyncLocalStorage` for one perf store per SSR
  request. LruLink records `{op, durationMs, cacheStatus}` for every query.
- Middleware emits `Server-Timing`:

  ```text
  ssr;dur=7753;desc="/"
  gql;dur=4979;desc="7 queries, 0 hits, 0 stale, 7 misses"
  q0;dur=4979;desc="MegaQuery"
  ...
  ```

  and a structured `ssr.perf` log (`route`, `ms`, `queries`, hits/stale/misses,
  slowest). Slow queries (`PERF_SLOW_MS`, default 500ms) log at `warn`; slow
  pages (`PERF_PAGE_SLOW_MS`, default 1000ms) log at `warn`.
  - Astro streams the body: the response header can only include queries that
    finished before the first byte, so a tee logs the complete summary at
    stream end. `?perf=buffer` (used by `pnpm perf --buffer`) buffers the body
    so the header itself carries the full query breakdown.
- `/api/graphql-proxy` extracts the operation name and logs
  `{op, ms, status, bytes}`; its response carries `Server-Timing: proxy`.
- `scripts/perf/pages.mjs` probes a route manifest with a mobile/desktop UA,
  records TTFB/total/size and parses `Server-Timing`. `pnpm perf` prints a table
  or JSON; `pnpm perf:check` compares against `perf/baseline.json` (factor 1.5).

### Cold vs warm

Cold measurements use a restarted **staging** process; production is monitored
warm only. There is deliberately no production cache-clear endpoint.

## Consequences

- Cold-start regressions become visible in structured logs, DevTools
  `Server-Timing`, and a repeatable script; new pages/queries are covered without
  per-page instrumentation.
- The first request after a process start still pays the remaining cold queries
  once; warming before traffic and cached aggregates are the mitigation.
- Bundle queries trade per-field fail-soft for fewer WP bootstraps. Each bundle
  keeps a fallback path or nullable handling where a missing theme field would
  previously degrade gracefully.
- Comment UI cache invalidation must include `CommentUiBundle:` (create,
  update, delete, rebind, history). Layout bundle relies on its 600s TTL.
- Real-user Core Web Vitals (LCP/CLS/INP) are not covered yet; `web-vitals` RUM
  is a future extension, not a replacement for this synthetic/server view.

## Alternatives considered

- Playwright/Lighthouse in CI — captures client metrics but adds a browser
  dependency and noise; deferred until RUM.
- A production cache-clear endpoint for cold tests — rejected (risk > value);
  restart staging instead.
- Keeping separate layout queries — simpler fail-soft, but pays 3 WP bootstraps
  and a serial round on every cold page.
