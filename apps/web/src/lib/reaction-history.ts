import { isReactionKey } from "@/api/shared/reactions";

export const RECENT_REACTIONS_KEY = "maltose:reaction-recent";
export const RECENT_REACTIONS_EVENT = "maltose:reaction-recent-change";
export const MAX_RECENT_REACTIONS = 16;

export function normalizeReactionKeys(
  value: unknown,
  max: number,
): string[] {
  const list = Array.isArray(value) ? value : [];
  const out: string[] = [];
  for (const item of list) {
    if (!isReactionKey(item) || out.includes(item)) continue;
    out.push(item);
    if (out.length >= max) break;
  }
  return out;
}

export function readRecentReactions(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_REACTIONS_KEY);
    if (!raw) return [];
    return normalizeReactionKeys(JSON.parse(raw), MAX_RECENT_REACTIONS);
  } catch {
    return [];
  }
}

export function writeRecentReactions(keys: string[]): string[] {
  const normalized = normalizeReactionKeys(keys, MAX_RECENT_REACTIONS);
  if (typeof window === "undefined") return normalized;
  try {
    window.localStorage.setItem(RECENT_REACTIONS_KEY, JSON.stringify(normalized));
  } catch {
    // Storage can be unavailable (private mode/quota); keep in-memory result.
  }
  window.dispatchEvent(
    new CustomEvent(RECENT_REACTIONS_EVENT, { detail: normalized }),
  );
  return normalized;
}

/** Record a successfully used reaction (newest first, deduped, cap 16). */
export function recordRecentReaction(key: string): string[] {
  if (!isReactionKey(key)) return readRecentReactions();
  const current = readRecentReactions();
  return writeRecentReactions([key, ...current.filter((item) => item !== key)]);
}
