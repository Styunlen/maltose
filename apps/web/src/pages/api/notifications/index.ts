import type { APIRoute } from "astro";
import { getRequestWpToken } from "@/lib/auth/request-token";
import { logger } from "@/lib/logger";
import { getNotifications } from "@/lib/notifications";

export const GET: APIRoute = async ({ request, cookies, url }) => {
  const token = getRequestWpToken(request, cookies);
  if (!token) {
    return new Response(JSON.stringify({ error: "请先登录" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }
  const rawStatus = url.searchParams.get("status") || "all";
  const status = ["all", "unread", "trash"].includes(rawStatus)
    ? (rawStatus as "all" | "unread" | "trash")
    : "all";
  const first = Math.max(
    1,
    Math.min(50, Number(url.searchParams.get("first")) || 20),
  );
  const after = Math.max(0, Number(url.searchParams.get("after")) || 0);
  try {
    const data = await getNotifications(token, { status, first, after });
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    logger.warn({ err, module: "notifications" }, "notification list failed");
    return new Response(JSON.stringify({ error: "读取通知失败，请稍后重试" }), {
      status: 502,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  }
};
