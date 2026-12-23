import {
  fetchReactionSummaries,
  toggleReactionRequest,
} from "@/api/web/reactions";
import type {
  ReactionCount,
  ReactionObjectType,
  ReactionSummary,
} from "@/api/shared/reactions";
import { t } from "@/lib/i18n/discussion";

export interface ReactionEntry {
  summary: ReactionSummary | null;
  loading: boolean;
  error?: string;
}

const EMPTY_ENTRY: ReactionEntry = { summary: null, loading: false };

const entries = new Map<string, ReactionEntry>();
const listeners = new Map<string, Set<() => void>>();
const versions = new Map<string, number>();
const loadedAt = new Map<string, number>();

function keyOf(type: ReactionObjectType, id: number): string {
  return `${type}:${id}`;
}

function notify(key: string): void {
  const set = listeners.get(key);
  if (!set) return;
  for (const listener of [...set]) listener();
}

function setEntry(key: string, entry: ReactionEntry): void {
  entries.set(key, entry);
  notify(key);
}

export function getReactionEntry(
  type: ReactionObjectType,
  id: number,
): ReactionEntry {
  return entries.get(keyOf(type, id)) ?? EMPTY_ENTRY;
}

/**
 * Seed a public SSR summary before the viewer-specific fetch resolves.
 * It is NOT marked fresh: ensureReactionSummary() still fetches once with the
 * visitor's cookies to fill `reacted` / latest counts while the SSR pills stay
 * visible. An existing live entry is never overwritten.
 */
export function hydrateReactionSummary(
  type: ReactionObjectType,
  id: number,
  summary: ReactionSummary,
): void {
  if (id <= 0 || !summary) return;
  const key = keyOf(type, id);
  if (entries.get(key)?.summary) return;
  entries.set(key, { summary, loading: false });
  loadedAt.delete(key);
  notify(key);
}

export function subscribeReaction(
  type: ReactionObjectType,
  id: number,
  listener: () => void,
): () => void {
  const key = keyOf(type, id);
  const set = listeners.get(key) ?? new Set<() => void>();
  set.add(listener);
  listeners.set(key, set);
  return () => {
    set.delete(listener);
    if (set.size === 0) listeners.delete(key);
  };
}

const pending = new Map<ReactionObjectType, Set<number>>();
let flushTimer: number | null = null;

function scheduleFlush(): void {
  if (typeof window === "undefined" || flushTimer !== null) return;
  flushTimer = window.setTimeout(() => {
    flushTimer = null;
    void flushPending();
  }, 30);
}

