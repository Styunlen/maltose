import { createHash } from "node:crypto";
import { feedback } from "./i18n/feedback";
import {
  buildDecorationSnapshot,
  findDecorationPack,
  isValidTimezone,
  normalizeDecorationConfig,
  parseLocalDateTimeString,
  resolveWallToEpoch,
  type DecorationConfig,
  type DecorationEnvironment,
  type DecorationSnapshot,
  type DecorationTimezone,
} from "@maltose/core/decorations";
import { logger } from "@/lib/logger";
import { publish } from "@/lib/event-bus";

export const DECORATIONS_CHANNEL = "decorations";
export const DECORATIONS_EVENT = "decoration";

const SOURCE_TTL_MS = 4_000;
const DEV_POLL_INTERVAL_MS = 10_000;
const WP_TIMEOUT_MS = 5_000;
const PREVIEW_TOKEN_RE = /^[A-Za-z0-9_-]{16,96}$/;

export interface DecorationSource {
  environment: DecorationEnvironment;
  config: DecorationConfig;
  timezone: DecorationTimezone;
  fingerprint: string;
  revision: number;
  updatedAt: number;
  fetchedAt: number;
}

interface CachedSource extends DecorationSource {
  cacheKey: string;
}

const sourceCache = new Map<DecorationEnvironment, CachedSource>();
const inflight = new Map<DecorationEnvironment, Promise<CachedSource | null>>();
const lastFailureLog = new Map<string, number>();

function wpBaseUrl(): string {
  const url = process.env.WORDPRESS_API_URL || "https://styunlen.cn/graphql";
  return url.replace(/\/graphql\/?$/, "");
}

function signature(timestamp: string): string | null {
  const secret = process.env.WP_GRAPHQL_SECRET_KEY;
  if (!secret || secret.includes("change-me")) return null;
  return createHash("sha256").update(secret + timestamp).digest("hex");
}

