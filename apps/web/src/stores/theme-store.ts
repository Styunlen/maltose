import { atom } from "nanostores";

/**
 * Shared theme store (ADR-0045 mobile webapp shell).
 *
 * The mobile AppBar and the desktop header each mount a ThemeToggle, so theme
 * must live in one module-level atom instead of per-component useState — two
 * independent state holders would drift (icon and click state out of sync).
 *
 * The value is "light" | "dark" once initialized, or null before the first
 * client mount (SSR has no window/localStorage, so it can never resolve here).
 */

export type Theme = "light" | "dark";
export type ThemeState = Theme | null;

const THEME_KEY = "theme";

export const themeStore = atom<ThemeState>(null);

/** System preference, used only when nothing is persisted. */
function systemTheme(): Theme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

/** Resolve the source-of-truth theme without touching the DOM. */
export function resolveInitialTheme(): Theme {
  if (typeof window === "undefined") return "light";
  const stored = window.localStorage.getItem(THEME_KEY);
  if (stored === "light" || stored === "dark") return stored;
  return systemTheme();
}

function applyTheme(theme: Theme): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", theme === "dark");
}

function persistTheme(theme: Theme): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage may be unavailable (private mode / quota); theme still applies.
  }
}

/**
 * Initialize on first client mount: resolve from localStorage then
 * prefers-color-scheme, sync the <html> class, persist, and publish the atom.
 * Idempotent so both ThemeToggle instances mount safely.
 */
export function initTheme(): void {
  if (themeStore.get() !== null) return;
  const theme = resolveInitialTheme();
  applyTheme(theme);
  persistTheme(theme);
  themeStore.set(theme);
}

export function setTheme(theme: Theme): void {
  applyTheme(theme);
  persistTheme(theme);
  themeStore.set(theme);
}

export function toggleTheme(): void {
  const current = themeStore.get() ?? resolveInitialTheme();
  setTheme(current === "dark" ? "light" : "dark");
}

// Cross-tab sync: a "theme" change in another tab updates this tab live.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key !== THEME_KEY) return;
    const next = event.newValue;
    if (next === "light" || next === "dark") {
      applyTheme(next);
      themeStore.set(next);
    }
  });
}
