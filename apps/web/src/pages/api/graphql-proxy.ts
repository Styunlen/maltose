import type { APIRoute } from "astro";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { RateLimiterMemory, RateLimiterRedis } from "rate-limiter-flexible";
import { connectRedisIfConfigured } from "@lib/auth/redis";
import { getRequestWpToken } from "@/lib/auth/request-token";
import { resolveClientIp } from "@/lib/client-address";
import { publishPostEvent } from "@/lib/event-bus";
import {
  generateVisitorToken,
  visitorActorFromToken,
  VISITOR_COOKIE,
  VISITOR_COOKIE_OPTIONS,
} from "@/lib/visitor-id";
import RateLimiterLmdb from "@/lib/rate-limit/lmdb-limiter";
import { logger } from "@/lib/logger";

const WP_GRAPHQL_URL =
  process.env.WORDPRESS_API_URL || "https://styunlen.cn/graphql";

const VIEW_RATE_LIMIT_OPTS = {
  points: 1, // one recorded view
  duration: 60, // per 60 seconds per IP+post
  keyPrefix: "view_rate",
};

// OTP send is a public mutation — throttle per IP to prevent mail-bombing
// (the WP side only throttles per-email; a bot can otherwise spray addresses).
// Default 10/hr balances normal users (retry after lost mail, switching
// mailbox) with abuse protection; the WP-side 60s per-email resend gate is the
// second layer. Override via env (units match rate-limiter-flexible: points +
// duration in SECONDS): OTP_SEND_RATE_LIMIT / OTP_SEND_RATE_WINDOW_SEC.
const OTP_SEND_RATE_LIMIT_OPTS = {
  points: Number(process.env.OTP_SEND_RATE_LIMIT) || 10,
  duration: Number(process.env.OTP_SEND_RATE_WINDOW_SEC) || 3600,
  keyPrefix: "otp_send",
};

// LMDB counters live next to the GraphQL cache by default: that directory is
// created by the deploy user, while the parent `.cache` can be root-owned
// (which made a relative `.cache/ratelimit` throw EACCES and every OTP send
// look like a 429). Override with RATE_LIMIT_LMDB_PATH when needed.
const LMDB_RATE_LIMIT_PATH =
  process.env.RATE_LIMIT_LMDB_PATH ||
  join(process.env.GRAPHQL_CACHE_PATH || ".cache/graphql", "ratelimit");

// Lazy-initialized rate limiter. The backend follows the cache driver
// (GRAPHQL_CACHE_DRIVER, ADR-0032): redis → shared via Redis (multi-instance
// pm2), lmdb → shared via LMDB file (multi-process, no server), anything else
// → in-process memory (single-instance). The CACHE_DRIVER is the single source
// of truth for "is a shared backend available in this environment".
interface ConsumeLimiter {
  consume(key: string): Promise<unknown>;
}
type AnyLimiter =
  | (RateLimiterMemory & ConsumeLimiter)
  | (RateLimiterRedis & ConsumeLimiter)
  | (RateLimiterLmdb & ConsumeLimiter);

async function createLimiter(opts: {
  points: number;
  duration: number;
  keyPrefix: string;
}): Promise<AnyLimiter> {
  const driver = process.env.GRAPHQL_CACHE_DRIVER || "memory";

  if (driver === "redis") {
    const client = await connectRedisIfConfigured();
    if (client) {
      return new RateLimiterRedis({ storeClient: client, ...opts });
    }
    logger.warn({ module: "rate-limit" }, "redis driver requested but Redis unavailable — using memory");
  }

  if (driver === "lmdb") {
    return new RateLimiterLmdb({ ...opts, path: LMDB_RATE_LIMIT_PATH });
  }

  return new RateLimiterMemory(opts);
}

let viewRateLimiterPromise: Promise<AnyLimiter> | null = null;

function getViewRateLimiter(): Promise<AnyLimiter> {
  if (!viewRateLimiterPromise) {
    viewRateLimiterPromise = createLimiter(VIEW_RATE_LIMIT_OPTS).catch((err) => {
      logger.error(
        { err, module: "rate-limit" },
        "view rate-limit backend unavailable — using in-memory fallback",
      );
      return new RateLimiterMemory(VIEW_RATE_LIMIT_OPTS);
    });
  }
  return viewRateLimiterPromise;
}

let otpSendLimiterPromise: Promise<AnyLimiter> | null = null;
let otpFallbackLimiter: RateLimiterMemory | null = null;

