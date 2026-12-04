import { gql } from "@apollo/client/core";
import { client } from "@/api/api";
import { LAYOUT_FIELDS } from "@/lib/article-bundle";

/**
 * One SSR request for the homepage critical path:
 *   home post cards + sticky carousel + recent/link-only sidebar +
 *   tags/categories + archive months + layout.
 * Heavy sidebar widgets (recent comments, stats) are loaded by
 * /api/home-sidebar after hydration; most-viewed cards are desktop-only and
 * ride this same operation behind `$includeDesktop`.
 */
const HOME_CARD_FIELDS = `
  databaseId
  date
  uri
  title
  commentCount
  viewCount
  excerpt
  content
  categories { nodes { name uri } }
  tags { nodes { name uri } }
  featuredImage { node { sourceUrl } }
`;

export async function getHomeBundle(
  first = 10,
  offset = 0,
  includeDesktop = true,
): Promise<any> {
  const query = gql`
    query HomeBundle(
      $first: Int!
      $offset: Int!
      $includeDesktop: Boolean!
    ) {
      homePosts: posts(
        first: $first
        where: {
          offsetPagination: { size: $first, offset: $offset }
          orderby: { field: DATE, order: DESC }
        }
      ) {
        pageInfo { offsetPagination { total } }
        nodes { ${HOME_CARD_FIELDS} }
      }
      recentPosts: posts(
        first: 5
        where: { orderby: { field: DATE, order: DESC } }
      ) {
        nodes { id date uri title viewCount }
      }
      allTags: tags(first: 100) {
        nodes { id name uri count }
      }
      allCategories: categories(first: 100) {
        nodes {
          id
          name
          uri
          count
          parent { node { name } }
          children { nodes { name } }
        }
      }
      stickyPosts {
        id
        databaseId
        date
        uri
        title
        commentCount
        viewCount
        excerpt
        content
        categories { nodes { name uri } }
        tags { nodes { name uri } }
        featuredImage {
          node {
            srcSet
            sourceUrl
            altText
            mediaDetails { height width }
          }
        }
      }
      mostViewedPosts(first: 30) @include(if: $includeDesktop) {
        id
        databaseId
        title
        uri
        commentCount
        viewCount
        categories { nodes { name uri } }
      }
      archiveMonths { month count }
      ${LAYOUT_FIELDS}
    }
  `;
  const { data } = await client.query({
    query,
    variables: { first, offset, includeDesktop },
    fetchPolicy: "no-cache",
  });
  return data;
}
