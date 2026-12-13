import type { APIRoute } from "astro";
import {
  exchangeCodeForTokens,
  parseUserFromIdToken,
} from "@lib/auth/authentik";
import { createSessionToken } from "@lib/auth/session";
import { sanitizeReturnTo } from "@lib/url";
import { logger } from "@/lib/logger";

export const GET: APIRoute = async ({ url, redirect, cookies }) => {
  const storedStateRaw = cookies.get("auth_state")?.value;
  let storedState: { state?: string; returnTo?: string } | null = null;
  try {
    storedState = storedStateRaw ? JSON.parse(storedStateRaw) : null;
  } catch {
    storedState = null;
  }
  const returnTo = sanitizeReturnTo(storedState?.returnTo || "/");

  const errorRedirect = (error: string, hint: string) => {
    const params = new URLSearchParams({
      redirect: returnTo,
      auth_error: error,
      auth_hint: hint,
    });
    return `/login?${params.toString()}`;
  };

  try {
    const code = url.searchParams.get("code");
    const stateParam = url.searchParams.get("state");

    if (!code) {
      return redirect(errorRedirect("授权失败", "未收到授权码，请重试"));
    }

    cookies.delete("auth_state", { path: "/" });

    if (!storedState) {
      return redirect(
        errorRedirect("授权失败", "登录状态已失效，请重新登录"),
      );
    }

    if (storedState.state !== stateParam) {
      return redirect(errorRedirect("授权失败", "state 不匹配，请重试"));
    }

    // Exchange the authorization code for tokens
    const tokens = await exchangeCodeForTokens(code);

    // Parse user info from the id_token
    const user = parseUserFromIdToken(tokens.id_token);
    if (!user) {
      return redirect(errorRedirect("登录失败", "无法解析用户信息"));
    }

    // Create our own session JWT and store as httpOnly cookie
    const sessionToken = createSessionToken(user);

    cookies.set("session", sessionToken, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 7, // 7 days
      secure: import.meta.env.PROD,
    });

    // Redirect to WordPress SSO init instead of directly to returnTo
    const wpReturnTo = encodeURIComponent(returnTo);
    return redirect(`/api/auth/wp-init?returnTo=${wpReturnTo}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error({ err: error }, "OIDC callback error");

    let hint = "";
    if (message.includes("invalid_client")) {
      hint = "客户端验证失败，请确认 AUTHENTIK_CLIENT_ID 和 AUTHENTIK_CLIENT_SECRET 配置正确";
    } else if (message.includes("redirect_uri_mismatch")) {
      hint =
        "Redirect URI 不匹配，请在 Authentik 后台添加: " +
        (import.meta.env.DEV
          ? "http://localhost:4321/api/auth/callback"
          : `${process.env.APP_URL || "https://your-domain"}/api/auth/callback`);
    } else {
      hint = message.slice(0, 120);
    }

    return redirect(errorRedirect("登录失败", hint));
  }
};
