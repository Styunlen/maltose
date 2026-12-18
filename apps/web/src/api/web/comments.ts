import {
  browserClient,
  type BrowserGraphQLOptions,
} from "@/api/web/client";
import { COMMENT_NODE_FIELDS } from "@maltose/core/comment";

/**
 * Browser-side comment transport: shared comment GraphQL documents (via the
 * proxy) plus the `/api/comments/*` REST bridges (create/update/delete/raw/
 * rebind/history).
 *
 * Comment reads/loads already render inline or fallback errors, so the
 * GraphQL helper reports failures to the global error tracker but never
 * auto-toasts; callers can still opt into `silent: true` for expected
 * fallbacks (e.g. paragraph block query when the theme is not deployed).
 */
export async function requestCommentGraphQL<T = any>(
  query: string,
  variables: Record<string, unknown>,
  options: BrowserGraphQLOptions = {},
): Promise<T> {
  return browserClient.graphql<T>(query, variables, {
    toastOnError: false,
    ...options,
  });
}

export interface PageRefreshResult {
  nodes: any[];
  counts: any[];
  groupMeta: any | null;
  blockCounts: any[];
}

export const CLIENT_PAGE_DATA_QUERY = `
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

export async function fetchPageRefresh(uri: string): Promise<PageRefreshResult> {
  const data = await requestCommentGraphQL<any>(CLIENT_PAGE_DATA_QUERY, {
    uri,
    first: 100,
  });
  const payload = data?.nodeByUri;
  return {
    nodes: payload?.comments?.nodes ?? [],
    counts: payload?.commentReplyCounts ?? [],
    groupMeta: payload?.commentGroupMeta ?? null,
    blockCounts: payload?.blockCommentCounts ?? [],
  };
}

const COMMENTS_BASE = "/api/comments";

export interface CreateCommentInput {
  postDatabaseId: number;
  content: string;
  parent?: number;
  blockReference?: { clientId: string; snippet: string };
  userAgent?: string;
}

export async function createComment(input: CreateCommentInput) {
  return browserClient.request<any>(`${COMMENTS_BASE}/create`, {
    method: "POST",
    body: input,
    toastOnError: false,
  });
}

export async function deleteComment(commentId: string) {
  return browserClient.request<any>(`${COMMENTS_BASE}/delete`, {
    method: "POST",
    body: { commentId },
    toastOnError: false,
  });
}

export async function updateComment(commentId: string, content: string) {
  return browserClient.request<any>(`${COMMENTS_BASE}/update`, {
    method: "POST",
    body: { commentId, content },
    toastOnError: false,
  });
}

export async function fetchCommentRaw(commentDatabaseId: number) {
  return browserClient.request<{ content?: string }>(`${COMMENTS_BASE}/raw`, {
    method: "POST",
    body: { commentDatabaseId },
    toastOnError: false,
  });
}

export interface RebindCommentInput {
  commentDatabaseId: number;
  clientId: string;
  snippet?: string;
}

export async function rebindComment(input: RebindCommentInput) {
  return browserClient.request<{ success?: boolean; error?: string }>(
    `${COMMENTS_BASE}/rebind`,
    {
      method: "POST",
      body: input,
      toastOnError: false,
    },
  );
}

export interface CommentHistoryEntry {
  id: string;
  time: number;
  initial: boolean;
  contentHtml: string | null;
}

export interface CommentHistoryResponse {
  entries?: CommentHistoryEntry[];
  visibility?: string;
  public?: boolean;
  error?: string;
}

export async function fetchCommentHistory(commentId: number) {
  return browserClient.request<CommentHistoryResponse>(
    `${COMMENTS_BASE}/history`,
    {
      query: { commentId },
      cache: "no-store",
      toastOnError: false,
    },
  );
}

export async function setCommentHistoryVisibility(input: {
  commentId: number;
  visibility: string;
}) {
  return browserClient.request<{
    success?: boolean;
    visibility?: string;
    public?: boolean;
    error?: string;
  }>(`${COMMENTS_BASE}/history`, {
    method: "POST",
    body: { action: "visibility", ...input },
    toastOnError: false,
  });
}

export async function deleteCommentHistoryEntry(input: {
  commentId: number;
  entryId: string;
}) {
  return browserClient.request<{ success?: boolean; error?: string }>(
    `${COMMENTS_BASE}/history`,
    {
      method: "POST",
      body: { action: "delete", ...input },
      toastOnError: false,
    },
  );
}
