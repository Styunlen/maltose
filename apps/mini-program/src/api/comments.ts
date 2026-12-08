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

interface CreateResponse {
  success?: boolean;
  error?: string;
  comment?: unknown;
}

function requestCreate(
  postDatabaseId: number,
  content: string,
): Promise<{ statusCode: number; data: CreateResponse }> {
  return new Promise((resolve, reject) => {
    uni.request({
      url: `${API_BASE}/api/comments/create`,
      method: "POST",
      header: {
        "Content-Type": "application/json",
        ...authHeader(),
      },
      data: { postDatabaseId, content },
      success: (res) => resolve({ statusCode: res.statusCode, data: res.data as CreateResponse }),
      fail: (err) => reject(new Error(err.errMsg || "评论提交失败")),
    });
  });
}

export async function createComment(
  postDatabaseId: number,
  content: string,
): Promise<void> {
  let response = await requestCreate(postDatabaseId, content);
  if (response.statusCode === 401) {
    const refreshed = await refreshAuth();
    if (!refreshed) throw new Error("登录已过期，请重新登录");
    response = await requestCreate(postDatabaseId, content);
  }
  if (response.statusCode >= 400 || response.data?.error || response.data?.success === false) {
    throw new Error(response.data?.error || "评论提交失败");
  }
}
