import { createClient } from "redis";
import type { Database, RootDatabase } from "lmdb";
import { logger } from "@/lib/logger";
import { getSharedLmdbRoot } from "@/lib/cache/lmdb-root";

/** Message relayed across worker processes by a shared bus backend. */
export interface RemoteEvent {
  channel: string;
  event: string;
  data: unknown;
  origin: string;
}

export interface SharedEventBusBackend {
  /** Publish to peer processes; local delivery is handled by event-bus.ts. */
  publish(channel: string, event: string, data: unknown, origin: string): void;
  /**
   * Start/stop listening for peer events. Called only while this process has
   * at least one local SSE subscriber; `null` must release polling/timers.
   */
  setListener(listener: ((message: RemoteEvent) => void) | null): void;
  close?(): void;
}

// ── LMDB backend ───────────────────────────────────────────────────────────

interface StoredEvent {
  origin: string;
  channel: string;
  event: string;
  data: unknown;
  ts: number;
}

// lmdb-js exposes getSync at runtime but its bundled .d.ts omits it (same
// known gap as cache/lmdb-store.ts); declare it on our local database type.
type SseDatabase = Database<StoredEvent | number, string> & {
  getSync(id: string): StoredEvent | number | undefined;
};

const SSE_SUB_DB = "sse-bus";
const SEQ_KEY = "__seq";
const EVENT_PREFIX = "e:";
const EVENT_END = "e:\uffff";
const EVENT_TTL_MS = 60_000;
const PRUNE_INTERVAL_MS = 5_000;
const DEFAULT_POLL_MS = 80;

function eventKey(seq: number): string {
  return EVENT_PREFIX + String(seq).padStart(16, "0");
}

/**
 * Cross-process SSE bus over the same LMDB environment as the GraphQL cache.
 *
 * `sse-bus` is a dedicated named sub-database. Events are appended with a
 * shared monotonic sequence (LMDB write transaction) and each worker with
 * local subscribers tails new keys via a cheap mmap poll. Old events are
 * pruned after EVENT_TTL_MS.
 */
export class LmdbEventBusBackend implements SharedEventBusBackend {
  private readonly db: SseDatabase;
  private readonly pollIntervalMs: number;
  private listener: ((message: RemoteEvent) => void) | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastSeq = 0;
  private lastPruneAt = 0;
  private warnAt = 0;

  constructor(
    options: {
      path?: string;
      mapSize?: number;
      pollIntervalMs?: number;
    } = {},
  ) {
    const root: RootDatabase = getSharedLmdbRoot({
      path: options.path,
      mapSize: options.mapSize,
    });
    this.db = root.openDB<StoredEvent | number, string>({
      name: SSE_SUB_DB,
    }) as SseDatabase;
    this.pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_MS;
  }

  publish(channel: string, event: string, data: unknown, origin: string): void {
    try {
      const now = Date.now();
      const stored: StoredEvent = { origin, channel, event, data, ts: now };
      this.db.transactionSync(() => {
        const current = Number(this.db.getSync(SEQ_KEY) ?? 0);
        const next = Number.isFinite(current) && current > 0 ? current + 1 : 1;
        this.db.putSync(SEQ_KEY, next);
        this.db.putSync(eventKey(next), stored);
      });
      if (now - this.lastPruneAt >= PRUNE_INTERVAL_MS) {
        this.lastPruneAt = now;
        this.prune(now);
      }
    } catch (err) {
      this.warn("publish failed", err);
    }
  }

