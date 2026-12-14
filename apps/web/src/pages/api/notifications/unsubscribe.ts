import type { APIRoute } from "astro";
import {
  unsubscribeViaWordPress,
  verifyUnsubscribeToken,
} from "@/lib/notifications";

export const POST: APIRoute = async ({ request, redirect }) => {
  const contentType = request.headers.get("content-type") || "";
  const isForm =
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data");

  let token = "";
  try {
    if (isForm) {
      const form = await request.formData();
      token = String(form.get("token") || "");
    } else {
      const body = await request.json();
      token = typeof body?.token === "string" ? body.token : "";
    }
  } catch {
    token = "";
  }

  const payload = verifyUnsubscribeToken(token);
  if (!payload) {
    if (isForm) {
      return redirect("/unsubscribe?error=invalid", 303);
    }
    return new Response(JSON.stringify({ error: "链接无效或已过期" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const result = await unsubscribeViaWordPress(token);
  if (!result.ok) {
    if (isForm) {
      return redirect(
        `/unsubscribe?token=${encodeURIComponent(token)}&error=1`,
        303,
      );
    }
    return new Response(JSON.stringify({ error: result.error || "退订失败" }), {
      status: 502,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (isForm) {
    return redirect(
      `/unsubscribe?token=${encodeURIComponent(token)}&done=1`,
      303,
    );
  }
  return new Response(
    JSON.stringify({
      ok: true,
      type: result.type ?? payload.type,
      postId: result.postId ?? payload.post,
      title: result.title || payload.title || "",
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    },
  );
};