async function signedWpFetch(path: string): Promise<Response | null> {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const sig = signature(timestamp);
  if (!sig) return null;
  const url = `${wpBaseUrl()}${path}`;
  try {
    return await fetch(url, {
      headers: {
        Accept: "application/json",
        "X-Maltose-Timestamp": timestamp,
        "X-Maltose-Signature": sig,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(WP_TIMEOUT_MS),
    });
  } catch (err) {
    const key = path.split("?")[0];
    const now = Date.now();
    if (now - (lastFailureLog.get(key) ?? 0) > 60_000) {
      lastFailureLog.set(key, now);
      logger.warn({ err, module: "decorations" }, "decoration WordPress request failed");
    }
    return null;
  }
}

function parseSourcePayload(
  env: DecorationEnvironment,
  data: unknown,
): CachedSource | null {
  if (!data || typeof data !== "object") return null;
  const payload = data as Record<string, unknown>;
  if (!payload.config || typeof payload.config !== "object") return null;
  const timezone = payload.timezone as DecorationTimezone | undefined;
  if (!timezone || typeof timezone !== "object" || !isValidTimezone(timezone)) return null;
  const normalized = normalizeDecorationConfig(payload.config, undefined, { strict: false });
  const config: DecorationConfig = normalized.config;
  const fingerprint =
    typeof payload.fingerprint === "string" && payload.fingerprint
      ? payload.fingerprint
      : `rev-${Number(payload.revision) || 0}`;
  return {
    environment: env,
    config,
    timezone,
    fingerprint,
    revision: Number.isFinite(Number(payload.revision)) ? Number(payload.revision) : 0,
    updatedAt: Number.isFinite(Number(payload.updatedAt)) ? Number(payload.updatedAt) : 0,
    fetchedAt: Date.now(),
    cacheKey: `${env}:${fingerprint}`,
  };
}

async function fetchDecorationSource(
  env: DecorationEnvironment,
): Promise<CachedSource | null> {
  const response = await signedWpFetch(
    `/wp-json/maltose/v1/decorations/published/${env}?_=${Date.now()}`,
  );
  if (!response || !response.ok) {
    if (response) {
      logger.debug(
        { module: "decorations", env, status: response.status },
        "decoration published config unavailable",
      );
    }
    return null;
  }
  try {
    return parseSourcePayload(env, await response.json());
  } catch (err) {
    logger.warn({ err, module: "decorations", env }, "invalid decoration config payload");
    return null;
  }
}

let loadCounter = 0;

/**
 * Fetch or reuse the short-lived published config for one trusted
 * environment. `expectedFingerprint` comes from an SSE version hint: when the
 * cache differs we bypass it and fetch the new revision (a cache-buster, not
 * an authorization input). Concurrent requests share one WP request.
 */
export async function getDecorationSource(
  env: DecorationEnvironment,
  options: { expectedFingerprint?: string | null; force?: boolean } = {},
): Promise<CachedSource | null> {
  const cached = sourceCache.get(env);
  const expected = options.expectedFingerprint || null;
  const age = cached ? Date.now() - cached.fetchedAt : Number.POSITIVE_INFINITY;
  if (
    !options.force &&
    cached &&
    age < SOURCE_TTL_MS &&
    (!expected || cached.fingerprint === expected)
  ) {
    return cached;
  }
  if (!options.force && cached && expected && cached.fingerprint === expected) {
    return cached;
  }
  const existing = inflight.get(env);
  if (existing) return existing;
  loadCounter++;
  const promise = fetchDecorationSource(env)
    .then((fresh) => {
      if (fresh) {
        sourceCache.set(env, fresh);
        return fresh;
      }
      // Keep last known config through transient WordPress failures; a cold
      // start with no config fails safe to no decoration.
      return sourceCache.get(env) ?? null;
    })
    .finally(() => {
      inflight.delete(env);
    });
  inflight.set(env, promise);
  return promise;
}

export function invalidateDecorationSource(env?: DecorationEnvironment): void {
  if (env) sourceCache.delete(env);
  else sourceCache.clear();
}

function unavailableSnapshot(now: number): DecorationSnapshot {
  return {
    schemaVersion: 1,
    fingerprint: "unavailable",
    serverNow: now,
    timezone: { kind: "iana", name: "UTC" },
    current: null,
    upcoming: [],
  };
}

export async function getDecorationSnapshot(
  env: DecorationEnvironment,
  options: { expectedFingerprint?: string | null; force?: boolean; nowMs?: number } = {},
): Promise<DecorationSnapshot> {
  const source = await getDecorationSource(env, options);
  const nowMs = options.nowMs ?? Date.now();
  if (!source) return unavailableSnapshot(nowMs);
  return buildDecorationSnapshot(source.config, source.timezone, nowMs, {
    fingerprint: source.fingerprint,
  });
}

export interface DecorationPreviewSnapshotResult {
  status: "ok" | "expired" | "unavailable" | "invalid-query";
  snapshot?: DecorationSnapshot;
  environment?: DecorationEnvironment;
  evaluatedAt?: number;
  simulated?: boolean;
  forcedPackId?: string | null;
  details?: string;
}

function forcedPreviewConfig(
  config: DecorationConfig,
  packId: string | null,
): { config: DecorationConfig; forcedPackId: string | null } | null {
  if (!packId) return { config, forcedPackId: null };
  if (!findDecorationPack(packId)) return null;
  return {
    config: {
      ...config,
      mode: "manual",
      manualPackId: packId,
      manualSince: null,
    },
    forcedPackId: packId,
  };
}

/**
 * Fetch an unsaved admin draft through the signed env-scoped WP endpoint and
 * build a private preview snapshot. Expired or wrong-env tokens never fall
 * back to published options.
 */
export async function getDecorationPreviewSnapshot(
  token: string,
  env: DecorationEnvironment,
  query: { sim?: string | null; pack?: string | null } = {},
): Promise<DecorationPreviewSnapshotResult> {
  if (!PREVIEW_TOKEN_RE.test(token)) return { status: "expired" };
  const response = await signedWpFetch(
    `/wp-json/maltose/v1/decorations/preview?token=${encodeURIComponent(token)}&env=${env}&_=${Date.now()}`,
  );
  if (!response) return { status: "unavailable" };
  if (response.status === 404) return { status: "expired" };
  if (!response.ok) return { status: "unavailable" };
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return { status: "unavailable" };
  }
  if (!data || typeof data !== "object") return { status: "unavailable" };
  const payload = data as Record<string, unknown>;
  if (!payload.config || typeof payload.config !== "object") return { status: "unavailable" };
  const timezone = payload.timezone as DecorationTimezone | undefined;
  if (!timezone || typeof timezone !== "object" || !isValidTimezone(timezone)) {
    return { status: "unavailable" };
  }
  const normalized = normalizeDecorationConfig(payload.config, undefined, { strict: false });
  let forcedPackId: string | null = null;
  let config = normalized.config;
  if (query.pack) {
    const forced = forcedPreviewConfig(config, query.pack);
    if (!forced) {
      return { status: "invalid-query", details: feedback("previewPack") };
    }
    config = forced.config;
    forcedPackId = forced.forcedPackId;
  }
  const serverNow = Number.isFinite(Number(payload.serverNow))
    ? Number(payload.serverNow)
    : Date.now();
  let evaluatedAt = serverNow;
  let simulated = false;
  if (query.sim) {
    const parsed = parseLocalDateTimeString(query.sim);
    if (!parsed) {
      return { status: "invalid-query", details: feedback("previewTime") };
    }
    const epoch = resolveWallToEpoch(timezone, parsed);
    if (epoch === null) {
      return { status: "invalid-query", details: feedback("previewRange") };
    }
    evaluatedAt = epoch;
    simulated = true;
  }
  const snapshot = buildDecorationSnapshot(config, timezone, evaluatedAt, {
    fingerprint: `preview:${token.slice(0, 12)}`,
  });
  return {
    status: "ok",
    snapshot,
    environment: env,
    evaluatedAt,
    simulated,
    forcedPackId,
  };
}