  setListener(listener: ((message: RemoteEvent) => void) | null): void {
    this.listener = listener;
    if (listener) {
      this.lastSeq = this.currentSeq();
      if (!this.timer) {
        this.timer = setInterval(() => this.poll(), this.pollIntervalMs);
        (this.timer as { unref?: () => void }).unref?.();
      }
    } else if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private currentSeq(): number {
    try {
      const raw = this.db.getSync(SEQ_KEY);
      const value = typeof raw === "number" ? raw : Number(raw ?? 0);
      return Number.isFinite(value) && value > 0 ? value : 0;
    } catch {
      return 0;
    }
  }

  private poll(): void {
    const listener = this.listener;
    if (!listener) return;
    try {
      const latest = this.currentSeq();
      if (latest <= this.lastSeq) return;
      const rows = [...this.db.getRange({ start: eventKey(this.lastSeq + 1) })];
      let maxSeq = this.lastSeq;
      for (const { key, value } of rows) {
        if (typeof key !== "string" || !key.startsWith(EVENT_PREFIX)) continue;
        const seq = Number(key.slice(EVENT_PREFIX.length));
        if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
        if (!value || typeof value !== "object") continue;
        const stored = value as StoredEvent;
        if (!stored.channel || !stored.event) continue;
        try {
          listener({
            channel: stored.channel,
            event: stored.event,
            data: stored.data,
            origin: stored.origin,
          });
        } catch {
          // One bad event must not stop the tail loop.
        }
      }
      // If the gap was pruned before we polled, skip straight to latest.
      this.lastSeq = Math.max(maxSeq, latest);
    } catch (err) {
      this.warn("poll failed", err);
    }
  }

  private prune(now: number): void {
    try {
      const cutoff = now - EVENT_TTL_MS;
      for (const { key, value } of this.db.getRange({
        start: EVENT_PREFIX,
        end: EVENT_END,
      })) {
        if (!value || typeof value !== "object") continue;
        if ((value as StoredEvent).ts < cutoff && typeof key === "string") {
          this.db.removeSync(key);
        }
      }
    } catch {
      // Best-effort cleanup; never affect delivery.
    }
  }

  close(): void {
    this.setListener(null);
  }

  private warn(message: string, err: unknown): void {
    const now = Date.now();
    if (now - this.warnAt < 60_000) return;
    this.warnAt = now;
    logger.warn(
      {
        module: "event-bus",
        driver: "lmdb",
        err: err instanceof Error ? err.message : String(err),
      },
      message,
    );
  }
}

// ── Redis Pub/Sub backend ──────────────────────────────────────────────────

const REDIS_PREFIX = "maltose:sse:";
const REDIS_PATTERN = `${REDIS_PREFIX}*`;
const REDIS_CONNECT_TIMEOUT_MS = 2_000;
const REDIS_RETRY_MS = 5_000;

type RedisClient = ReturnType<typeof createClient>;

export class RedisEventBusBackend implements SharedEventBusBackend {
  private readonly url: string;
  private readonly password?: string;
  private publisher: RedisClient | null = null;
  private publisherPromise: Promise<RedisClient | null> | null = null;
  private lastPublisherAttempt = 0;
  private subscriber: RedisClient | null = null;
  private subscribing = false;
  private listener: ((message: RemoteEvent) => void) | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private warnAt = 0;

  constructor(options: { url: string; password?: string }) {
    this.url = options.url;
    this.password = options.password;
  }

  publish(channel: string, event: string, data: unknown, origin: string): void {
    void this.publishAsync(channel, event, data, origin);
  }

