import { gql } from "@apollo/client";
import { client } from "./client";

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
            momentTags {
              nodes {
                databaseId
                name
                slug
                uri
              }
            }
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
          ... on MediaItem {
            databaseId
            title
            uri
            modified
            mimeType
            sourceUrl
            altText
            caption
            description
            mediaDetails {
              width
              height
              file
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
      moments(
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