// ── Dev-environment version poller ────────────────────────────────────────
// Shared WordPress cannot reach a different dev host's loopback event ingress.
// While any dev visitor holds the public decorations SSE channel, the dev
// Astro process polls the published revision every 10s and fans out a local
// SSE version event. Production uses the signed WP -> Astro event path.
let pollerUsers = 0;
let pollerTimer: ReturnType<typeof setInterval> | null = null;
let pollerTickInFlight = false;

async function pollDevRevision(): Promise<void> {
  if (pollerTickInFlight) return;
  pollerTickInFlight = true;
  try {
    const previous = sourceCache.get("dev");
    const fresh = await fetchDecorationSource("dev");
    if (!fresh) return;
    const changed = !!previous && previous.fingerprint !== fresh.fingerprint;
    sourceCache.set("dev", fresh);
    if (changed) {
      publish(DECORATIONS_CHANNEL, DECORATIONS_EVENT, {
        env: "dev",
        revision: fresh.revision,
        fingerprint: fresh.fingerprint,
        at: Date.now(),
      });
    }
  } finally {
    pollerTickInFlight = false;
  }
}

export function retainDecorationPoller(): () => void {
  pollerUsers++;
  if (!pollerTimer) {
    pollerTimer = setInterval(() => {
      void pollDevRevision();
    }, DEV_POLL_INTERVAL_MS);
    // Do not keep a local CLI process alive solely for polling.
    pollerTimer.unref?.();
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    pollerUsers = Math.max(0, pollerUsers - 1);
    if (pollerUsers === 0 && pollerTimer) {
      clearInterval(pollerTimer);
      pollerTimer = null;
    }
  };
}

/** Test-only visibility into cache concurrency accounting. */
export function decorationLoadCounterForTests(): number {
  return loadCounter;
}

export function resetDecorationServerForTests(): void {
  sourceCache.clear();
  inflight.clear();
  lastFailureLog.clear();
  loadCounter = 0;
  pollerUsers = 0;
  if (pollerTimer) clearInterval(pollerTimer);
  pollerTimer = null;
  pollerTickInFlight = false;
}
