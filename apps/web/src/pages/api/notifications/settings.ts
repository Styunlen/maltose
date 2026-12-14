import type { APIRoute } from "astro";
import { getRequestWpToken } from "@/lib/auth/request-token";
import { logger } from "@/lib/logger";
import {
  getNotificationSubscriptions,
  updateNotificationSubscription,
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
    const subscriptions = await getNotificationSubscriptions(token);
    return new Response(JSON.stringify({ subscriptions }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    logger.warn({ err, module: "notifications" }, "subscription list failed");
    return new Response(JSON.stringify({ error: "读取订阅失败，请稍后重试" }), {
      status: 502,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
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
    const postId = Number(body?.postId);
    if (!Number.isFinite(postId) || postId <= 0) {
      return new Response(JSON.stringify({ error: "文章参数不正确" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    const fields: { emailReply?: boolean; emailPost?: boolean } = {};
    if (typeof body?.emailReply === "boolean")
      fields.emailReply = body.emailReply;
    if (typeof body?.emailPost === "boolean") fields.emailPost = body.emailPost;
    const subscription = await updateNotificationSubscription(
      token,
      postId,
      fields,
    );
    return new Response(JSON.stringify({ subscription }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    logger.warn({ err, module: "notifications" }, "subscription update failed");
    return new Response(JSON.stringify({ error: "保存失败，请稍后重试" }), {
      status: 502,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  }
};
