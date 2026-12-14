import type { APIRoute } from "astro";
import { getRequestWpToken } from "@/lib/auth/request-token";
import { logger } from "@/lib/logger";
import { restoreNotifications } from "@/lib/notifications";

export const POST: APIRoute = async ({ request, cookies }) => {
  const token = getRequestWpToken(request, cookies);
  if (!token) {
    return new Response(JSON.stringify({ error: "请先登录" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }
  try {
    const body = await request.json();
    const ids = Array.isArray(body?.ids)
      ? body.ids.map((id: unknown) => Number(id)).filter((id: number) => id > 0)
      : [];
    const updated = await restoreNotifications(token, ids);
    return new Response(JSON.stringify({ updated }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    logger.warn({ err, module: "notifications" }, "restore failed");
    return new Response(JSON.stringify({ error: "操作失败，请稍后重试" }), {
      status: 502,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  }
};
