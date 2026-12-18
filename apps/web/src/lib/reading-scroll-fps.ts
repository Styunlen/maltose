/**
 * Shared smooth-scroll frame-rate preference helpers.
 *
 * Kept in a pure module (no store/document side effects) so both the React
 * reading-settings store and the Astro smooth-scroll script can import it even
 * when they end up in separate bundles.
 */

export type ReadingScrollFps = "auto" | 30 | 60;

export const READING_SETTINGS_KEY = "maltose:reading-settings";
export const DEFAULT_SCROLL_FPS: ReadingScrollFps = "auto";
export const SCROLL_FPS_EVENT = "maltose:scroll-fps-change";

export function normalizeReadingScrollFps(raw: unknown): ReadingScrollFps {
  if (raw === "auto") return "auto";
  const numeric = Number(raw);
  if (numeric === 30 || numeric === 60) return numeric as 30 | 60;
  return DEFAULT_SCROLL_FPS;
}

export function readReadingScrollFps(): ReadingScrollFps {
  if (typeof window === "undefined") return DEFAULT_SCROLL_FPS;
  try {
    const raw = window.localStorage.getItem(READING_SETTINGS_KEY);
    if (!raw) return DEFAULT_SCROLL_FPS;
    const parsed = JSON.parse(raw) as { scrollFps?: unknown } | null;
    return normalizeReadingScrollFps(parsed?.scrollFps);
  } catch {
    return DEFAULT_SCROLL_FPS;
  }
}
