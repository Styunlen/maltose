import { browserClient, BrowserClientError } from "@/api/web/client";
import { feedback } from "@/lib/i18n/feedback";
import { isReactionKey } from "@/api/shared/reactions";
import {
  FAVORITES_STORAGE_KEY,
  FAVORITES_EVENT,
  normalizeFavoriteKeys,
  readLocalFavorites,
  writeLocalFavorites,
  type FavoritesState,
} from "@/lib/reaction-favorites";

export type { FavoritesState };

const FAVORITES_URL = "/api/reactions/favorites";

/**
 * Load favorites: logged-in users read account favorites and merge any local
 * guest favorites into the account once; guests stay local-only without
 * touching `/api/reactions/favorites`.
 *
 * GET and merge POST are background/probe requests: 401 is expected for a
 * stale session and must stay silent (no toast / no error report); any other
 * failure also falls back to local storage just like the previous
 * implementation.
 */
export async function fetchReactionFavorites(
  loggedIn: boolean,
): Promise<FavoritesState> {
  if (typeof window === "undefined") {
    return { loggedIn: false, favorites: [] };
  }
  const local = readLocalFavorites();
  if (!loggedIn) {
    return { loggedIn: false, favorites: local };
  }
  try {
    const data = await browserClient.request<{ favorites?: unknown }>(
      FAVORITES_URL,
      {
        cache: "no-store",
        toastOnError: false,
        silentStatuses: [401],
      },
    );
    let favorites = normalizeFavoriteKeys(data?.favorites);
    if (local.length > 0) {
      const merged = await browserClient.request<{ favorites?: unknown }>(
        FAVORITES_URL,
        {
          method: "POST",
          body: { merge: local },
          toastOnError: false,
          silentStatuses: [401],
        },
      ).catch(() => null);
      if (merged) {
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
  } catch (err) {
    if (err instanceof BrowserClientError && err.status === 401) {
      return { loggedIn: false, favorites: local };
    }
    return { loggedIn: false, favorites: local };
  }
}

export async function toggleReactionFavorite(
  key: string,
  favorite: boolean,
  loggedIn: boolean,
): Promise<string[]> {
  if (!isReactionKey(key)) {
    throw new Error(feedback("invalidEmoji"));
  }
  if (!loggedIn) {
    const current = readLocalFavorites();
    const next = favorite
      ? normalizeFavoriteKeys([...current, key])
      : current.filter((item) => item !== key);
    return writeLocalFavorites(next);
  }
  const data = await browserClient.request<{
    favorites?: unknown;
    error?: string;
  }>(FAVORITES_URL, {
    method: "POST",
    body: { key, favorite },
    silentStatuses: [401],
  });
  if (!Array.isArray(data?.favorites)) {
    throw new Error(data?.error || feedback("favorites"));
  }
  return normalizeFavoriteKeys(data.favorites);
}
