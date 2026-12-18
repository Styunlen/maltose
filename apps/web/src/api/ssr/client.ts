import { tap } from "rxjs";
import {
  ApolloClient,
  ApolloLink,
  InMemoryCache,
  HttpLink,
  gql,
  type DocumentNode,
} from "@apollo/client";
import { loadErrorMessages, loadDevMessages } from "@apollo/client/dev";
import { ErrorLink } from "@apollo/client/link/error";
import {
  CombinedGraphQLErrors,
  CombinedProtocolErrors,
} from "@apollo/client/errors";
import { RetryLink } from "@apollo/client/link/retry";
import { LruLink, attachLruCacheApi, makeCacheKey } from "@/lib/lru-link";
import {
  createCacheStoreSync,
  startCacheRedis,
  startCleanupTimer,
} from "@/lib/cache";
import { logger } from "@/lib/logger";
import { SITE_NAME } from "@/lib/site-meta";
import { getProxyUrl } from "@/lib/graphql-proxy";
import { recordPerfQuery } from "@/lib/perf/context";

const loggerLink = new ApolloLink((operation, forward) => {
  logger.debug({ op: operation.operationName }, "Starting request");
  return forward(operation).pipe(
    tap({
      next: () => {
        logger.debug({ op: operation.operationName }, "Ending request");
      },
    }),
  );
});
const retryLink = new RetryLink({
  delay: {
    initial: 300,
    max: Infinity,
    jitter: true,
  },
  attempts: {
    max: 5,
  },
});
// Log any GraphQL errors, protocol errors, or network error that occurred.
// These are genuine failures → logger.error (feeds the ntfy sink when
// configured, per the alerting design in src/lib/logger.ts).
const errorLink = new ErrorLink(({ error, operation }) => {
  if (CombinedGraphQLErrors.is(error)) {
    error.errors.forEach(({ message, locations, path }) =>
      logger.error({ op: operation.operationName, locations, path }, message),
    );
  } else if (CombinedProtocolErrors.is(error)) {
    error.errors.forEach(({ message, extensions }) =>
      logger.error({ op: operation.operationName, extensions }, message),
    );
  } else {
    logger.error({ err: error, op: operation.operationName }, "network error");
  }
});

// HTTP Link — always the loopback proxy. This module is server-only; using
// APP_URL here would send every SSR query out through the public domain/CDN
// and back into this box (see getProxyUrl's warning in lib/graphql-proxy.ts).
const httpLink = new HttpLink({
  uri: getProxyUrl(),
  credentials: "include",
  headers: {
    "Content-Type": "application/json",
  },
});

// Adds messages only in a dev environment
if (import.meta.env.DEV) {
  loadDevMessages();
  loadErrorMessages();
}

/*
 * In-process LRU cache link (SWR, ADR-0024). All queries flow through it:
 * low-volatility data serves from cache with background revalidation, and
 * read-after-write operations (articles/comments) wait for the network once
 * their entry has expired (STRONG_CONSISTENCY).
 */
const TTL_CONFIG: Record<string, number> = {
  // Site-wide chrome/data: low volatility, changed rarely (weeks). Long TTL +
  // SWR background refresh means these are almost always cache hits; on the
  // rare change the stale copy serves once then refreshes. (ADR-0036 2026-09)
  LayoutQuery: 600,
  LayoutBundle: 600,
  HomeBundle: 180,
  SiteConfig: 600,
  HtmlCachePolicy: 60,
  Announcements: 600,
  MegaQuery: 600,
  TimelinePosts: 600,
  TimelineStats: 600,
  TotalComments: 180,
  PagesCommentCount: 600,
  PostsByMonth: 600,
  MaltoseSettings: 600,
  StatsCategories: 600,
  StatsComments: 600,
  CommentGeoStats: 600,
  StatsContent: 600,
  PreviewByUri: 600,
  SiteSearch: 300,
  // Article queries: every query is SWR now (no strong-consistency wait), so a
  // shorter TTL bounds the stale window while reads still never block — expired
  // entries serve stale + refresh in the background. Comment/post mutations
  // invalidate these prefixes explicitly, so "my own action shows instantly"
  // is guaranteed by invalidation, not TTL.
  GetNodeByURI: 180,
  GetPost: 180,
  HomePosts: 180,
  RandomPosts: 180,
  // Group-chat header/member data changes with comment writes; short TTL and
  // explicit prefix invalidation in the comment create/delete/rebind routes.
  CommentGroupMeta: 60,
  CommentGroupConfig: 300,
  ArticleBundle: 60,
  CommentUiBundle: 60,
  CommentUiMeta: 60,
  CommentReplyCounts: 60,
  CommentSubtreeCounts: 60,
  BlockCommentCounts: 60,
  // Public SSR reaction counts (viewer `reacted` stripped; safe to share).
  // Short TTL bounds how stale cached SSR pills can be; viewer state is
  // refreshed in the browser and SSE patches live changes.
  PublicReactionSummaries: 30,
};

/** Dev-only once-per-operation warning for missing explicit TTLs. */
const missingTtlWarned = new Set<string>();

// All queries are SWR (stale-while-revalidate): an expired entry is served
// immediately while a background refresh runs, so reads never block on the
// network once an entry exists. Article freshness after writes is guaranteed
// by mutation-path invalidation (comment create/update/delete/rebind call
// deleteByPrefix), not by forcing strong consistency — the set is intentionally
// empty so no read ever waits on WordPress (ADR-0036 update 2026-09).
const STRONG_CONSISTENCY = new Set<string>([]);

