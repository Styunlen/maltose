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

// Combined query for all site-wide shared data (nav + sidebar + popular).
// Merging into one HTTP request avoids per-query connection overhead
// (~300ms each); measured 3 parallel sidebar queries at 1099ms vs 446ms
// merged (see ADR-0013). Cached in-process via LruLink (SWR, ADR-0024)
// since this data is low-volatility; real-time data (articles/comments)
// is handled by STRONG_CONSISTENCY in the same link.
// Layout-level query: only the site-wide chrome (menu + site identity) that
// every page needs. Kept separate from megaQuery (page data) so that article
// / timeline / utility pages never fetch homepage-only sidebar content (see
// ADR-0013 layered caching).
export async function layoutQuery() {
  const query = gql`
    query LayoutQuery {
      generalSettings {
        title
        url
        description
      }
    }
  `;
  const { data } = await client.query({ query, variables: {} });
  return data;
}

/** One request for the site chrome (menu + identity + social + announcements). */
export async function layoutBundleQuery() {
  const query = gql`
    query LayoutBundle {
      generalSettings {
        title
        url
        description
      }
      siteConfig {
        navMenu {
          id
          name
          menuItems {
            nodes {
              uri
              url
              order
              label
            }
          }
        }
        socialLinks {
          label
          url
          iconType
          icon
        }
        owner {
          name
          description
          avatar {
            url
          }
          url
        }
        customHeadHtml
        footerCopyright
        footerHtml
        leftSidebarModules {
          id
          type
          enabled
          title
          html
        }
      }
      announcements(limit: 30) {
        id
        date
        modified
        content
        sticky
      }
    }
  `;
  const { data } = (await client.query({ query, variables: {} })) as {
    data: any;
  };
  return data;
}

export interface LayoutData {
  primaryMenu: any;
  generalSettings: { title: string; url: string; description: string };
  siteConfig: any;
  announcements: any;
}

function layoutDataFrom(value: any): LayoutData {
  return {
    primaryMenu: value?.siteConfig?.navMenu ?? null,
    generalSettings:
      value?.generalSettings ?? {
        title: SITE_NAME,
        url: "",
        description: "",
      },
    siteConfig: value?.siteConfig ?? null,
    announcements: value?.announcements ?? null,
  };
}

/**
 * Site chrome bundle used by MainLayout and warmCache. Started by middleware so
 * the page's own data queries run in parallel with it. If the merged query
 * fails (older theme / partial schema), fall back to the three fail-soft
 * queries so the chrome still renders.
 */
export async function getLayoutData(): Promise<LayoutData> {
  try {
    return layoutDataFrom(await layoutBundleQuery());
  } catch (err) {
    logger.debug({ err, module: "LayoutData" }, "LayoutBundle failed; fallback");
  }

  const [layout, siteCfg, anns] = await Promise.allSettled([
    layoutQuery(),
    siteConfigQuery(),
    announcementsQuery(),
  ]);

  if (layout.status === "rejected") {
    logger.warn({ err: layout.reason, module: "LayoutData" }, "LayoutQuery failed");
  }
  if (siteCfg.status === "rejected") {
    logger.debug({ err: siteCfg.reason, module: "LayoutData" }, "SiteConfig failed");
  }
  if (anns.status === "rejected") {
    logger.debug({ err: anns.reason, module: "LayoutData" }, "Announcements failed");
  }

  const layoutValue: any =
    layout.status === "fulfilled" ? layout.value : null;
  const siteValue: any =
    siteCfg.status === "fulfilled" ? siteCfg.value : null;
  const annValue: any =
    anns.status === "fulfilled" ? anns.value : null;
  return {
    primaryMenu: siteValue?.siteConfig?.navMenu ?? null,
    generalSettings:
      layoutValue?.generalSettings ?? {
        title: SITE_NAME,
        url: "",
        description: "",
      },
    siteConfig: siteValue?.siteConfig ?? null,
    announcements: annValue?.announcements ?? null,
  };
}

