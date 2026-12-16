import { atom } from "nanostores";
import { COMMENT_NODE_FIELDS } from "@/components/comment/comment-fetch";

/**
 * Page-level comment data store.
 *
 * SSR ArticleBundle/HomeBundle already ships the first 20 comments and the
 * comment shell. This store is the single client-side refresh path shared by
 * CommentSection / ParagraphComments: concurrent `maltose:comment-posted`
 * events share one request instead of each island fetching on its own.
 */

export interface PageRefreshResult {
  nodes: any[];
  counts: any[];
  groupMeta: any | null;
  blockCounts: any[];
}

export const pageCommentsStore = atom<any[] | null>(null);
export const pageGroupMetaStore = atom<any | null>(null);
export const pageBlockCountsStore = atom<any[] | null>(null);

const CLIENT_PAGE_DATA_QUERY = `
  query ClientPageData($uri: String!, $first: Int!) {
    nodeByUri(uri: $uri) {
      ... on Post {
        comments(first: $first, where: { order: DESC }) {
          nodes { ${COMMENT_NODE_FIELDS} }
        }
        commentGroupMeta {
          memberCount
          messageCount
          members { databaseId name avatarUrl messageCount lastActiveAt }
          viewerHasCommented
        }
        blockCommentCounts { clientId count }
        commentReplyCounts { commentId count subtreeCount }
      }
      ... on Page {
        comments(first: $first, where: { order: DESC }) {
          nodes { ${COMMENT_NODE_FIELDS} }
        }
        commentGroupMeta {
          memberCount
          messageCount
          members { databaseId name avatarUrl messageCount lastActiveAt }
          viewerHasCommented
        }
        blockCommentCounts { clientId count }
        commentReplyCounts { commentId count subtreeCount }
      }
      ... on Moment {
        comments(first: $first, where: { order: DESC }) {
          nodes { ${COMMENT_NODE_FIELDS} }
        }
        commentGroupMeta {
          memberCount
          messageCount
          members { databaseId name avatarUrl messageCount lastActiveAt }
          viewerHasCommented
        }
        blockCommentCounts { clientId count }
        commentReplyCounts { commentId count subtreeCount }
      }
    }
  }
`;

/** Seed the store from SSR props; later islands read the same object. */
export function hydratePageComments(data: {
  comments?: any[];
  groupMeta?: any | null;
  blockCounts?: any[] | null;
}) {
  if (data.comments?.length) pageCommentsStore.set(data.comments);
  if (data.groupMeta) pageGroupMetaStore.set(data.groupMeta);
  if (data.blockCounts) pageBlockCountsStore.set(data.blockCounts);
}

let inflight: { uri: string; promise: Promise<PageRefreshResult> } | null = null;

export function refreshPageComments(uri: string): Promise<PageRefreshResult> {
  if (inflight?.uri === uri) return inflight.promise;

  const promise = (async () => {
    const res = await fetch("/api/graphql-proxy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: CLIENT_PAGE_DATA_QUERY,
        variables: { uri, first: 100 },
      }),
    });
    const json = await res.json();
    if (!res.ok || json?.errors?.length) {
      throw new Error(json?.errors?.[0]?.message || "评论刷新失败");
    }
    const payload = json?.data?.nodeByUri;
    const result: PageRefreshResult = {
      nodes: payload?.comments?.nodes ?? [],
      counts: payload?.commentReplyCounts ?? [],
      groupMeta: payload?.commentGroupMeta ?? null,
      blockCounts: payload?.blockCommentCounts ?? [],
    };
    pageCommentsStore.set(result.nodes);
    if (result.groupMeta) pageGroupMetaStore.set(result.groupMeta);
    pageBlockCountsStore.set(result.blockCounts);
    return result;
  })().finally(() => {
    if (inflight?.uri === uri) inflight = null;
  });

  inflight = { uri, promise };
  return promise;
}
