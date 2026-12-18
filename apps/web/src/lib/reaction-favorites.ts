import { isReactionKey } from "@/api/shared/reactions";

/**
 * Local-only reaction favorites storage.
 *
 * Network transport (GET/POST/merge against `/api/reactions/favorites`) lives
 * in `@/api/web/favorites`; this module keeps the pure localStorage state
 * helpers so it stays side-effect free and safe to import from SSR/tests.
 */

export interface FavoritesState {
  loggedIn: boolean;
  favorites: string[];
}

export const FAVORITES_STORAGE_KEY = "maltose:reaction-favorites";
export const FAVORITES_EVENT = "maltose:reaction-favorites-change";
export const MAX_FAVORITES = 100;

export function normalizeFavoriteKeys(value: unknown): string[] {
  const list = Array.isArray(value) ? value : [];
  const out: string[] = [];
  for (const item of list) {
    if (!isReactionKey(item) || out.includes(item)) continue;
    out.push(item);
    if (out.length >= MAX_FAVORITES) break;
  }
  return out;
}

export function readLocalFavorites(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    return normalizeFavoriteKeys(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function writeLocalFavorites(keys: string[]): string[] {
  const normalized = normalizeFavoriteKeys(keys);
  if (typeof window === "undefined") return normalized;
  try {
    window.localStorage.setItem(
      FAVORITES_STORAGE_KEY,
      JSON.stringify(normalized),
    );
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(
    new CustomEvent(FAVORITES_EVENT, { detail: normalized }),
  );
  return normalized;
}
