/**
 * Web transport for the shared comment GraphQL documents (ADR-0051).
 * Documents and pure normalizers live in @maltose/core so a mini-program can
 * reuse them; only the /api/graphql-proxy call is web-specific.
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

export async function requestCommentGraphQL(
  query: string,
  variables: Record<string, unknown>,
) {
  const res = await fetch("/api/graphql-proxy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const data = await res.json();
  if (!res.ok || data?.errors?.length) {
    throw new Error(data?.errors?.[0]?.message || "评论加载失败");
  }
  return data.data;
}
