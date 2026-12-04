import { gql } from "@apollo/client/core";
import wpBlocks from "@components/wp-blocks";
import { client } from "@/api/api";
import { COMMENT_NODE_FIELDS } from "@/components/comment/comment-fetch";

/**
 * One SSR request for an article/page: post fields + editorBlocks + first 20
 * comments + comment UI shell + layout + adjacent links.
 *
 * The query is built here because editorBlocks fragments are generated from
 * the block registry (`wpBlocks`). If the theme lacks the new fields
 * (adjacentLinks etc.), the caller falls back to the legacy getNodeByURI path.
 */

function blockFragments(): { entries: string; keys: string } {
  const items = Object.values(wpBlocks) as any[];
  const entries = items
    .filter((item) => item?.fragments)
    .map((item) => item.fragments.entry)
    .join("");
  const keys = items
    .filter((item) => item?.fragments)
    .map((item) => `...${item.fragments.key}`)
    .join("  \n");
  return { entries, keys };
}

export const LAYOUT_FIELDS = `
  menus {
    nodes {
      name
      menuItems { nodes { uri url order label } }
    }
  }
  generalSettings { title url description }
  siteConfig {
    socialLinks { label url iconType icon }
    owner { name description avatar { url } url }
    commentHistoryPublic
    commentGroupTitle
    commentGroupJoinCopy
    commentGroupJoinLabel
    threadCommentsDepth
  }
  announcements(limit: 30) { id date modified content sticky }
`;

const GROUP_META_FIELDS = `
  commentGroupMeta {
    memberCount
    messageCount
    members { databaseId name avatarUrl messageCount lastActiveAt }
    viewerHasCommented
  }
  blockCommentCounts { clientId count }
  commentReplyCounts { commentId count subtreeCount }
`;

const ARTICLE_COMMON_FIELDS = (keys: string) => `
  id
  databaseId
  title
  date
  modified
  uri
  content
  commentCount
  commentStatus
  featuredImage {
    node {
      srcSet
      sourceUrl
      altText
      mediaDetails { width height }
    }
  }
  comments(first: $first, where: { order: DESC }) {
    pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
    nodes { ${COMMENT_NODE_FIELDS} }
  }
  ${GROUP_META_FIELDS}
  adjacentLinks {
    previous { title uri date }
    next { title uri date }
  }
  editorBlocks {
    name
    clientId
    parentClientId
    renderedHtml
    type
    cssClassNames
    ${keys}
  }
`;

/** Post-only fields: `Page` has no excerpt / viewCount / categories / tags. */
const POST_ONLY_FIELDS = `
  excerpt
  viewCount
  categories { nodes { name uri } }
  tags { nodes { name uri } }
`;

export async function getArticleBundle(uri: string): Promise<any> {
  const { entries, keys } = blockFragments();
  const fields = ARTICLE_COMMON_FIELDS(keys);
  const query = gql`
    ${entries}
    query ArticleBundle($uri: String!, $first: Int!) {
      nodeByUri(uri: $uri) {
        __typename
        ... on Post { ${fields} ${POST_ONLY_FIELDS} }
        ... on Page { ${fields} }
      }
      relatedPosts: mostViewedPosts(first: 12) {
        databaseId
        date
        uri
        title
        viewCount
        featuredImage {
          node {
            sourceUrl
            mediaDetails { width height }
          }
        }
      }
      ${LAYOUT_FIELDS}
    }
  `;
  const { data } = await client.query({
    query,
    variables: { uri, first: 20 },
    fetchPolicy: "no-cache",
  });
  return data;
}

/** Layout fields from an ArticleBundle response, for MainLayout. */
export function layoutDataFromBundle(data: any) {
  return {
    primaryMenu: data?.menus?.nodes?.[0] ?? null,
    generalSettings:
      data?.generalSettings ?? {
        title: "AstroPress",
        url: "",
        description: "",
      },
    siteConfig: data?.siteConfig ?? null,
    announcements: data?.announcements ?? null,
  };
}
