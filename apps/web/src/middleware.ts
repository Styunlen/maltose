import { defineMiddleware } from "astro/middleware";
import { LANGUAGE_COOKIE, LANGUAGE_MAX_AGE } from "@maltose/shared";
import { languageRequest } from "@/lib/i18n-request";
import { t } from "@/lib/i18n";
import { languageUrl, privateLanguageResponse, resolveLanguage } from "@/lib/language-routing";
import { verifySessionToken, sessionToUser } from "@lib/auth/session";
import { getProxyUrl } from "@lib/graphql-proxy";
import { getLayoutData, warmCache } from "@/api/ssr";
import { logger } from "@/lib/logger";
import {
  buildServerTiming,
  perfStorage,
  perfSummary,
  type PerfStore,
} from "@/lib/perf/context";
import jwt from "jsonwebtoken";
import { createHash } from "node:crypto";
// Warm the shared-cache once per process on the first request (production
// only — dev restarts too often and its module graph re-evaluates). Fire and
// forget: the request proceeds immediately, warming runs in the background.
let warmStarted = false;
if (!import.meta.env.DEV && !warmStarted) {
  warmStarted = true;
  const warmStartedAt = performance.now();
  warmCache()
    .then(() =>
      logger.info(
        { event: "cache.warm", ms: Math.round(performance.now() - warmStartedAt) },
        "cache warmed",
      ),
    )
    .catch((err) => logger.error({ err }, "warmCache failed"));
}
// WPGraphQL JWT carries the user id as a string; normalize to a number for
// consistent comparison against numeric databaseId fields.
function normalizeUserId(raw: unknown): number | null {
  if (raw == null) return null;
  const n = Number(raw);
  return Number.isNaN(n) ? null : n;
}

// ── Token refresh queue (see ADR-0012) ──────────────────────────────────────
// Dedupe concurrent refresh calls per user. Keyed by the sha256 of the refresh
// token so different users (different refresh tokens) never share a refresh.
// The first request to hit an expiring token starts one refresh; the rest
// await the same in-flight promise instead of each firing their own request.
const refreshInFlight = new Map<string, Promise<string | null>>();

function hashToken(t: string): string {
  return createHash("sha256").update(t).digest("hex");
}

async function refreshTokenFor(refreshToken: string): Promise<string | null> {
  const key = hashToken(refreshToken);
  const inFlight = refreshInFlight.get(key);
  if (inFlight) return inFlight;

  const p = (async () => {
    try {
      const res = await fetch(getProxyUrl(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `
            mutation RefreshAuthToken($input: RefreshTokenInput!) {
              refreshToken(input: $input) { authToken authTokenExpiration }
            }
          `,
          variables: { input: { refreshToken } },
        }),
      });
      const data = await res.json();
      return data?.data?.refreshToken?.authToken ?? null;
    } catch {
      return null;
    } finally {
      refreshInFlight.delete(key);
    }
  })();

  refreshInFlight.set(key, p);
  return p;
}

// Apply the refreshed token to the current response + locals.
function applyNewToken(
  context: Parameters<typeof onRequest>[0],
  newToken: string,
): void {
  context.cookies.set("wp_token", newToken, {
    path: "/", httpOnly: true, sameSite: "lax",
    maxAge: 60 * 60 * 24 * 7, secure: import.meta.env.PROD,
  });
  context.locals.wpToken = newToken;
  try {
    const freshDecoded = jwt.decode(newToken) as any;
    context.locals.wpUserId = normalizeUserId(freshDecoded?.data?.user?.id);
  } catch {
    context.locals.wpUserId = null;
  }
}

const SLOW_QUERY_MS = Number(process.env.PERF_SLOW_MS) || 500;
const SLOW_PAGE_MS = Number(process.env.PERF_PAGE_SLOW_MS) || 1000;

