import { gql } from "@apollo/client";
import { client } from "./client";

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
