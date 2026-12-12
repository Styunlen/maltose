import {
  LATEST_COMMENTS_QUERY,
  buildChatSections,
  buildCommentMap,
  normalizeCommentNodes,
  type ChatDaySection,
  type FlatComment,
} from "@maltose/core/comment";
import { commentDateValue } from "@maltose/core/time";
import { graphqlRequest, API_BASE } from "@/lib/graphql";
import { authHeader, refreshAuth } from "@/lib/auth";
import { renderCommentMd } from "@/lib/comment-markdown";

interface CommentsData {
  nodeByUri: {
    comments?: { nodes: any[] | null } | null;
  } | null;
}

export interface CommentResult {
  comments: FlatComment[];
  sections: ChatDaySection[];
}

export async function fetchComments(uri: string): Promise<CommentResult> {
  const data = await graphqlRequest<CommentsData>(LATEST_COMMENTS_QUERY, {
    uri,
  });
  const nodes = data.nodeByUri?.comments?.nodes || [];
  const normalized = normalizeCommentNodes(nodes, renderCommentMd);
  const map = buildCommentMap(normalized);
  const comments = [...map.values()].sort(
    (a, b) => commentDateValue(a) - commentDateValue(b),
  );
  return {
    comments,
    sections: buildChatSections(comments),
  };
}

interface CommentApiResponse {
  success?: boolean;
  error?: string;
  comment?: unknown;
  deletedId?: number | string;
}

function requestOnce<T>(
  path: string,
  options: { method: "GET" | "POST"; body?: Record<string, unknown> },
): Promise<{ statusCode: number; data: T }> {
  return new Promise((resolve, reject) => {
    uni.request({
      url: `${API_BASE}${path}`,
      method: options.method,
      header: {
        "Content-Type": "application/json",
        ...authHeader(),
      },
      data: options.body,
      success: (res) =>
        resolve({ statusCode: res.statusCode, data: res.data as T }),
      fail: (err) => reject(new Error(err.errMsg || "请求失败")),
    });
  });
}

/**
 * Comment mutations share one auth shape: Bearer token, refresh on 401 and
 * retry once (the same policy the create route has always used).
 */
async function commentApi<T>(
  path: string,
  options: { method: "GET" | "POST"; body?: Record<string, unknown> },
): Promise<T> {
  let response = await requestOnce<T & CommentApiResponse>(path, options);
  if (response.statusCode === 401) {
    const refreshed = await refreshAuth();
    if (!refreshed) throw new Error("登录已过期，请重新登录");
    response = await requestOnce<T & CommentApiResponse>(path, options);
  }
  const data = (response.data || {}) as T & CommentApiResponse;
  if (
    response.statusCode >= 400 ||
    data.error ||
    data.success === false
  ) {
    throw new Error(data.error || "评论操作失败");
  }
  return data as T;
}

export async function createComment(
  postDatabaseId: number,
  content: string,
  parent?: number | null,
): Promise<void> {
  await commentApi<CommentApiResponse>("/api/comments/create", {
    method: "POST",
    body: { postDatabaseId, content, parent: parent || undefined },
  });
}

export async function updateComment(
  commentId: number,
  content: string,
): Promise<void> {
  await commentApi<CommentApiResponse>("/api/comments/update", {
    method: "POST",
    body: { commentId, content },
  });
}

export async function deleteComment(commentId: number): Promise<void> {
  await commentApi<CommentApiResponse>("/api/comments/delete", {
    method: "POST",
    body: { commentId },
  });
}

export interface CommentHistoryEntry {
  id: string;
  time: number;
  initial: boolean;
  contentHtml: string | null;
}

export interface CommentHistory {
  entries: CommentHistoryEntry[];
  visibility: "inherit" | "public" | "private";
  public: boolean;
}

export function fetchCommentHistory(commentId: number): Promise<CommentHistory> {
  return commentApi<CommentHistory>(`/api/comments/history?commentId=${commentId}`, {
    method: "GET",
  });
}

export async function setCommentHistoryVisibility(
  commentId: number,
  visibility: CommentHistory["visibility"],
): Promise<void> {
  await commentApi<CommentApiResponse>("/api/comments/history", {
    method: "POST",
    body: { action: "visibility", commentId, visibility },
  });
}

export async function deleteCommentHistoryEntry(
  commentId: number,
  entryId: string,
): Promise<void> {
  await commentApi<CommentApiResponse>("/api/comments/history", {
    method: "POST",
    body: { action: "delete", commentId, entryId },
  });
}