function getOtpSendLimiter(): Promise<AnyLimiter> {
  if (!otpSendLimiterPromise) {
    otpSendLimiterPromise = createLimiter(OTP_SEND_RATE_LIMIT_OPTS).catch((err) => {
      logger.error(
        { err, module: "rate-limit" },
        "OTP rate-limit backend unavailable — using in-memory fallback",
      );
      return new RateLimiterMemory(OTP_SEND_RATE_LIMIT_OPTS);
    });
  }
  return otpSendLimiterPromise;
}

async function consumeOtpSend(ip: string): Promise<boolean> {
  try {
    const limiter = await getOtpSendLimiter();
    await limiter.consume(ip);
    return true;
  } catch (err) {
    // A quota rejection is a RateLimiterRes object, not an Error. Anything
    // else means the backend broke mid-flight; fall back to per-process memory
    // rather than turning an outage into a fake "too many requests" message.
    if (err instanceof Error) {
      logger.error(
        { err, module: "graphql-proxy", ip },
        "OTP rate-limit backend failed — using in-memory fallback",
      );
      otpFallbackLimiter ??= new RateLimiterMemory(OTP_SEND_RATE_LIMIT_OPTS);
      try {
        await otpFallbackLimiter.consume(ip);
        return true;
      } catch {
        return false;
      }
    }
    logger.warn({ module: "graphql-proxy", ip }, "sendEmailOtp rate limited");
    return false;
  }
}

const REACTION_ACTOR_RATE_LIMIT_OPTS = {
  points: 60,
  duration: 60,
  keyPrefix: "reaction_actor",
};
const REACTION_IP_RATE_LIMIT_OPTS = {
  points: 120,
  duration: 60,
  keyPrefix: "reaction_ip",
};

let reactionActorLimiterPromise: Promise<AnyLimiter> | null = null;
let reactionIpLimiterPromise: Promise<AnyLimiter> | null = null;

function getReactionActorLimiter(): Promise<AnyLimiter> {
  if (!reactionActorLimiterPromise) {
    reactionActorLimiterPromise = createLimiter(REACTION_ACTOR_RATE_LIMIT_OPTS).catch(
      (err) => {
        logger.error(
          { err, module: "rate-limit" },
          "reaction actor limiter unavailable — using in-memory fallback",
        );
        return new RateLimiterMemory(REACTION_ACTOR_RATE_LIMIT_OPTS);
      },
    );
  }
  return reactionActorLimiterPromise;
}

function getReactionIpLimiter(): Promise<AnyLimiter> {
  if (!reactionIpLimiterPromise) {
    reactionIpLimiterPromise = createLimiter(REACTION_IP_RATE_LIMIT_OPTS).catch(
      (err) => {
        logger.error(
          { err, module: "rate-limit" },
          "reaction IP limiter unavailable — using in-memory fallback",
        );
        return new RateLimiterMemory(REACTION_IP_RATE_LIMIT_OPTS);
      },
    );
  }
  return reactionIpLimiterPromise;
}

async function consumeOneLimit(
  promise: Promise<AnyLimiter>,
  key: string,
): Promise<boolean> {
  try {
    const limiter = await promise;
    await limiter.consume(key);
    return true;
  } catch (err) {
    if (err instanceof Error) {
      // Backend failure: fail open on the limiter rather than blocking likes.
      logger.error({ err, module: "graphql-proxy", key }, "reaction limiter failed");
      return true;
    }
    return false;
  }
}

async function mergeVisitorReactions(
  visitorActor: string,
  token: string,
): Promise<boolean> {
  try {
    const res = await fetch(WP_GRAPHQL_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...buildSignatureHeaders(),
      },
      body: JSON.stringify({
        query: `
          mutation MergeVisitorReactions($actor: String!) {
            mergeVisitorReactions(input: { visitorActor: $actor }) {
              merged
              error
            }
          }
        `,
        variables: { actor: visitorActor },
      }),
    });
    const data = await res.json().catch(() => null);
    const error =
      data?.errors?.[0]?.message || data?.data?.mergeVisitorReactions?.error;
    return !error;
  } catch (err) {
    logger.warn({ err, module: "graphql-proxy" }, "visitor reaction merge failed");
    return false;
  }
}

function getSecret(): string {
  const secret = process.env.WP_GRAPHQL_SECRET_KEY;
  if (!secret || secret === "change-me") {
    if (import.meta.env.PROD) {
      throw new Error("WP_GRAPHQL_SECRET_KEY is not configured. Set it in .env before deploying.");
    }
    logger.warn({ module: "graphql-proxy" }, "WP_GRAPHQL_SECRET_KEY is using a placeholder value — set it before deploying.");
  }
  return secret || "change-me";
}