export const onRequest = defineMiddleware(async (context, next) => {
  const pathname = context.url.pathname;

  // Local H5 / WeChat DevTools debugging: the behind-the-scenes page frame is
  // either `http://127.0.0.1:<random>` (older tools) or
  // `https://servicewechat.com` (newer tools), and the tool enforces CORS
  // preflight. Native mini-programs send no Origin; production never gets the
  // headers. Keep the allowance dev-only and limited to those dev origins.
  if (import.meta.env.DEV && pathname.startsWith("/api/")) {
    const origin = context.request.headers.get("origin");
    const devOrigin =
      origin &&
      /^(?:https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?|https?:\/\/servicewechat\.com)$/i.test(
        origin,
      );
    if (devOrigin) {
      const corsHeaders: Record<string, string> = {
        "Access-Control-Allow-Origin": origin!,
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
        "Access-Control-Max-Age": "600",
        Vary: "Origin",
      };
      if (context.request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders });
      }
      const response = await next();
      for (const [key, value] of Object.entries(corsHeaders)) {
        response.headers.set(key, value);
      }
      return response;
    }
  }
  const language = resolveLanguage(context.url, context.cookies.get(LANGUAGE_COOKIE)?.value, context.request.method);
  const { lang, page: isPageRequest } = language;
  context.locals.lang = lang;
  if (language.redirect) {
    const target = languageUrl(context.url, lang);
    return privateLanguageResponse(context.redirect(target.pathname + target.search, 302));
  }
  // A speculative fetch should not switch the reader's preference.
  const purpose = context.request.headers.get("sec-purpose") ?? context.request.headers.get("purpose");
  if (language.remember && !purpose?.includes("prefetch")) {
    context.cookies.set(LANGUAGE_COOKIE, lang, {
      path: "/",
      maxAge: LANGUAGE_MAX_AGE,
      sameSite: "lax",
      secure: context.url.protocol === "https:",
      httpOnly: false,
    });
  }
  const bufferForPerf =
    isPageRequest && context.url.searchParams.get("perf") === "buffer";
  const store: PerfStore = {
    route: pathname,
    startedAt: performance.now(),
    queries: [],
  };

  return perfStorage.run(store, async () => {
    // ArticleBundle/HomeBundle pages provide layout in the same SSR query;
    // starting a second LayoutBundle here would duplicate a WP request.
    const usesPageBundle =
      (pathname.startsWith("/archives/post-") && pathname.endsWith(".html")) ||
      (pathname.startsWith("/moments/post-") && pathname.endsWith(".html")) ||
      pathname === "/" ||
      pathname === "/index.html" ||
      pathname.startsWith("/page/");
    if (isPageRequest && !usesPageBundle) {
      // Start site chrome immediately; MainLayout awaits it after the page's
      // own data queries, so the two groups overlap instead of serializing.
      context.locals.layoutDataPromise = getLayoutData();
    }

    let logged = false;
    const logSummary = () => {
      if (logged) return;
      logged = true;
      const total = performance.now() - store.startedAt;
      const summary = perfSummary(store, total);
      const slow =
        summary.ms >= SLOW_PAGE_MS ||
        store.queries.some((q) => q.durationMs >= SLOW_QUERY_MS);
      if (slow) {
        logger.warn({ event: "ssr.perf", ...summary }, "slow page render");
      } else {
        logger.debug({ event: "ssr.perf", ...summary }, "page render");
      }
    };

    const finalize = async (response: Response): Promise<Response> => {
      if (!isPageRequest) return response;
      if (language.privateResponse) response = privateLanguageResponse(response);

      // WordPress Customizer draft preview: never let a CDN/browser cache an
      // unsaved draft response, even if a page later overwrites the header.
      if (
        context.url.searchParams.has("maltose_customize_preview") ||
        context.url.searchParams.has("maltose_decoration_preview")
      ) {
        try {
          response.headers.set("Cache-Control", "private, no-store");
          response.headers.set("X-Robots-Tag", "noindex");
        } catch {
          const headers = new Headers(response.headers);
          headers.set("Cache-Control", "private, no-store");
          headers.set("X-Robots-Tag", "noindex");
          response = new Response(response.body, {
            status: response.status,
            statusText: response.statusText,
            headers,
          });
        }
      }

      // Always declare UTF-8 for HTML. The Node adapter emits `text/html`
      // without a charset, and the WP-injected <title> can precede the
      // <meta charset> tag; without this header some browsers decode the
      // title with the system locale and show mojibake.
      const contentType = response.headers.get("content-type");
      if (contentType?.toLowerCase().startsWith("text/html")) {
        try {
          response.headers.set("Content-Type", "text/html; charset=utf-8");
        } catch {
          // immutable headers: keep the original
        }
      }

      // Synthetic probe mode: buffer the whole stream, then emit a complete
      // Server-Timing header and log. Normal visitors keep streaming and get a
      // header covering only the queries finished before the first byte; the
      // stream-end log still records the rest.
      if (bufferForPerf && response.body) {
        const text = await response.text();
        const total = performance.now() - store.startedAt;
        const headers = new Headers(response.headers);
        try {
          headers.set("Server-Timing", buildServerTiming(store, total));
        } catch {
          // ignore immutable headers
        }
        logSummary();
        return new Response(text, {
          status: response.status,
          statusText: response.statusText,
          headers,
        });
      }

      // The header is written before the body streams, so it can only contain
      // the queries that finished before the first byte. The log below runs at
      // stream end and therefore captures comments/sections rendered later.
      const headerTotal = performance.now() - store.startedAt;
      try {
        response.headers.set(
          "Server-Timing",
          buildServerTiming(store, headerTotal),
        );
      } catch {
        // Static/immutable responses may reject header mutation.
      }

      if (!response.body) {
        logSummary();
        return response;
      }
      try {
        const [clientBody, measuredBody] = response.body.tee();
        measuredBody
          .pipeTo(
            new WritableStream({
              close: logSummary,
              abort: logSummary,
            }),
          )
          .catch(() => logSummary());
        return new Response(clientBody, {
          status: response.status,
          statusText: response.statusText,
          headers: response.headers,
        });
      } catch {
        logSummary();
        return response;
      }
    };

    const sessionCookie = context.cookies.get("session")?.value;

    if (sessionCookie) {
      const session = verifySessionToken(sessionCookie);
      if (session) {
        context.locals.user = sessionToUser(session);
      } else {
        context.cookies.delete("session", { path: "/" });
      }
    }

    // WP JWT: decode, check expiry, auto-refresh if needed
    const wpToken = context.cookies.get("wp_token")?.value || null;
    const wpRefreshToken = context.cookies.get("wp_refresh")?.value || null;
    context.locals.wpToken = wpToken;
    let tokenHandled = false;

    // If wp_token is missing but wp_refresh exists, try to refresh
    if (!wpToken && wpRefreshToken) {
      logger.debug("[token] wp_token missing, wp_refresh exists, attempting silent refresh");
      const newToken = await refreshTokenFor(wpRefreshToken);
      if (newToken) {
        applyNewToken(context, newToken);
        tokenHandled = true;
      } else {
        // Silent refresh failed — drop the stale refresh token.
        context.cookies.delete("wp_refresh", { path: "/" });
        context.locals.wpUserId = null;
      }
    }

    if (!tokenHandled && wpToken) {
      try {
        const decoded = jwt.decode(wpToken) as any;
        const exp = decoded?.exp || 0;
        const now = Date.now();
        const expMs = exp * 1000;
        // WPGraphQL authToken may carry NO `exp` claim (payload is
        // { data: { user: { id } } }). exp===0 means we can't judge staleness →
        // treat as NOT expired and rely on the refresh fallback / WP 401s.
        const expired = exp !== 0 && expMs <= now;
        // Only refresh when truly near expiry (30s) or expired. WP tokens live
        // ~5 min; a 1h window would refresh on every single request (ADR-0012).
        const expiringSoon = exp !== 0 && !expired && expMs - now < 30 * 1000;
        logger.debug(
          { expired, expMs: new Date(expMs).toISOString(), now: new Date(now).toISOString() },
          "[token] expiry state",
        );

        // Try refresh if expired or expiring soon
        if ((expired || expiringSoon) && context.cookies.get("wp_refresh")?.value) {
          const refreshToken = context.cookies.get("wp_refresh")!.value;
          logger.debug({ length: refreshToken.length }, "[token] attempting refresh");
          const newToken = await refreshTokenFor(refreshToken);
          logger.debug({ hasNewToken: !!newToken }, "[token] refresh done");
          if (newToken) {
            applyNewToken(context, newToken);
            tokenHandled = true;
          } else {
            // Refresh failed (e.g. token revoked) — drop the stale refresh token
            // so we don't retry a doomed refresh on every request.
            logger.debug("[token] refresh returned no token, clearing wp_refresh");
            context.cookies.delete("wp_refresh", { path: "/" });
          }
        }

        if (!tokenHandled) {
          // If token is expired and refresh failed or no refresh token, clear it
          if (expired) {
            context.cookies.delete("wp_token", { path: "/" });
            context.cookies.delete("wp_refresh", { path: "/" });
            context.locals.wpToken = null;
            context.locals.wpUserId = null;
          } else {
            context.locals.wpUserId = normalizeUserId(decoded?.data?.user?.id);
          }
        }
      } catch {
        context.cookies.delete("wp_token", { path: "/" });
        context.locals.wpToken = null;
        context.locals.wpUserId = null;
      }
    } else if (!tokenHandled) {
      context.locals.wpUserId = null;
    }

    // 幽灵登录态（ADR-0012 回归修复）：session 有效（UI 显示已登录）但 WP
    // 凭据最终无效（token 缺失 / 过期 / 刷新失败 → wpUserId 为空）。此时
    // 发评论/编辑全部 401，UI 却保持登录。清除 session 并重定向回当前页
    // 带 auth_error，让 AuthToasts 提示重新登录。只对页面请求生效。
    if (
      context.locals.user &&
      context.locals.wpUserId === null &&
      !context.url.pathname.startsWith("/api/") &&
      !context.url.pathname.startsWith("/_astro/") &&
      !context.url.pathname.startsWith("/@") &&
      !/\.(css|js|mjs|json|ico|png|jpg|jpeg|gif|svg|webp|avif|woff2?|ttf|eot|map)$/.test(
        context.url.pathname,
      )
    ) {
      logger.debug("[token] ghost session: wp token ineffective, prompting re-login");
      context.cookies.delete("session", { path: "/" });
      context.locals.user = undefined;
      const url = new URL(context.url);
      url.searchParams.set(
        "auth_error",
        t("auth.expired", undefined, lang),
      );
      url.searchParams.set("auth_hint", t("auth.expiredHint", undefined, lang));
      return finalize(context.redirect(url.toString()));
    }

    if (!isPageRequest) return next();
    return languageRequest.run({ lang, origin: context.url.origin }, async () => finalize(await next()));
  });
});