// Homepage data query: sidebar widgets (recent posts / comments / tags /
// categories / archive) plus sticky + most-viewed pools. Only index.astro
// consumes this — MainLayout uses layoutQuery() for the shared chrome.
export async function megaQuery(
  opts: {
    sidebarPosts?: number;
    recentComments?: number;
    randomFirst?: number;
    includeSticky?: boolean;
  } = {},
) {
  const {
    sidebarPosts = 5,
    recentComments = 5,
    randomFirst = 0,
    includeSticky = false,
  } = opts;
  const query = gql`
    query MegaQuery(
      $sidebarPosts: Int!
      $recentComments: Int!
      $randomFirst: Int!
      $includeSticky: Boolean!
    ) {
      recentPosts: posts(
        first: $sidebarPosts
        where: { orderby: { field: DATE, order: DESC } }
      ) {
        nodes {
          id
          date
          uri
          title
          viewCount
        }
      }
      allTags: tags(first: 100) {
        nodes {
          id
          name
          uri
          count
        }
      }
      allCategories: categories(first: 100) {
        nodes {
          id
          name
          uri
          count
          parent {
            node {
              name
            }
          }
          children {
            nodes {
              name
            }
          }
        }
      }
      recentComments: comments(first: $recentComments, where: { order: DESC }) {
        nodes {
          id
          databaseId
          content
          date
          dateGmt
          author {
            node {
              name
            }
          }
          commentedOn {
            node {
              ... on Post {
                title
                uri
              }
              ... on Page {
                title
                uri
              }
              ... on Moment {
                title
                uri
              }
            }
          }
        }
      }
      mostViewedPosts(first: $randomFirst) {
        id
        databaseId
        title
        uri
        commentCount
        viewCount
        categories {
          nodes {
            name
            uri
          }
        }
      }
      stickyPosts @include(if: $includeSticky) {
        id
        databaseId
        date
        uri
        title
        commentCount
        viewCount
        excerpt
        content
        categories {
          nodes {
            name
            uri
          }
        }
        tags {
          nodes {
            name
            uri
          }
        }
        featuredImage {
          node {
            srcSet
            sourceUrl
            altText
            mediaDetails {
              height
              width
            }
          }
        }
      }
    }
  `;
  const variables = {
    sidebarPosts,
    recentComments,
    randomFirst,
    includeSticky,
  };
  const { data } = await client.query({ query, variables });
  return data;
}

export async function homePagePostsQuery(first = 10, offset = 0) {
  const { data } = await client.query({
    query: gql`
      query HomePosts($first: Int!, $offset: Int!) {
        posts(
          first: $first
          where: {
            offsetPagination: { size: $first, offset: $offset }
            orderby: { field: DATE, order: DESC }
          }
        ) {
          pageInfo {
            offsetPagination {
              total
            }
          }
          nodes {
            databaseId
            date
            uri
            title
            commentCount
            viewCount
            excerpt
            content
            categories {
              nodes {
                name
                uri
              }
            }
            tags {
              nodes {
                name
                uri
              }
            }
            featuredImage {
              node {
                sourceUrl
              }
            }
          }
        }
      }
    `,
    variables: { first, offset },
    // Homepage post list must stay real-time (new posts visible immediately).
    // no-cache reaches LruLink every time so HomePosts' 60s SWR applies;
    // network-only would write back to InMemoryCache and pin it (ADR-0029).
    fetchPolicy: "no-cache",
  });
  return data;
}

export async function getRandomPosts(
  count = 8,
  candidates = 50,
): Promise<any[]> {
  const { data } = await client.query({
    query: gql`
      query RandomPosts($first: Int!) {
        mostViewedPosts(first: $first) {
          databaseId
          date
          uri
          title
          commentCount
          viewCount
          excerpt
          categories {
            nodes {
              name
              uri
            }
          }
          tags {
            nodes {
              name
              uri
            }
          }
          featuredImage {
            node {
              srcSet
              sourceUrl
              altText
              mediaDetails {
                height
                width
              }
            }
          }
        }
      }
    `,
    variables: { first: candidates },
    // RandomPosts is SWR-cached by LruLink (TTL 180s); no-cache ensures the
    // request reaches it instead of being pinned by InMemoryCache (ADR-0029).
    fetchPolicy: "no-cache",
  });
  const pool = (data as any)?.mostViewedPosts || [];
  return shuffle(pool).slice(0, count);
}

