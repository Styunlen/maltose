import { atom } from "nanostores";
import { fetchPageRefresh, type PageRefreshResult } from "@/api/web/comments";

export { type PageRefreshResult };

/**
 * Page-level comment data store.
 *
 * SSR ArticleBundle/HomeBundle already ships the first 20 comments and the
 * comment shell. This store is the single client-side refresh path shared by
 * CommentSection / ParagraphComments: concurrent `maltose:comment-posted`
 * events share one request instead of each island fetching on its own.
 *
 * The GraphQL request itself is issued through `@/api/web/comments` (shared
 * browser client); this module only coalesces in-flight calls and updates the
 * shared atoms.
 */

export const pageCommentsStore = atom<any[] | null>(null);
export const pageGroupMetaStore = atom<any | null>(null);
export const pageBlockCountsStore = atom<any[] | null>(null);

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

  const promise = fetchPageRefresh(uri)
    .then((result) => {
      pageCommentsStore.set(result.nodes);
      if (result.groupMeta) pageGroupMetaStore.set(result.groupMeta);
      pageBlockCountsStore.set(result.blockCounts);
      return result;
    })
    .finally(() => {
      if (inflight?.uri === uri) inflight = null;
    });

  inflight = { uri, promise };
  return promise;
}
