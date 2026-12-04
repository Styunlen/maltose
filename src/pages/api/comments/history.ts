import type { APIRoute } from "astro";
import { getProxyUrl } from "@lib/graphql-proxy";
import { renderCommentMd } from "@lib/markdown";
import { __internalLruCache } from "@api/api";
import { logger } from "@/lib/logger";

/**
 * Comment edit history bridge (ADR-0046).
 *
 * GET  ?commentId=123 — version list + visibility (public or author/mod);
 *                      content snapshots are rendered server-side.
 * POST { action: "delete", commentId, entryId }
 * POST { action: "visibility", commentId, visibility }
 *
 * WP does the authorization (comment author / blog owner / moderator), using
 * the wp_token when present. Public reads omit the token; the WP resolver then
 * only returns data when the site/comment setting makes history public.
 */

const HISTORY_QUERY = `
  query CommentEditHistory($commentId: Int!) {
    commentEditHistory(commentId: $commentId) {
      entries { id time content initial }
      visibility
      public
    }
  }
`;

const DELETE_MUTATION = `
  mutation DeleteCommentHistory($input: DeleteCommentEditHistoryEntryInput!) {
    deleteCommentEditHistoryEntry(input: $input) { success }
  }
`;

const VISIBILITY_MUTATION = `
  mutation SetCommentHistoryVisibility($input: SetCommentHistoryVisibilityInput!) {
    setCommentHistoryVisibility(input: $input) {
      success
      visibility
      public
    }
  }
`;

interface WpResult {
  data?: any;
  errors?: Array<{ message?: string }>;
}

async function callWp(
  query: string,
  variables: Record<string, unknown>,
  token?: string,
): Promise<WpResult> {
  const res = await fetch(getProxyUrl(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query, variables }),
  });
  return (await res.json()) as WpResult;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

export const GET: APIRoute = async ({ request, cookies }) => {
  const url = new URL(request.url);
  const commentId = Number.parseInt(
    url.searchParams.get("commentId") || "",
    10,
  );
  if (!Number.isFinite(commentId) || commentId <= 0) {
    return json({ error: "commentId 无效" }, 400);
  }

  try {
    const wpToken = cookies.get("wp_token")?.value;
    const result = await callWp(HISTORY_QUERY, { commentId }, wpToken);
    if (result.errors?.length) {
      return json(
        { error: result.errors[0]?.message || "查询编辑历史失败" },
        400,
      );
    }
    const history = result.data?.commentEditHistory;
    if (!history) {
      return json({ error: "无权查看该评论的编辑历史" }, 403);
    }

    const entries = (history.entries ?? []).map((entry: any) => ({
      id: String(entry.id ?? ""),
      time: Number(entry.time ?? 0),
      initial: Boolean(entry.initial),
      contentHtml:
        typeof entry.content === "string" && entry.content !== ""
          ? renderCommentMd(entry.content)
          : null,
    }));

    return json({
      entries,
      visibility: history.visibility ?? "inherit",
      public: Boolean(history.public),
    });
  } catch (err) {
    logger.warn({ err, module: "comments/history" }, "History query failed");
    return json({ error: "查询编辑历史失败" }, 502);
  }
};

export const POST: APIRoute = async ({ request, cookies }) => {
  const wpToken = cookies.get("wp_token")?.value;
  if (!wpToken) {
    return json({ error: "尚未登录 WordPress" }, 401);
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return json({ error: "请求体必须是 JSON 对象" }, 400);
  }

  const commentId = Number.parseInt(String(body?.commentId ?? ""), 10);
  if (!Number.isFinite(commentId) || commentId <= 0) {
    return json({ error: "commentId 无效" }, 400);
  }

  try {
    if (body?.action === "delete") {
      const entryId = String(body?.entryId ?? "");
      if (!entryId) {
        return json({ error: "entryId 无效" }, 400);
      }
      const result = await callWp(
        DELETE_MUTATION,
        { input: { commentId, entryId } },
        wpToken,
      );
      if (result.errors?.length) {
        return json(
          { error: result.errors[0]?.message || "删除编辑记录失败" },
          400,
        );
      }
      __internalLruCache.deleteByPrefix("CommentUiMeta:");
      __internalLruCache.deleteByPrefix("GetNodeByURI:");
    __internalLruCache.deleteByPrefix("CommentUiBundle:");
    __internalLruCache.deleteByPrefix("ArticleBundle:");
      return json({ success: Boolean(result.data?.deleteCommentEditHistoryEntry?.success) });
    }

    if (body?.action === "visibility") {
      const visibility = String(body?.visibility ?? "");
      if (!["inherit", "public", "private"].includes(visibility)) {
        return json({ error: "visibility 无效" }, 400);
      }
      const result = await callWp(
        VISIBILITY_MUTATION,
        { input: { commentId, visibility } },
        wpToken,
      );
      if (result.errors?.length) {
        return json(
          { error: result.errors[0]?.message || "更新可见性失败" },
          400,
        );
      }
      __internalLruCache.deleteByPrefix("CommentUiMeta:");
      __internalLruCache.deleteByPrefix("GetNodeByURI:");
      const payload = result.data?.setCommentHistoryVisibility;
      return json({
        success: Boolean(payload?.success),
        visibility: payload?.visibility ?? "inherit",
        public: Boolean(payload?.public),
      });
    }

    return json({ error: "未知操作" }, 400);
  } catch (err) {
    logger.warn({ err, module: "comments/history" }, "History mutation failed");
    return json({ error: "操作编辑历史失败" }, 502);
  }
};
