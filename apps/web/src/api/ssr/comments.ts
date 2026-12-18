import { gql } from "@apollo/client";
import { client } from "./client";
import { logger } from "@/lib/logger";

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
