import type { APIRoute } from "astro";
import { getRequestWpToken } from "@/lib/auth/request-token";
import { logger } from "@/lib/logger";
import {
  getNotificationPreferences,
  updateNotificationPreferences,
} from "@/lib/notifications";

export const GET: APIRoute = async ({ request, cookies }) => {
  const token = getRequestWpToken(request, cookies);
  if (!token) {
    return new Response(JSON.stringify({ error: "请先登录" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }
  try {
    const preferences = await getNotificationPreferences(token);
    return new Response(JSON.stringify({ preferences }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    logger.warn({ err, module: "notifications" }, "preferences read failed");
    return new Response(JSON.stringify({ error: "读取偏好失败，请稍后重试" }), {
      status: 502,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
};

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
    const fields: { reactionInSite?: boolean; reactionEmail?: boolean } = {};
    if (typeof body?.reactionInSite === "boolean") {
      fields.reactionInSite = body.reactionInSite;
    }
    if (typeof body?.reactionEmail === "boolean") {
      fields.reactionEmail = body.reactionEmail;
    }
    const preferences = await updateNotificationPreferences(token, fields);
    return new Response(JSON.stringify({ preferences }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    logger.warn({ err, module: "notifications" }, "preferences update failed");
    return new Response(JSON.stringify({ error: "保存失败，请稍后重试" }), {
      status: 502,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
};
