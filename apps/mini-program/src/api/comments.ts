import {
  LATEST_COMMENTS_QUERY,
  buildChatSections,
  buildCommentMap,
  normalizeCommentNodes,
  type ChatDaySection,
  type FlatComment,
} from "@maltose/core/comment";
import { commentDateValue } from "@maltose/core/time";
import { graphqlRequest } from "@/lib/graphql";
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
