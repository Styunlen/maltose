/**
 * Web transport for the shared comment GraphQL documents (ADR-0051).
 * Documents and pure normalizers live in @maltose/core so a mini-program can
 * reuse them; the request transport lives in `@/api/web/comments` so every
 * browser request goes through the shared browser client.
 */
export {
  COMMENT_NODE_FIELDS,
  OLDER_COMMENTS_QUERY,
  NEWER_COMMENTS_QUERY,
  LATEST_COMMENTS_QUERY,
  COMMENT_CHILDREN_QUERY,
  COMMENT_BY_ID_QUERY,
  normalizeCommentNodes,
  mergeCommentLists,
} from "@maltose/core/comment";

export { requestCommentGraphQL } from "@/api/web/comments";