// Cache backend selection (ADR-0032): memory (default) | redis | lmdb.
// Shared backends (redis/lmdb) enable cross-process cache coherence under
// pm2 cluster. redis requires REDIS_URL; lmdb uses GRAPHQL_CACHE_PATH.
const CACHE_DRIVER = (process.env.GRAPHQL_CACHE_DRIVER as string) || "memory";

const cacheCfg = {
  driver: (CACHE_DRIVER as any) ?? "memory",
  path: process.env.GRAPHQL_CACHE_PATH || ".cache/graphql",
  mapSize: Number(process.env.GRAPHQL_CACHE_MAP_SIZE) || 64 * 1024 * 1024,
  maxEntries: 1000,
  cleanupIntervalMs: Number(process.env.GRAPHQL_CACHE_CLEANUP_MS) || 0,
  // Max entry age before periodic cleanup deletes it. MUST comfortably exceed
  // the longest cacheable life: adaptive TTL caps at 10× the base TTL (max
  // base 600s → 100min), and expired entries are still served stale during
  // SWR — so a tight maxAge (e.g. the 10min default) would delete live
  // entries and gut the cache. 24h only reaps orphaned cold entries.
  cleanupMaxAgeMs:
    Number(process.env.GRAPHQL_CACHE_MAX_AGE_MS) || 24 * 60 * 60 * 1000,
  // Fail-open reconnect: swap the live store when the backend comes back.
  onReconnect: (store: any) => lruLink?.setStore(store),
};

/** Shared cache backend (ADR-0032). Exported so non-GraphQL features (e.g.
 * friends health-check in src/lib/friends.ts) reuse the same backend and get
 * cross-process coherence under pm2 cluster. */
export const cacheStore = createCacheStoreSync(cacheCfg);

// Redis connects asynchronously; drive it so the shared backend becomes active
// (the store starts as a no-op until setClient is called).
if (cacheStore.driver === "redis") {
  startCacheRedis(cacheStore.store as any, cacheCfg).catch(() => {});
}

export const lruLink = new LruLink({
  ttlConfig: TTL_CONFIG,
  defaultTtl: 60,
  revalidateThreshold: 0.5,
  strongConsistency: STRONG_CONSISTENCY,
  maxEntries: 1000,
  store: cacheStore.store,
  // SWR observability (ADR-0032). Only background revalidations are logged at
  // debug — every hit/miss would flood the log on a busy server. Revalidate
  // events are the interesting signal (a background refetch fired because an
  // entry crossed its revalidate threshold).
  onMetrics: (m) => {
    if (
      import.meta.env.DEV &&
      m.operationName &&
      !TTL_CONFIG[m.operationName] &&
      !missingTtlWarned.has(m.operationName)
    ) {
      missingTtlWarned.add(m.operationName);
      logger.warn(
        { module: "LruLink", op: m.operationName },
        "query has no explicit TTL (using default 60s)",
      );
    }
    recordPerfQuery({
      op: m.operationName || "anonymous",
      durationMs: m.durationMs ?? 0,
      networkMs: m.networkMs,
      cacheStatus: m.cacheStatus,
    });
    const slowMs = Number(process.env.PERF_SLOW_MS) || 500;
    if ((m.durationMs ?? 0) >= slowMs) {
      logger.warn(
        {
          event: "graphql.slow",
          module: "LruLink",
          op: m.operationName,
          ms: Math.round(m.durationMs ?? 0),
          cache: m.cacheStatus ?? (m.hit ? "hit" : "miss"),
        },
        "slow GraphQL query",
      );
    }
    if (m.revalidate) {
      logger.debug(
        {
          event: "swr.revalidate",
          module: "LruLink",
          op: m.operationName,
          variables: m.variables,
          cacheKey: m.cacheKey,
        },
        "cache revalidate",
      );
    }
  },
});

// Periodic stale-entry cleanup for shared backends.
export const stopCacheCleanup = startCleanupTimer(cacheStore.store, cacheCfg);

/** In-process cache handles for post-mutation invalidation. */
export const __internalLruCache = attachLruCacheApi(lruLink);

export const client = new ApolloClient({
  link: ApolloLink.from(
    import.meta.env.DEV
      ? [lruLink, loggerLink, errorLink, httpLink]
      : [lruLink, errorLink, httpLink],
  ),
  cache: new InMemoryCache(),
  ssrMode: true,
  defaultOptions: {
    query: {
      // InMemoryCache is only here to satisfy ApolloClient's constructor
      // (ADR-0024: cross-request caching is owned by LruLink). A cache-first
      // default would let InMemoryCache short-circuit queries before LruLink
      // runs, pinning per-process data for the process lifetime and
      // nullifying LruLink's TTLs (see ADR-0029). no-cache forces every query
      // through LruLink, which is the actual cache layer with SWR + TTL.
      fetchPolicy: "no-cache",
    },
  },
});

export async function getQuery(query, variables = {}) {
  const { data } = await client.query({
    query,
    variables,
    // Article editorBlocks are read-after-write data: must reach LruLink's
    // STRONG_CONSISTENCY + TTL every time. no-cache bypasses InMemoryCache
    // both ways (network-only would still write back and pin it, see ADR-0029).
    fetchPolicy: "no-cache",
  });
  return data;
}
