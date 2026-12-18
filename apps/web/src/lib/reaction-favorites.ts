import { isReactionKey } from "@/lib/reactions";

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

export interface FavoritesState {
  loggedIn: boolean;
  favorites: string[];
}

/**
 * Load favorites: logged-in users read account favorites and merge any local
 * guest favorites into the account once; guests use localStorage.
 */
export async function fetchReactionFavorites(): Promise<FavoritesState> {
  if (typeof window === "undefined") {
    return { loggedIn: false, favorites: [] };
  }
  const local = readLocalFavorites();
  try {
    const res = await fetch("/api/reactions/favorites", {
      cache: "no-store",
    });
    if (res.status === 401) {
      return { loggedIn: false, favorites: local };
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    let favorites = normalizeFavoriteKeys(data?.favorites);
    if (local.length > 0) {
      const mergeRes = await fetch("/api/reactions/favorites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ merge: local }),
      });
      if (mergeRes.ok) {
        const merged = await mergeRes.json();
        favorites = normalizeFavoriteKeys(merged?.favorites);
        try {
          window.localStorage.removeItem(FAVORITES_STORAGE_KEY);
        } catch {
          // ignore
        }
        window.dispatchEvent(
          new CustomEvent(FAVORITES_EVENT, { detail: favorites }),
        );
      }
    }
    return { loggedIn: true, favorites };
  } catch {
    return { loggedIn: false, favorites: local };
  }
}

export async function toggleReactionFavorite(
  key: string,
  favorite: boolean,
  loggedIn: boolean,
): Promise<string[]> {
  if (!isReactionKey(key)) {
    throw new Error("无效的表情");
  }
  if (!loggedIn) {
    const current = readLocalFavorites();
    const next = favorite
      ? normalizeFavoriteKeys([...current, key])
      : current.filter((item) => item !== key);
    return writeLocalFavorites(next);
  }
  const res = await fetch("/api/reactions/favorites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key, favorite }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(data?.favorites)) {
    throw new Error(data?.error || "收藏保存失败");
  }
  return normalizeFavoriteKeys(data.favorites);
}
