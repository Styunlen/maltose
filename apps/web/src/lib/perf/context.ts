import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Per-SSR-request performance context.
 *
 * Apollo/LruLink records every query here; middleware turns the entries into
 * Server-Timing + structured logs. New pages and queries are covered without
 * per-page instrumentation.
 */
export interface PerfQuery {
  op: string;
  durationMs: number;
  networkMs?: number;
  cacheStatus?: "hit" | "stale" | "miss";
}

export interface PerfStore {
  route: string;
  startedAt: number;
  queries: PerfQuery[];
}

export const perfStorage = new AsyncLocalStorage<PerfStore>();

export function recordPerfQuery(query: PerfQuery): void {
  perfStorage.getStore()?.queries.push(query);
}

function sanitizeDesc(value: string, max = 48): string {
  const cleaned = value.replace(/["\\\r\n]/g, " ").trim();
  return cleaned.length > max ? `${cleaned.slice(0, max - 1)}…` : cleaned;
}

/**
 * Server-Timing entries:
 *   ssr;dur=7753;desc="/"
 *   gql;dur=4979;desc="7 queries, 0 hits, 7 misses"
 *   q0;dur=4979;desc="MegaQuery" ...
 * `gql` uses the slowest query (not the sum) because parallel queries overlap.
 */
export function buildServerTiming(store: PerfStore, totalMs: number): string {
  const entries = [`ssr;dur=${totalMs.toFixed(1)};desc="${sanitizeDesc(store.route)}"`];
  if (!store.queries.length) return entries.join(", ");

  const hits = store.queries.filter((q) => q.cacheStatus === "hit").length;
  const stale = store.queries.filter((q) => q.cacheStatus === "stale").length;
  const misses = store.queries.filter((q) => q.cacheStatus === "miss").length;
  const slowest = [...store.queries].sort((a, b) => b.durationMs - a.durationMs);
  entries.push(
    `gql;dur=${slowest[0].durationMs.toFixed(1)};desc="${store.queries.length} queries, ${hits} hits, ${stale} stale, ${misses} misses"`,
  );
  slowest.slice(0, 5).forEach((q, index) => {
    entries.push(
      `q${index};dur=${q.durationMs.toFixed(1)};desc="${sanitizeDesc(q.op)}"`,
    );
  });
  return entries.join(", ");
}

export function perfSummary(store: PerfStore, totalMs: number) {
  const hits = store.queries.filter((q) => q.cacheStatus === "hit").length;
  const stale = store.queries.filter((q) => q.cacheStatus === "stale").length;
  const misses = store.queries.filter((q) => q.cacheStatus === "miss").length;
  const slowest = [...store.queries]
    .sort((a, b) => b.durationMs - a.durationMs)
    .slice(0, 8)
    .map((q) => ({
      op: q.op,
      ms: Math.round(q.durationMs),
      status: q.cacheStatus ?? "unknown",
    }));
  return {
    route: store.route,
    ms: Math.round(totalMs),
    queries: store.queries.length,
    hits,
    stale,
    misses,
    slowest,
  };
}