export function shuffle<T>(arr: T[]): T[] {
  const result = [...arr];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export async function recordPostView(
  postId: number | string,
): Promise<number | undefined> {
  const { data } = await client.mutate({
    mutation: gql`
      mutation RecordPostView($postId: ID!) {
        recordPostView(input: { postId: $postId }) {
          viewCount
        }
      }
    `,
    variables: { postId: String(postId) },
  });
  return (data as any)?.recordPostView?.viewCount as number | undefined;
}

export async function getNodeByURI(
  uri,
  wpToken,
  opts: { page?: number; perPage?: number } = {},
) {
  const context = wpToken
    ? { headers: { Authorization: `Bearer ${wpToken}` } }
    : {};
  const { data } = await client.query({
    query: gql`
      query GetNodeByURI($uri: String!) {
        nodeByUri(uri: $uri) {
          __typename
          isContentNode
          isTermNode
          ... on Post {
            id
            databaseId
            title
            date
            modified
            uri
            excerpt
            content
            commentCount
            viewCount
            commentStatus
            # 最新 100 条；before/after 游标分页与双向加载由 CommentSection 接入，pageInfo 随节点下发。
            comments(first: 100, where: { order: DESC }) {
              pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
              nodes {
                id
                databaseId
                parentId
                parentDatabaseId
                parent {
                  node {
                    ... on Comment {
                      databaseId
                      content
                      author { node { name } }
                    }
                  }
                }
                content
                author {
                  node {
                    name
                    email
                    url
                    avatar {
                      url
                      size
                    }
                    ... on User {
                      databaseId
                    }
                  }
                }
                date
                dateGmt
                agentPublic
                agent
                commentGeo {
                  country
                  province
                }
                blockReference {
                  clientId
                  snippet
                }
                editedAt
                historyVisibility
                historyPublic
              }
            }
            categories {
              nodes {
                name
                uri
              }
            }
            tags {
              nodes {
                name
                uri
              }
            }
            featuredImage {
              node {
                srcSet
                sourceUrl
                altText
                mediaDetails {
                  height
                  width
                }
              }
            }
          }
          ... on Page {
            id
            databaseId
            title
            uri
            date
            modified
            content
            commentCount
            commentStatus
            # 最新 100 条；before/after 游标分页与双向加载由 CommentSection 接入，pageInfo 随节点下发。
            comments(first: 100, where: { order: DESC }) {
              pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
              nodes {
                id
                databaseId
                parentId
                parentDatabaseId
                parent {
                  node {
                    ... on Comment {
                      databaseId
                      content
                      author { node { name } }
                    }
                  }
                }
                content
                author {
                  node {
                    name
                    email
                    url
                    avatar {
                      url
                      size
                    }
                    ... on User {
                      databaseId
                    }
                  }
                }
                date
                dateGmt
                agentPublic
                agent
                commentGeo {
                  country
                  province
                }
                blockReference {
                  clientId
                  snippet
                }
                editedAt
                historyVisibility
                historyPublic
              }
            }
          }
          ... on Moment {
            id
            databaseId
            title
            uri
            date
            modified
            content
            commentCount
            commentStatus
            comments(first: 100, where: { order: DESC }) {
              pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
              nodes {
                id
                databaseId
                parentId
                parentDatabaseId
                parent {
                  node {
                    ... on Comment {
                      databaseId
                      content
                      author { node { name } }
                    }
                  }
                }
                content
                author {
                  node {
                    name
                    email
                    url
                    avatar { url size }
                    ... on User { databaseId }
                  }
                }
                date
                dateGmt
                agentPublic
                agent
                commentGeo { country province }
                blockReference { clientId snippet }
                editedAt
                historyVisibility
                historyPublic
              }
            }
          }
          ... on Category {
            id
            name
            count
            posts(first: 100) {
              nodes {
                date
                title
                commentCount
                viewCount
                excerpt
                uri
                categories {
                  nodes {
                    name
                    databaseId
                    uri
                  }
                }
                tags {
                  nodes {
                    name
                    uri
                  }
                }
                featuredImage {
                  node {
                    srcSet
                    sourceUrl
                    altText
                    mediaDetails {
                      height
                      width
                    }
                  }
                }
              }
            }
          }
          ... on Tag {
            id
            name
            count
            posts(first: 100) {
              nodes {
                date
                title
                commentCount
                viewCount
                excerpt
                uri
                categories {
                  nodes {
                    name
                    databaseId
                    uri
                  }
                }
                tags {
                  nodes {
                    name
                    uri
                  }
                }
                featuredImage {
                  node {
                    srcSet
                    sourceUrl
                    altText
                    mediaDetails {
                      height
                      width
                    }
                  }
                }
              }
            }
          }
        }
      }
    `,
    variables: {
      uri: uri,
    },
    context,
    // Read-after-write data (article + comments): LruLink caches it but
    // treats it as STRONG_CONSISTENCY — expired entries wait for the network
    // instead of serving stale (see ADR-0024). no-cache keeps the request
    // flowing through LruLink every time (network-only would write back to
    // InMemoryCache and pin stale data, see ADR-0029).
    fetchPolicy: "no-cache",
  });
  return data;
}

// Adjacent posts for the prev/next navigation under an article. WPGraphQL has
// no native prev/next field, so we query the posts nearest in publication
// date on either side via dateQuery (before/after by calendar date).
// `date` is the current post's ISO date (e.g. 2020-02-19T21:58:59).
export async function getAdjacentPosts(date: string) {
  const d = new Date(date);
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const { data } = (await client.query({
    query: gql`
      query AdjacentPosts($y: Int!, $m: Int!, $day: Int!) {
        prevPost: posts(
          first: 1
          where: {
            dateQuery: { before: { year: $y, month: $m, day: $day } }
            orderby: { field: DATE, order: DESC }
          }
        ) {
          nodes {
            databaseId
            title
            uri
            date
          }
        }
        nextPost: posts(
          first: 1
          where: {
            dateQuery: { after: { year: $y, month: $m, day: $day } }
            orderby: { field: DATE, order: ASC }
          }
        ) {
          nodes {
            databaseId
            title
            uri
            date
          }
        }
      }
    `,
    variables: { y, m, day },
  })) as any;
  return {
    prevPost: data.prevPost?.nodes?.[0] ?? null,
    nextPost: data.nextPost?.nodes?.[0] ?? null,
  };
}

export async function getAllUris() {
  const { data } = await client.query({
    query: gql`
      query GetAllUris($first: Int!) {
        terms {
          nodes {
            databaseId
            uri
          }
        }
        posts(first: $first) {
          nodes {
            databaseId
            uri
          }
        }
        pages(first: $first) {
          nodes {
            databaseId
            uri
          }
        }
      }
    `,
    variables: { first: 100 },
  });
  const uris = Object.values(data as any)
    .reduce<any[]>(function (acc: any[], currentValue: any) {
      return acc.concat(currentValue.nodes);
    }, [])
    .filter((node: any) => node.uri !== null)
    .map((node) => {
      let trimmedURI = node.uri.substring(1);
      return {
        params: {
          uri: trimmedURI,
          id: node?.databaseId?.toString() ?? "0",
        },
      };
    });
  return uris;
}

// ── Timeline page queries (ADR-0016) ────────────────────────────────────────

// Paginated posts for the timeline list. Light fields only (no content).
export async function getTimelinePosts(
  page = 1,
  perPage = 10,
): Promise<{ nodes: any[]; total: number }> {
  const query = gql`
    query TimelinePosts($first: Int!, $offset: Int!) {
      posts(
        first: $first
        where: {
          offsetPagination: { size: $first, offset: $offset }
          orderby: { field: DATE, order: DESC }
        }
      ) {
        pageInfo {
          offsetPagination {
            total
          }
        }
        nodes {
          databaseId
          date
          uri
          title
          viewCount
          commentCount
        }
      }
    }
  `;
  const variables = { first: perPage, offset: (page - 1) * perPage };
  const { data } = await client.query({ query, variables });
  return {
    nodes: data.posts.nodes,
    total: data.posts.pageInfo?.offsetPagination?.total ?? 0,
  };
}

// All posts' light fields (date/viewCount/commentCount) for the heatmap +
// stats aggregation. Fetches ALL posts by paging through the connection
// (WPGraphQL caps `first` at 100) and caches each page 60s.
export async function getTimelineStats(): Promise<any[]> {
  const all: any[] = [];
  const PAGE = 100;
  const query = gql`
    query TimelineStats($first: Int!, $offset: Int!) {
      posts(
        first: $first
        where: {
          offsetPagination: { size: $first, offset: $offset }
          orderby: { field: DATE, order: DESC }
        }
      ) {
        pageInfo {
          offsetPagination {
            total
          }
        }
        nodes {
          databaseId
          date
          uri
          title
          viewCount
          commentCount
        }
      }
    }
  `;
  let offset = 0;
  for (;;) {
    const { data } = await client.query({
      query,
      variables: { first: PAGE, offset },
    });
    const nodes = data.posts.nodes || [];
    all.push(...nodes);
    // Stop by the server-reported total instead of node count so a total that
    // is an exact multiple of PAGE doesn't trigger one empty trailing request.
    const total = data.posts?.pageInfo?.offsetPagination?.total ?? 0;
    offset += PAGE;
    if (offset >= total) break;
  }
  return all;
}

/** Approved comments on pages (few; first 100 is enough for this site). */
async function getPagesCommentCount(): Promise<number> {
  const { data } = (await client.query({
    query: gql`
      query PagesCommentCount {
        pages(first: 100) {
          nodes {
            commentCount
          }
        }
      }
    `,
    variables: {},
  })) as any;
  return (data?.pages?.nodes || []).reduce(
    (sum: number, p: any) => sum + (p.commentCount || 0),
    0,
  );
}

// Total comment count across BOTH posts and pages. getTimelineStats only
// covers posts (WPGraphQL exposes them as separate root queries), so sites
// with comments on pages would otherwise undercount. Callers that already
// fetched all posts pass them in (or a promise for them) to avoid a second
// full posts scan on the same page.
export async function getTotalComments(
  existingPosts?: any[] | Promise<any[]>,
): Promise<number> {
  const pagesPromise = getPagesCommentCount();
  const postsPromise = existingPosts
    ? Promise.resolve(existingPosts)
    : (async () => {
        const query = gql`
          query TotalComments($first: Int!, $offset: Int!) {
            posts(
              first: $first
              where: { offsetPagination: { size: $first, offset: $offset } }
            ) {
              pageInfo {
                offsetPagination {
                  total
                }
              }
              nodes {
                commentCount
              }
            }
          }
        `;
        const all: any[] = [];
        let offset = 0;
        for (;;) {
          const { data } = (await client.query({
            query,
            variables: { first: 100, offset },
          })) as any;
          all.push(...(data.posts?.nodes || []));
          const postsTotal = data.posts?.pageInfo?.offsetPagination?.total ?? 0;
          offset += 100;
          if (offset >= postsTotal) break;
        }
        return all;
      })();

  const [posts, pagesTotal] = await Promise.all([postsPromise, pagesPromise]);
  return (
    posts.reduce((sum, p) => sum + (p.commentCount || 0), 0) + pagesTotal
  );
}

// ── Hover link preview (ADR-0025) ──────────────────────────────────────────

// Lightweight preview payloads for the hover card. Uses nodeByUri so any
// same-site URI (post/page/category/tag) resolves in one query. Term cards
// optionally carry the most recent post titles; `recent` of 0 means total
// only. Low-volatility data → SWR cache (TTL 300s), no STRONG_CONSISTENCY.
export async function previewByUriQuery(
  uri: string,
  recent = 3,
  includeRecent = true,
) {
  const query = gql`
    query PreviewByUri($uri: String!, $recent: Int!, $includeRecent: Boolean!) {
      nodeByUri(uri: $uri) {
        __typename
        ... on Post {
          title
          uri
          date
          excerpt
          content
          commentCount
          viewCount
          featuredImage {
            node {
              sourceUrl
            }
          }
        }
        ... on Page {
          title
          uri
          date
          content
          commentCount
          featuredImage {
            node {
              sourceUrl
            }
          }
        }
        ... on Category {
          name
          uri
          taxonomyName
          description
          count
          posts(first: $recent) @include(if: $includeRecent) {
            nodes {
              title
              uri
              date
            }
          }
        }
        ... on Tag {
          name
          uri
          taxonomyName
          description
          count
          posts(first: $recent) @include(if: $includeRecent) {
            nodes {
              title
              uri
              date
            }
          }
        }
      }
    }
  `;
  const { data } = await client.query({
    query,
    variables: { uri, recent, includeRecent },
  });
  return data;
}

export async function siteSearchQuery(search: string, first = 50) {
  const limit = Math.min(Math.max(1, first), 50);
  const query = gql`
    query SiteSearch($search: String!, $first: Int!) {
      posts(
        first: $first
        where: { search: $search, orderby: { field: DATE, order: DESC } }
      ) {
        pageInfo {
          hasNextPage
        }
        nodes {
          databaseId
          date
          uri
          title
          excerpt
          content
          commentCount
          viewCount
          categories {
            nodes {
              name
              uri
            }
          }
          tags {
            nodes {
              name
              uri
            }
          }
          featuredImage {
            node {
              sourceUrl
            }
          }
        }
      }
      pages(
        first: $first
        where: { search: $search, orderby: { field: DATE, order: DESC } }
      ) {
        pageInfo {
          hasNextPage
        }
        nodes {
          databaseId
          date
          uri
          title
          content
          commentCount
          featuredImage {
            node {
              sourceUrl
            }
          }
        }
      }
      comments(
        first: $first
        where: { search: $search, order: DESC, statusIn: [APPROVE] }
      ) {
        pageInfo {
          hasNextPage
        }
        nodes {
          databaseId
          date
          dateGmt
          uri
          content
          author {
            node {
              name
            }
          }
          commentedOn {
            node {
              ... on Post {
                title
                uri
              }
              ... on Page {
                title
                uri
              }
              ... on Moment {
                title
                uri
              }
            }
          }
        }
      }
      tags(first: $first, where: { search: $search }) {
        pageInfo {
          hasNextPage
        }
        nodes {
          databaseId
          name
          uri
          count
          description
        }
      }
      categories(first: $first, where: { search: $search }) {
        pageInfo {
          hasNextPage
        }
        nodes {
          databaseId
          name
          uri
          count
          description
        }
      }
    }
  `;
  const { data } = await client.query({
    query,
    variables: { search, first: limit },
  });
  return data;
}

// Theme "阅读增强" settings bridged from WP options via RootQuery.maltoseSettings.
export async function maltoseSettingsQuery() {
  const query = gql`
    query MaltoseSettings {
      maltoseSettings {
        previewEnabled
        previewDelay
        previewExcerptLen
        previewWpm
        previewCacheTtl
        previewRecent
      }
    }
  `;
  const { data } = await client.query({ query, variables: {} });
  return data;
}

// Site-level config bridged from WP options (social links + blog owner) and
// announcement posts (CPT maltose_announcement, ADR-0043). Both are kept OUT
// of layoutQuery on purpose: their GraphQL fields only exist after the WP
// theme ships the matching registrations, and a missing field would fail the
// whole layout query (menu + site identity). These fail soft instead.
export async function siteConfigQuery() {
  const query = gql`
    query SiteConfig {
      siteConfig {
        navMenu {
          id
          name
          menuItems {
            nodes {
              uri
              url
              order
              label
            }
          }
        }
        socialLinks {
          label
          url
          iconType
          icon
        }
        owner {
          name
          description
          avatar {
            url
          }
          url
        }
        customHeadHtml
        footerCopyright
        footerHtml
        leftSidebarModules {
          id
          type
          enabled
          title
          html
        }
      }
    }
  `;
  const { data } = await client.query({ query, variables: {} });
  return data;
}

/**
 * Admin-configurable page entries for the mobile "我的" surface (ADR-0045).
 * Queried separately from `siteConfigQuery` so the rest of the chrome keeps
 * working on a WordPress theme that predates these fields (fail-soft).
 */
export async function sitePageLinksQuery() {
  const query = gql`
    query SitePageLinks {
      siteConfig {
        friendsPageUrl
        aboutPageUrl
      }
    }
  `;
  const { data } = await client.query({ query, variables: {} });
  return data;
}

/**
 * Comment UI metadata (ADR-0046): edited timestamps, per-comment history
 * visibility and the site default. Queried separately from the main node query
 * so pages keep rendering on a WordPress theme that predates these fields.
 */
export async function commentUiMetaQuery(uri: string) {
  const query = gql`
    query CommentUiMeta($uri: String!) {
      nodeByUri(uri: $uri) {
        ... on Post {
          comments(first: 100) {
            nodes {
              databaseId
              editedAt
              historyVisibility
              historyPublic
            }
          }
        }
        ... on Page {
          comments(first: 100) {
            nodes {
              databaseId
              editedAt
              historyVisibility
              historyPublic
            }
          }
        }
        ... on Moment {
          comments(first: 100) {
            nodes {
              databaseId
              editedAt
              historyVisibility
              historyPublic
            }
          }
        }
      }
      siteConfig {
        commentHistoryPublic
      }
    }
  `;
  const { data } = await client.query({ query, variables: { uri } });
  return data;
}

/**
 * Group-chat metadata (ADR-0051): distinct members / message count / recent
 * member strip / viewer membership. Fail-soft: an older or not-yet-deployed
 * WordPress theme returns null and CommentSection derives members from the
 * loaded window instead.
 */
export async function commentGroupMetaQuery(uri: string) {
  const query = gql`
    query CommentGroupMeta($uri: String!) {
      nodeByUri(uri: $uri) {
        ... on Post {
          commentGroupMeta {
            memberCount
            messageCount
            members {
              databaseId
              name
              avatarUrl
              messageCount
              lastActiveAt
            }
            viewerHasCommented
          }
        }
        ... on Page {
          commentGroupMeta {
            memberCount
            messageCount
            members {
              databaseId
              name
              avatarUrl
              messageCount
              lastActiveAt
            }
            viewerHasCommented
          }
        }
        ... on Moment {
          commentGroupMeta {
            memberCount
            messageCount
            members {
              databaseId
              name
              avatarUrl
              messageCount
              lastActiveAt
            }
            viewerHasCommented
          }
        }
      }
    }
  `;
  try {
    const { data } = await client.query({ query, variables: { uri } });
    return data?.nodeByUri?.commentGroupMeta ?? null;
  } catch (err) {
    logger.debug(
      { err, module: "api" },
      "commentGroupMeta unavailable (theme deploy lag)",
    );
    return null;
  }
}

/** Site-configured group-chat copy (title / OTP subcopy / join label) + depth. */
export async function commentGroupConfigQuery() {
  const query = gql`
    query CommentGroupConfig {
      siteConfig {
        commentGroupTitle
        commentGroupJoinCopy
        commentGroupJoinLabel
        threadCommentsDepth
      }
    }
  `;
  try {
    const { data } = await client.query({ query, variables: {} });
    return data?.siteConfig ?? null;
  } catch (err) {
    logger.debug(
      { err, module: "api" },
      "commentGroupConfig unavailable (theme deploy lag)",
    );
    return null;
  }
}

/**
 * One request for the whole comment UI shell: group meta, block counts, direct
 * and subtree counts, plus the site-config copy. Replaces six separate queries
 * on article pages; comment mutations invalidate the `CommentUiBundle:` prefix.
 */
export async function commentUiBundleQuery(uri: string) {
  const query = gql`
    query CommentUiBundle($uri: String!) {
      nodeByUri(uri: $uri) {
        ... on Post {
          commentGroupMeta {
            memberCount
            messageCount
            members {
              databaseId
              name
              avatarUrl
              messageCount
              lastActiveAt
            }
            viewerHasCommented
          }
          blockCommentCounts {
            clientId
            count
          }
          commentReplyCounts {
            commentId
            count
            subtreeCount
          }
        }
        ... on Page {
          commentGroupMeta {
            memberCount
            messageCount
            members {
              databaseId
              name
              avatarUrl
              messageCount
              lastActiveAt
            }
            viewerHasCommented
          }
          blockCommentCounts {
            clientId
            count
          }
          commentReplyCounts {
            commentId
            count
            subtreeCount
          }
        }
        ... on Moment {
          commentGroupMeta {
            memberCount
            messageCount
            members {
              databaseId
              name
              avatarUrl
              messageCount
              lastActiveAt
            }
            viewerHasCommented
          }
          blockCommentCounts {
            clientId
            count
          }
          commentReplyCounts {
            commentId
            count
            subtreeCount
          }
        }
      }
      siteConfig {
        commentHistoryPublic
        commentGroupTitle
        commentGroupJoinCopy
        commentGroupJoinLabel
        threadCommentsDepth
      }
    }
  `;
  try {
    const { data } = await client.query({ query, variables: { uri } });
    return data;
  } catch (err) {
    logger.debug(
      { err, module: "api" },
      "commentUiBundle unavailable (theme deploy lag)",
    );
    return null;
  }
}

/** Paragraph-comment counts per block clientId (approved comments only). */
export async function blockCommentCountsQuery(uri: string) {
  const query = gql`
    query BlockCommentCounts($uri: String!) {
      nodeByUri(uri: $uri) {
        ... on Post {
          blockCommentCounts {
            clientId
            count
          }
        }
        ... on Page {
          blockCommentCounts {
            clientId
            count
          }
        }
        ... on Moment {
          blockCommentCounts {
            clientId
            count
          }
        }
      }
    }
  `;
  try {
    const { data } = await client.query({ query, variables: { uri } });
    return data?.nodeByUri?.blockCommentCounts ?? null;
  } catch (err) {
    logger.debug(
      { err, module: "api" },
      "blockCommentCounts unavailable (theme deploy lag)",
    );
    return null;
  }
}

/** Direct approved reply counts per parent comment (independent of window). */
export async function commentReplyCountsQuery(uri: string) {
  const query = gql`
    query CommentReplyCounts($uri: String!) {
      nodeByUri(uri: $uri) {
        ... on Post {
          commentReplyCounts {
            commentId
            count
          }
        }
        ... on Page {
          commentReplyCounts {
            commentId
            count
          }
        }
        ... on Moment {
          commentReplyCounts {
            commentId
            count
          }
        }
      }
    }
  `;
  try {
    const { data } = await client.query({ query, variables: { uri } });
    return data?.nodeByUri?.commentReplyCounts ?? null;
  } catch (err) {
    logger.debug(
      { err, module: "api" },
      "commentReplyCounts unavailable (theme deploy lag)",
    );
    return null;
  }
}

/** Descendant counts (subtree) per parent comment; fail-soft before deploy. */
export async function commentSubtreeCountsQuery(uri: string) {
  const query = gql`
    query CommentSubtreeCounts($uri: String!) {
      nodeByUri(uri: $uri) {
        ... on Post {
          commentReplyCounts {
            commentId
            subtreeCount
          }
        }
        ... on Page {
          commentReplyCounts {
            commentId
            subtreeCount
          }
        }
        ... on Moment {
          commentReplyCounts {
            commentId
            subtreeCount
          }
        }
      }
    }
  `;
  try {
    const { data } = await client.query({ query, variables: { uri } });
    return data?.nodeByUri?.commentReplyCounts ?? null;
  } catch (err) {
    logger.debug(
      { err, module: "api" },
      "commentSubtreeCounts unavailable (theme deploy lag)",
    );
    return null;
  }
}

export async function announcementsQuery() {
  const query = gql`
    query Announcements {
      announcements(limit: 30) {
        id
        date
        modified
        content
        sticky
      }
    }
  `;
  const { data } = await client.query({ query, variables: {} });
  return data;
}

/**
 * Lightweight site pulse for the mobile "我的" page: total post count,
 * category count and the earliest post date (used as the "since" year).
 */
export async function meStatsQuery() {
  const query = gql`
    query MeStats {
      posts(first: 1, where: { orderby: { field: DATE, order: ASC } }) {
        pageInfo {
          offsetPagination {
            total
          }
        }
        nodes {
          date
        }
      }
      categories(first: 100) {
        nodes {
          count
        }
      }
    }
  `;
  const { data } = await client.query({ query, variables: {} });
  return data;
}

/**
 * Categories + tags index for the mobile "我的" entry pages (/categories,
 * /tags). Term archive routes themselves stay WordPress-driven via the
 * catch-all (`/archives/post-category/{slug}`, `/archives/post-tag/{slug}`).
 */
export async function termsIndexQuery() {
  const query = gql`
    query TermsIndex {
      categories(first: 100) {
        nodes {
          id
          databaseId
          name
          uri
          count
          parent {
            node {
              databaseId
              name
            }
          }
        }
      }
      tags(first: 100) {
        nodes {
          id
          name
          uri
          count
        }
      }
    }
  `;
  const { data } = await client.query({ query, variables: {} });
  return data;
}

// ── Stats dashboard queries (ADR-0026) ─────────────────────────────────────

// Category counts for the /stats category-share section. Light fields only.
export async function statsCategoriesQuery() {
  const query = gql`
    query StatsCategories {
      categories(first: 100) {
        nodes {
          id
          databaseId
          name
          uri
          count
        }
      }
    }
  `;
  const { data } = await client.query({ query, variables: {} });
  return data;
}

// Every comment's author name for the commenter leaderboard. `author` is
// public (unlike authorIp), so the dashboard aggregates it client-side via
// cursor pagination (WPGraphQL caps `first` at 100).
export async function getAllComments(): Promise<any[]> {
  const all: any[] = [];
  const PAGE = 100;
  const query = gql`
    query StatsComments($first: Int!, $after: String) {
      comments(first: $first, after: $after, where: { order: ASC }) {
        pageInfo {
          endCursor
          hasNextPage
        }
        nodes {
          id
          author {
            node {
              name
            }
          }
        }
      }
    }
  `;
  let after: string | null = null;
  for (;;) {
    const { data } = await client.query({
      query,
      variables: { first: PAGE, after },
    });
    const nodes = data.comments?.nodes || [];
    all.push(...nodes);
    const pageInfo = data.comments?.pageInfo;
    if (!pageInfo?.hasNextPage || !pageInfo.endCursor) break;
    after = pageInfo.endCursor;
  }
  return all;
}

// Province/country leaderboards aggregated server-side by WordPress
// (bypasses the private Comment.authorIp field — see ADR-0026). Includes the
// siteBirthday option (fallback handled on the page when null).
export async function commentGeoStatsQuery() {
  const query = gql`
    query CommentGeoStats {
      siteBirthday
      commentGeoStats {
        total
        resolved
        updatedAt
        provinces {
          name
          count
        }
        countries {
          name
          count
        }
      }
    }
  `;
  const { data } = await client.query({ query, variables: {} });
  return data;
}

// All posts' content for the 累计字数 (cumulative word count) aggregate.
// Word count can't be derived from getTimelineStats' light fields, so this
// pages through every post fetching content only, then sums stripped text
// length client-side. Cached 300s like the other stats queries.
export async function getStatsContents(): Promise<string[]> {
  const all: string[] = [];
  const PAGE = 100;
  const query = gql`
    query StatsContent($first: Int!, $offset: Int!) {
      posts(
        first: $first
        where: {
          offsetPagination: { size: $first, offset: $offset }
          orderby: { field: DATE, order: DESC }
        }
      ) {
        pageInfo {
          offsetPagination {
            total
          }
        }
        nodes {
          content
        }
      }
    }
  `;
  let offset = 0;
  for (;;) {
    const { data } = await client.query({
      query,
      variables: { first: PAGE, offset },
    });
    const nodes = data.posts?.nodes || [];
    for (const node of nodes) {
      if (node?.content) all.push(node.content);
    }
    const total = data.posts?.pageInfo?.offsetPagination?.total ?? 0;
    offset += PAGE;
    if (offset >= total) break;
  }
  return all;
}

// Approximate 字数: strip HTML tags, collapse whitespace, then count
// CJK characters + latin/numeric words individually. Matches how the
// reference dashboard counts 累计字数.
export { countContentWords } from "@maltose/core/text";

/**
 * Warm the in-process LruLink cache after server boot (ADR-0036 2026-09).
 *
 * The first real visitor after a cold start otherwise waits for every SSR
 * query to miss and hit WordPress. Filling the site-wide queries (layout,
 * homepage mega-query, timeline stats, comment totals) means the shared
 * chrome — which every page renders — serves from cache on the very first
 * visit. Async, fire-and-forget: called once from middleware on the first
 * request; failures are logged and ignored (the page still renders, just
 * cold).
 */
export async function warmCache(): Promise<void> {
  const timeline = getTimelineStats();
  const jobs: Promise<unknown>[] = [
    getLayoutData(),
    megaQuery({
      sidebarPosts: 5,
      recentComments: 5,
      randomFirst: 30,
      includeSticky: true,
    }),
    homePagePostsQuery(10, 0),
    timeline,
    getTotalComments(timeline),
  ];
  const results = await Promise.allSettled(jobs);
  results.forEach((r, i) => {
    if (r.status === "rejected") {
      logger.warn({ err: r.reason, jobIndex: i }, "warmCache job failed");
    }
  });
}