function getExpireSeconds(): number {
  return Number(process.env.WP_SIGN_EXPIRE_SECONDS) || 60;
}

function graphqlOperationName(query: string): string {
  const match = /(?:query|mutation)\s+([A-Za-z0-9_]+)/.exec(query || "");
  return match?.[1] || "anonymous";
}

/**
 * Generate signature headers for a given timestamp.
 * Signature = SHA256(secret + timestamp)
 */
function buildSignatureHeaders(): Record<string, string> {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = createHash("sha256")
    .update(getSecret() + timestamp)
    .digest("hex");
  return {
    "X-Graphql-Timestamp": timestamp,
    "X-Graphql-Signature": signature,
  };
}

// Blacklisted operations — rejected even with a valid session (defense-in-depth against open-relay abuse)
// updateUser is deliberately allowed (self-service profile edits, ADR-0030);
// revokeUserSecret is allowed (logout must invalidate the refresh token server-side, 方案 A);
// all other user mutations stay blocked.
const BLOCKED_PATTERNS = [
  /__schema\b/,
  /__type\b/,
  /\b(?:createUser|deleteUser|registerUser|resetUserPassword)\b/,
  /\b(?:updateSettings|updateOptions)\b/,
  /\b(?:createPost|updatePost|deletePost|createPage|updatePage|deletePage)\b/,
  /\b(?:createMediaItem|updateMediaItem|deleteMediaItem)\b/,
  /\b(?:createCategory|updateCategory|deleteCategory|createTag|updateTag|deleteTag)\b/,
  /\b(?:updatePlugin|updateTheme)\b/,
  /\b(?:linkUserIdentity|refreshUserSecret|restoreComment)\b/,
];

function isBlocked(query: string): boolean {
  return BLOCKED_PATTERNS.some((re) => re.test(query));
}

// Any mutation requires an authenticated wp_token. Queries stay open.
function isMutation(query: string): boolean {
  return /^\s*mutation\b/m.test(query);
}

function hasAuth(request: Request): boolean {
  // Coarse gate only — the real auth is WPGraphQL's JWT check on the WP side.
  // Requiring a Bearer-shaped header filters obviously-invalid anonymous calls
  // without pretending this is a validation layer.
  const h = request.headers.get("Authorization") || "";
  return /^Bearer\s+\S+/.test(h);
}

