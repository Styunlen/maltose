import type { APIRoute } from "astro";
import { getRequestWpToken } from "@/lib/auth/request-token";
import { logger } from "@/lib/logger";
import {
  getReactionFavorites,
  toggleReactionFavoriteServer,
} from "@/lib/reaction-favorites-server";

export const GET: APIRoute = async ({ request, cookies }) => {
  const token = getRequestWpToken(request, cookies);
  if (!token) {
    return new Response(JSON.stringify({ error: "请先登录" }), {
      status: 401,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  }
  try {
    const favorites = await getReactionFavorites(token);
    return new Response(JSON.stringify({ favorites }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    logger.warn({ err, module: "reactions" }, "favorites read failed");
    return new Response(JSON.stringify({ error: "读取收藏失败" }), {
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
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  }
  try {
    const body = await request.json();
    if (Array.isArray(body?.merge)) {
      let favorites = await getReactionFavorites(token);
      for (const item of body.merge) {
        if (typeof item !== "string" || favorites.includes(item)) continue;
        try {
          favorites = await toggleReactionFavoriteServer(token, item, true);
        } catch {
          // Skip invalid/over-limit local entries and keep the server list.
          break;
        }
      }
      return new Response(JSON.stringify({ favorites }), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      });
    }
    const key = typeof body?.key === "string" ? body.key : "";
    if (!key || typeof body?.favorite !== "boolean") {
      return new Response(JSON.stringify({ error: "参数不完整" }), {
        status: 400,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      });
    }
    const favorites = await toggleReactionFavoriteServer(
      token,
      key,
      body.favorite,
    );
    return new Response(JSON.stringify({ favorites }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    logger.warn({ err, module: "reactions" }, "favorites update failed");
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : "收藏保存失败",
      }),
      {
        status: 400,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      },
    );
  }
};