  setListener(listener: ((message: RemoteEvent) => void) | null): void {
    this.listener = listener;
    if (listener) {
      void this.ensureSubscriber();
    } else if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  close(): void {
    this.setListener(null);
    const publisher = this.publisher;
    const subscriber = this.subscriber;
    this.publisher = null;
    this.subscriber = null;
    void publisher?.quit().catch(() => undefined);
    void subscriber?.quit().catch(() => undefined);
  }

  private createClientFor(role: string): RedisClient {
    const client = createClient({
      url: this.url,
      password: this.password || undefined,
    });
    client.on("error", (err) => this.warn(`${role} error`, err));
    return client;
  }

  private async connectWithTimeout(client: RedisClient): Promise<void> {
    await Promise.race([
      client.connect().then(() => undefined),
      new Promise<void>((_, reject) => {
        const timer = setTimeout(
          () => reject(new Error("redis connect timeout")),
          REDIS_CONNECT_TIMEOUT_MS,
        );
        (timer as { unref?: () => void }).unref?.();
      }),
    ]);
  }

  private async publishAsync(
    channel: string,
    event: string,
    data: unknown,
    origin: string,
  ): Promise<void> {
    const client = await this.getPublisher();
    if (!client) return;
    try {
      await client.publish(
        `${REDIS_PREFIX}${channel}`,
        JSON.stringify({ origin, event, data }),
      );
    } catch (err) {
      this.warn("publish failed", err);
    }
  }

  private async getPublisher(): Promise<RedisClient | null> {
    if (this.publisher?.isOpen) return this.publisher;
    if (this.publisherPromise) return this.publisherPromise;
    if (
      this.lastPublisherAttempt > 0 &&
      Date.now() - this.lastPublisherAttempt < REDIS_RETRY_MS
    ) {
      return null;
    }
    this.lastPublisherAttempt = Date.now();
    this.publisherPromise = (async () => {
      const client = this.createClientFor("publisher");
      try {
        await this.connectWithTimeout(client);
        this.publisher = client;
        return client;
      } catch (err) {
        this.warn("publisher connect failed", err);
        try {
          await client.destroy();
        } catch {
          // ignore
        }
        return null;
      } finally {
        this.publisherPromise = null;
      }
    })();
    return this.publisherPromise;
  }

  private handleMessage = (message: string, redisChannel: string): void => {
    const listener = this.listener;
    if (!listener) return;
    if (!redisChannel.startsWith(REDIS_PREFIX)) return;
    try {
      const parsed = JSON.parse(message) as {
        origin?: unknown;
        event?: unknown;
        data?: unknown;
      };
      if (typeof parsed?.event !== "string") return;
      listener({
        channel: redisChannel.slice(REDIS_PREFIX.length),
        event: parsed.event,
        data: parsed.data,
        origin: typeof parsed.origin === "string" ? parsed.origin : "",
      });
    } catch {
      // Ignore malformed peer payloads.
    }
  };

  private async ensureSubscriber(): Promise<void> {
    if (!this.listener) return;
    if (this.subscriber?.isOpen) return;
    if (this.subscribing) return;
    this.subscribing = true;
    const client = this.createClientFor("subscriber");
    try {
      await this.connectWithTimeout(client);
      await client.pSubscribe(REDIS_PATTERN, this.handleMessage);
      this.subscriber = client;
    } catch (err) {
      this.warn("subscriber connect failed", err);
      try {
        await client.destroy();
      } catch {
        // ignore
      }
      this.scheduleSubscriberRetry();
    } finally {
      this.subscribing = false;
    }
  }

  private scheduleSubscriberRetry(): void {
    if (this.retryTimer || !this.listener) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.ensureSubscriber();
    }, REDIS_RETRY_MS);
    (this.retryTimer as { unref?: () => void }).unref?.();
  }

  private warn(message: string, err: unknown): void {
    const now = Date.now();
    if (now - this.warnAt < 60_000) return;
    this.warnAt = now;
    logger.warn(
      {
        module: "event-bus",
        driver: "redis",
        err: err instanceof Error ? err.message : String(err),
      },
      message,
    );
  }
}

// ── Factory ────────────────────────────────────────────────────────────────

export interface SharedBackendOptions {
  /** defaults to GRAPHQL_CACHE_DRIVER (memory | lmdb | redis) */
  driver?: string;
  path?: string;
  mapSize?: number;
  redisUrl?: string;
  redisPassword?: string;
  pollIntervalMs?: number;
}

/**
 * Pick the SSE bus backend from the same setting that selects the GraphQL
 * cache backend: memory → in-process only, lmdb → shared LMDB event log,
 * redis → Redis Pub/Sub. Returns null (in-process fallback) for memory or
 * when the shared backend cannot be initialized.
 */
export function createSharedBackendFromEnv(
  options: SharedBackendOptions = {},
): SharedEventBusBackend | null {
  const driver =
    options.driver ?? process.env.GRAPHQL_CACHE_DRIVER ?? "memory";
  if (driver !== "lmdb" && driver !== "redis") return null;
  try {
    if (driver === "lmdb") {
      return new LmdbEventBusBackend({
        path: options.path ?? process.env.GRAPHQL_CACHE_PATH ?? ".cache/graphql",
        mapSize:
          options.mapSize ??
          (Number(process.env.GRAPHQL_CACHE_MAP_SIZE) || 64 * 1024 * 1024),
        pollIntervalMs: options.pollIntervalMs,
      });
    }
    const url = options.redisUrl ?? process.env.REDIS_URL ?? "";
    if (!url) {
      logger.warn(
        { module: "event-bus", driver: "redis" },
        "GRAPHQL_CACHE_DRIVER=redis but REDIS_URL is not set — SSE bus falls back to in-memory",
      );
      return null;
    }
    return new RedisEventBusBackend({
      url,
      password: options.redisPassword ?? process.env.REDIS_PASSWORD,
    });
  } catch (err) {
    logger.warn(
      {
        module: "event-bus",
        driver,
        err: err instanceof Error ? err.message : String(err),
      },
      "shared SSE bus unavailable — falling back to in-memory",
    );
    return null;
  }
}