function isRecordPostView(query: string): boolean {
  return /\brecordPostView\s*\(/.test(query);
}

function getViewKey(clientAddress: string, variables: any): string {
  const postId = String(variables?.postId ?? "unknown");
  return createHash("sha256")
    .update(`${clientAddress}:${postId}`)
    .digest("hex")
    .slice(0, 32);
}

export const POST: APIRoute = async (context) => {
  const { request } = context;
  const clientAddress = resolveClientIp(context);

  try {
    const body = await request.json();
    const { query, variables } = body;

    if (!query) {
      return new Response(
        JSON.stringify({ error: "Missing query" }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }

    // Reject blocked operations
    if (isBlocked(query)) {
      return new Response(
        JSON.stringify({ error: "Operation not allowed" }),
        { status: 403, headers: { "Content-Type": "application/json" } },
      );
    }

// Mutations require an authenticated wp_token (ADR-0030).
// Exemptions — these run *before* a token exists:
//   recordPostView (visitor view counting),
//   toggleReaction (guest reactions use a visitor actor),
//   login / refreshToken (credential flows),
//   sendEmailOtp / verifyEmailOtp (passwordless pre-auth).
function isPublicMutation(query: string): boolean {
  return (
    isRecordPostView(query) ||
    /\btoggleReaction\s*\(/.test(query) ||
    /\b(?:login|refreshToken|sendEmailOtp|verifyEmailOtp)\s*\(/.test(query)
  );
}

    // Mutations require an authenticated wp_token (ADR-0030).
    if (isMutation(query) && !isPublicMutation(query) && !hasAuth(request)) {
      return new Response(
        JSON.stringify({ error: "请先登录后再操作" }),
        { status: 401, headers: { "Content-Type": "application/json" } },
      );
    }

    // Reactions: resolve the actor server-side (never from the request body),
    // inject the trusted actor header for guests, and merge a visitor's
    // history into the account once a logged-in user touches reactions.
    const isToggleReaction = /\btoggleReaction\s*\(/.test(query);
    const isReactionOp = /\b(?:reactionSummaries|toggleReaction)\s*\(/.test(query);
    const wpToken =
      context.locals.wpToken || getRequestWpToken(request, context.cookies);
    const wpUserId =
      typeof context.locals.wpUserId === "number" && context.locals.wpUserId > 0
        ? context.locals.wpUserId
        : 0;
    let visitorToken: string | undefined = context.cookies.get(VISITOR_COOKIE)?.value;
    let visitorActor = visitorToken ? visitorActorFromToken(visitorToken) : null;
    let reactionActorKey: string | null = null;
    let reactionActorHeader: string | null = null;

    if (isReactionOp) {
      if (wpUserId > 0 && visitorActor && wpToken) {
        const merged = await mergeVisitorReactions(visitorActor, wpToken);
        if (merged) {
          context.cookies.delete(VISITOR_COOKIE, { path: "/" });
          visitorToken = undefined;
          visitorActor = null;
        }
      }
      if (wpUserId > 0) {
        reactionActorKey = `u:${wpUserId}`;
      } else if (visitorActor) {
        reactionActorKey = visitorActor;
        reactionActorHeader = visitorActor;
      } else if (isToggleReaction) {
        const token = generateVisitorToken();
        context.cookies.set(VISITOR_COOKIE, token, VISITOR_COOKIE_OPTIONS);
        visitorToken = token;
        visitorActor = visitorActorFromToken(token);
        reactionActorKey = visitorActor;
        reactionActorHeader = visitorActor;
      }
    }

    if (isToggleReaction) {
      const ip = clientAddress || "unknown";
      const actorOk = await consumeOneLimit(
        getReactionActorLimiter(),
        reactionActorKey || ip,
      );
      const ipOk = await consumeOneLimit(getReactionIpLimiter(), ip);
      if (!actorOk || !ipOk) {
        return new Response(
          JSON.stringify({ error: "操作过于频繁，请稍后再试" }),
          {
            status: 429,
            headers: {
              "Content-Type": "application/json",
              "Retry-After": String(REACTION_ACTOR_RATE_LIMIT_OPTS.duration),
            },
          },
        );
      }
    }

    // Per-IP throttle on OTP sends (public endpoint; prevents mail-bombing).
    if (/\bsendEmailOtp\s*\(/.test(query)) {
      const ip = clientAddress || "unknown";
      if (!(await consumeOtpSend(ip))) {
        return new Response(
          JSON.stringify({ error: "发送过于频繁，请稍后再试" }),
          {
            status: 429,
            headers: {
              "Content-Type": "application/json",
              "Retry-After": String(OTP_SEND_RATE_LIMIT_OPTS.duration),
            },
          },
        );
      }
    }

    // Coarse per-IP+post rate limit for view recording (exact dedup happens
    // server-side via transient window). Return 200 with a null viewCount so
    // the client keeps its optimistic value, flagged via extensions for clarity.
    if (isRecordPostView(query)) {
      const ip = clientAddress || "unknown";
      const key = getViewKey(ip, variables);
      try {
        const limiter = await getViewRateLimiter();
        await limiter.consume(key);
      } catch {
        logger.warn(
          { module: "graphql-proxy", ip, postId: variables?.postId },
          "recordPostView rate limited",
        );
        return new Response(
          JSON.stringify({
            data: { recordPostView: { viewCount: null, __typename: "RecordPostViewPayload" } },
            extensions: { rateLimited: true, retryAfterSeconds: VIEW_RATE_LIMIT_OPTS.duration },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
    }

    // Forward Authorization header if present (for authenticated requests)
    const forwardHeaders: Record<string, string> = {
      "Content-Type": "application/json",
    };
    const authHeader = request.headers.get("Authorization");
    if (authHeader) {
      forwardHeaders["Authorization"] = authHeader;
    } else if (wpToken && wpUserId > 0 && isReactionOp) {
      forwardHeaders["Authorization"] = `Bearer ${wpToken}`;
    }
    if (reactionActorHeader) {
      forwardHeaders["X-Maltose-Actor"] = reactionActorHeader;
    }
    // Forward the browser User-Agent so WordPress can record it as the
    // comment agent (agentPublic field). create.ts reads the real browser UA
    // server-side and passes it here; without this the agent is always empty
    // and the comment UI shows "Unknown".
    const uaHeader = request.headers.get("user-agent");
    if (uaHeader) {
      forwardHeaders["User-Agent"] = uaHeader;
    }
    // Forward the client IP so WordPress records the real commenter IP in
    // comment_author_IP (nginx sets X-Forwarded-For; Astro resolves it into
    // clientAddress). The WP theme's pre_comment_user_ip filter then trusts
    // it. Without this every comment would carry the Astro server's IP and
    // commentGeo / geo stats would all point at the server's location.
    if (clientAddress) {
      forwardHeaders["X-Forwarded-For"] = clientAddress;
    }

    // Add signature headers
    Object.assign(forwardHeaders, buildSignatureHeaders());

    const startedAt = performance.now();
    const wpResponse = await fetch(WP_GRAPHQL_URL, {
      method: "POST",
      headers: forwardHeaders,
      body: JSON.stringify({ query, variables }),
    });

    const data = await wpResponse.json();
    if (isToggleReaction && !data?.errors?.length) {
      const toggle = data?.data?.toggleReaction;
      const input =
        variables && typeof variables === "object" && "input" in variables
          ? (variables as { input?: Record<string, unknown> }).input
          : (variables as Record<string, unknown> | undefined);
      const objectType =
        typeof input?.objectType === "string" ? String(input.objectType) : "";
      const objectId = Number(input?.objectId ?? 0);
      if (
        toggle &&
        !toggle.error &&
        Number(toggle.postId) > 0 &&
        objectType &&
        objectId > 0
      ) {
        publishPostEvent(Number(toggle.postId), {
          eventId: `reaction:${objectType}:${objectId}:${Date.now()}:${Math.random()
            .toString(36)
            .slice(2, 8)}`,
          event: "reaction.changed",
          data: {
            objectType,
            objectId,
            total: Number(toggle.summary?.total ?? 0),
            reactions: Array.isArray(toggle.summary?.reactions)
              ? toggle.summary.reactions.map(
                  (row: {
                    key?: unknown;
                    count?: unknown;
                    customEmoji?: unknown;
                  }) => ({
                    key: row.key,
                    count: row.count,
                    customEmoji:
                      row.customEmoji && typeof row.customEmoji === "object"
                        ? row.customEmoji
                        : null,
                  }),
                )
              : [],
          },
        });
      }
    }
    const durationMs = performance.now() - startedAt;
    const op = graphqlOperationName(query);
    const responseBody = JSON.stringify(data);
    const slowMs = Number(process.env.PERF_SLOW_MS) || 500;
    const logPayload = {
      event: "graphql.proxy",
      module: "graphql-proxy",
      op,
      ms: Math.round(durationMs),
      status: wpResponse.status,
      bytes: responseBody.length,
    };
    if (durationMs >= slowMs) {
      logger.warn(logPayload, "slow GraphQL proxy request");
    } else {
      logger.debug(logPayload, "GraphQL proxy request");
    }
    if (isRecordPostView(query)) {
      logger.debug(
        { module: "graphql-proxy", status: wpResponse.status },
        "WP responded to recordPostView",
      );
    }
    const resHeaders: Record<string, string> = {
      "Content-Type": "application/json",
      "Server-Timing": `proxy;dur=${durationMs.toFixed(1)};desc="${op}"`,
    };

    // Echo signature headers only in development for debugging
    if (import.meta.env.DEV) {
      const sigHeaders = buildSignatureHeaders();
      resHeaders["X-Debug-Timestamp"] = sigHeaders["X-Graphql-Timestamp"];
      resHeaders["X-Debug-Signature"] = sigHeaders["X-Graphql-Signature"];
    }

    return new Response(responseBody, {
      status: wpResponse.status,
      headers: resHeaders,
    });
  } catch (error) {
    logger.error({ err: error, module: "graphql-proxy" }, "GraphQL proxy error");
    return new Response(
      JSON.stringify({ error: "Proxy error" }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    );
  }
};

// Origins allowed to make cross-origin browser requests to this proxy.
// The frontend normally calls it same-origin (via APP_URL); this only
// matters for subdomain/port variants of the site. Requests from other
// origins get no CORS headers and are rejected by the browser.
const ALLOWED_ORIGINS = [
  "http://localhost:4321",
  ...(process.env.APP_URL ? [process.env.APP_URL] : []),
  ...(import.meta.env.SITE ? [import.meta.env.SITE] : []),
].filter(Boolean);

export const OPTIONS: APIRoute = async ({ request }) => {
  const origin = request.headers.get("origin");
  const isAllowed = origin && ALLOWED_ORIGINS.includes(origin);
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Graphql-Timestamp, X-Graphql-Signature",
  };
  if (isAllowed) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Credentials"] = "true";
  }
  return new Response(null, { status: 204, headers });
};