async function flushPending(): Promise<void> {
  const batch = new Map(pending);
  pending.clear();
  for (const [type, ids] of batch) {
    if (ids.size === 0) continue;
    const idList = [...ids];
    const startVersions = new Map<string, number>();
    for (const id of idList) {
      startVersions.set(keyOf(type, id), versions.get(keyOf(type, id)) ?? 0);
    }
    try {
      const summaries = await fetchReactionSummaries(type, idList);
      const byId = new Map(summaries.map((summary) => [summary.objectId, summary]));
      for (const id of idList) {
        const key = keyOf(type, id);
        if ((versions.get(key) ?? 0) !== startVersions.get(key)) continue;
        const summary = byId.get(id) ?? {
          objectId: id,
          total: 0,
          reactions: [],
          reacted: [],
        };
        loadedAt.set(key, Date.now());
        setEntry(key, { summary, loading: false });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : t("reactionLoadFailed");
      for (const id of idList) {
        const key = keyOf(type, id);
        if ((versions.get(key) ?? 0) !== startVersions.get(key)) continue;
        const current = entries.get(key);
        setEntry(key, {
          summary: current?.summary ?? null,
          loading: false,
          error: message,
        });
      }
    }
  }
}

/** Request a summary on first mount (or after a short staleness window). */
export function ensureReactionSummary(
  type: ReactionObjectType,
  id: number,
): void {
  if (typeof window === "undefined" || id <= 0) return;
  const key = keyOf(type, id);
  const current = entries.get(key);
  const fresh =
    current?.summary !== null &&
    current !== undefined &&
    Date.now() - (loadedAt.get(key) ?? 0) < 10_000;
  if (current?.loading || fresh) return;
  if (!current) {
    setEntry(key, { summary: null, loading: true });
  }
  const ids = pending.get(type) ?? new Set<number>();
  ids.add(id);
  pending.set(type, ids);
  scheduleFlush();
}

function nextVersion(key: string): number {
  const next = (versions.get(key) ?? 0) + 1;
  versions.set(key, next);
  return next;
}

function optimisticSummary(
  current: ReactionSummary | null,
  objectId: number,
  reactionKey: string,
): { next: ReactionSummary; removed: boolean; previousReacted: boolean } {
  const base: ReactionSummary = current ?? {
    objectId,
    total: 0,
    reactions: [],
    reacted: [],
  };
  const previousReacted = base.reacted.includes(reactionKey);
  const nextReacted = !previousReacted;
  const reactions: ReactionCount[] = [];
  let found = false;
  for (const reaction of base.reactions) {
    if (reaction.key !== reactionKey) {
      reactions.push(reaction);
      continue;
    }
    found = true;
    const count = reaction.count + (nextReacted ? 1 : -1);
    if (count > 0) {
      reactions.push({ ...reaction, count, reacted: nextReacted });
    }
  }
  if (!found && nextReacted) {
    reactions.push({ key: reactionKey, count: 1, reacted: true });
  }
  const reacted = nextReacted
    ? [...new Set([...base.reacted, reactionKey])]
    : base.reacted.filter((key) => key !== reactionKey);
  return {
    next: {
      objectId,
      total: Math.max(0, base.total + (nextReacted ? 1 : -1)),
      reactions,
      reacted,
    },
    removed: !nextReacted,
    previousReacted,
  };
}

export async function toggleReaction(
  type: ReactionObjectType,
  id: number,
  reactionKey: string,
): Promise<void> {
  if (typeof window === "undefined") return;
  const key = keyOf(type, id);
  const previous = entries.get(key) ?? EMPTY_ENTRY;
  const previousVersion = versions.get(key) ?? 0;
  const myVersion = nextVersion(key);
  const optimistic = optimisticSummary(
    previous.summary,
    id,
    reactionKey,
  ).next;
  setEntry(key, { summary: optimistic, loading: false });
  try {
    const result = await toggleReactionRequest(type, id, reactionKey);
    if ((versions.get(key) ?? 0) === myVersion) {
      setEntry(key, { summary: result.summary, loading: false });
      loadedAt.set(key, Date.now());
    }
  } catch (err) {
    if ((versions.get(key) ?? 0) === myVersion) {
      versions.set(key, previousVersion);
      setEntry(key, previous);
    }
    throw err;
  }
}

/** Apply a `reaction.changed` SSE event (counts only; keep local reacted). */
export function applyReactionEvent(data: {
  objectType?: string;
  objectId?: number;
  total?: number;
  reactions?: Array<{
    key?: string;
    count?: number;
    customEmoji?: import("@/api/shared/reactions").CustomEmojiMeta | null;
  }>;
}): void {
  const type = data?.objectType;
  const id = Number(data?.objectId);
  if (
    (type !== "post" && type !== "comment" && type !== "moment") ||
    !Number.isFinite(id) ||
    id <= 0
  ) {
    return;
  }
  const key = keyOf(type, id);
  const current = entries.get(key);
  if (!current?.summary) return;
  const localReacted = new Set(current.summary.reacted);
  const reactions: ReactionCount[] = [];
  for (const row of data.reactions ?? []) {
    if (typeof row?.key !== "string") continue;
    const count = Number(row.count) || 0;
    if (count <= 0) continue;
    reactions.push({
      key: row.key,
      count,
      reacted: localReacted.has(row.key),
      customEmoji:
        row.customEmoji && typeof row.customEmoji === "object"
          ? row.customEmoji
          : current.summary.reactions.find((item) => item.key === row.key)
              ?.customEmoji ?? null,
    });
  }
  const present = new Set(reactions.map((row) => row.key));
  const reacted = current.summary.reacted.filter((row) => present.has(row));
  setEntry(key, {
    summary: {
      objectId: id,
      total: Math.max(0, Number(data.total) || 0),
      reactions,
      reacted,
    },
    loading: false,
  });
}
