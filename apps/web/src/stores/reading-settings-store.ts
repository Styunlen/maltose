"use client";

import { atom } from "nanostores";
import { defineMessages } from "@/lib/i18n";
import {
  DEFAULT_SCROLL_FPS,
  normalizeReadingScrollFps,
  READING_SETTINGS_KEY,
  SCROLL_FPS_EVENT,
  type ReadingScrollFps,
} from "../lib/reading-scroll-fps";

export type { ReadingScrollFps } from "../lib/reading-scroll-fps";

/**
 * Reader-wide preferences (global ReadingTools + SettingsDrawer).
 *
 * The floating ReadingTools is mounted once in LayoutShell, but the settings
 * also appear in the site-wide SettingsDrawer. Both surfaces read and write
 * this single atom, so they can never drift. Values are mirrored onto <html>
 * (data-attributes + CSS variables) by `applyReadingSettings`; a small inline
 * script in MainLayout.astro does the same before first paint, and both
 * listeners re-apply after ClientRouter swaps <html> attributes.
 */

export type ReadingFont = "sans" | "serif";
export type ReadingShadow = "light" | "deep";
export type ReadingFilter = "none" | "sunset" | "darken" | "grayscale";

export interface ReadingSettings {
  font: ReadingFont;
  shadow: ReadingShadow;
  filter: ReadingFilter;
  /** Card / surface radius in px (0–30). */
  radius: number;
  /** Theme colour preset (hex). Drives --primary-color. */
  primary: string;
  /** Smooth-scroll update cap; defaults to following the display refresh rate. */
  scrollFps: ReadingScrollFps;
}

export { READING_SETTINGS_KEY };
export const READING_SERIF_FONT_LINK_ID = "maltose-reading-serif-font";
export const READING_SERIF_FONT_HREF =
  "https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@400;600;700&display=swap";

export const DEFAULT_READING_SETTINGS: ReadingSettings = {
  font: "sans",
  shadow: "light",
  filter: "none",
  radius: 12,
  primary: "#00f0a0",
  scrollFps: DEFAULT_SCROLL_FPS,
};

export interface PrimaryPreset {
  name: string;
  value: string;
}

/**
 * Every preset must reach at least 4.5:1 against black or white; the panel
 * derives the foreground per preset (see `primaryForeground`). Keep this list
 * small and audited — arbitrary colours are intentionally not supported.
 */
const presetNames = {
  "#00f0a0": ["薄荷", "Mint"],
  "#a3e635": ["青柠", "Lime"],
  "#f59e0b": ["琥珀", "Amber"],
  "#f87171": ["珊瑚", "Coral"],
  "#38bdf8": ["天蓝", "Sky blue"],
  "#14b8a6": ["青绿", "Teal"],
  "#ec4899": ["玫红", "Rose"],
  "#7c3aed": ["紫罗兰", "Violet"],
} as const;
const presetName = defineMessages(presetNames);
export const PRIMARY_PRESETS: PrimaryPreset[] = (Object.keys(presetNames) as Array<keyof typeof presetNames>)
  .map((value) => ({ value, get name() { return presetName(value); } }));

export const readingSettingsStore = atom<ReadingSettings>(
  DEFAULT_READING_SETTINGS,
);

function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

export function normalizeReadingSettings(raw: unknown): ReadingSettings {
  const source = (raw && typeof raw === "object" ? raw : {}) as Partial<
    Record<keyof ReadingSettings, unknown>
  >;

  const font =
    source.font === "serif" || source.font === "sans"
      ? source.font
      : DEFAULT_READING_SETTINGS.font;
  const shadow =
    source.shadow === "deep" || source.shadow === "light"
      ? source.shadow
      : DEFAULT_READING_SETTINGS.shadow;
  const filter =
    source.filter === "sunset" ||
    source.filter === "darken" ||
    source.filter === "grayscale" ||
    source.filter === "none"
      ? source.filter
      : DEFAULT_READING_SETTINGS.filter;

  const radiusNumber = Number(source.radius);
  const radius = Number.isFinite(radiusNumber)
    ? Math.min(30, Math.max(0, Math.round(radiusNumber)))
    : DEFAULT_READING_SETTINGS.radius;

  const primary = isHexColor(source.primary)
    ? source.primary.toLowerCase()
    : DEFAULT_READING_SETTINGS.primary;

  const scrollFps = normalizeReadingScrollFps(source.scrollFps);

  return { font, shadow, filter, radius, primary, scrollFps };
}

export function readReadingSettings(): ReadingSettings {
  if (typeof window === "undefined") return DEFAULT_READING_SETTINGS;
  try {
    const raw = window.localStorage.getItem(READING_SETTINGS_KEY);
    return normalizeReadingSettings(raw ? JSON.parse(raw) : null);
  } catch {
    return DEFAULT_READING_SETTINGS;
  }
}

/** WCAG relative luminance for a #rrggbb colour. */
export function relativeLuminance(hex: string): number {
  const value = isHexColor(hex) ? hex.slice(1) : "000000";
  const channels = [0, 2, 4].map((offset) => {
    const channel = parseInt(value.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : Math.pow((channel + 0.055) / 1.055, 2.4);
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

/**
 * Pick black or white text for a primary-colour surface by whichever has the
 * higher WCAG contrast. This replaces the old "primary is always neon mint"
 * assumption that hard-coded black text in global.scss.
 */
export function primaryForeground(hex: string): "#000000" | "#ffffff" {
  const luminance = relativeLuminance(hex);
  const blackContrast = (luminance + 0.05) / 0.05;
  const whiteContrast = 1.05 / (luminance + 0.05);
  return blackContrast >= whiteContrast ? "#000000" : "#ffffff";
}

/** Noto Serif SC is only fetched once a reader actually picks serif. */
export function ensureSerifFont(): void {
  if (typeof document === "undefined") return;
  if (document.getElementById(READING_SERIF_FONT_LINK_ID)) return;
  const link = document.createElement("link");
  link.id = READING_SERIF_FONT_LINK_ID;
  link.rel = "stylesheet";
  link.href = READING_SERIF_FONT_HREF;
  document.head.appendChild(link);
}

let persistTimer: number | null = null;

function persistReadingSettings(settings: ReadingSettings): void {
  if (typeof window === "undefined") return;
  if (persistTimer) window.clearTimeout(persistTimer);
  persistTimer = window.setTimeout(() => {
    persistTimer = null;
    try {
      window.localStorage.setItem(
        READING_SETTINGS_KEY,
        JSON.stringify(settings),
      );
    } catch {
      // Storage may be unavailable (private mode / quota); the DOM still updates.
    }
  }, 120);
}

/**
 * Mirror settings onto <html>. Persisting is debounced so dragging the radius
 * slider does not hammer localStorage.
 */
export function applyReadingSettings(
  next: ReadingSettings,
  options: { persist?: boolean } = {},
): void {
  const settings = normalizeReadingSettings(next);
  const previousScrollFps = readingSettingsStore.get().scrollFps;
  readingSettingsStore.set(settings);

  if (typeof document === "undefined") return;
  if (typeof window !== "undefined" && previousScrollFps !== settings.scrollFps) {
    // Notify non-React consumers (the Astro smooth-scroll script) even if they
    // run from a separate bundle/module instance.
    window.dispatchEvent(
      new CustomEvent(SCROLL_FPS_EVENT, {
        detail: { scrollFps: settings.scrollFps },
      }),
    );
  }

  const root = document.documentElement;
  root.dataset.readingFont = settings.font;
  root.dataset.readingShadow = settings.shadow;
  root.dataset.readingFilter = settings.filter;
  root.style.setProperty("--radius", `${settings.radius}px`);
  root.style.setProperty("--primary-color", settings.primary);
  root.style.setProperty(
    "--primary-foreground",
    primaryForeground(settings.primary),
  );
  root.style.setProperty(
    "--sidebar-primary-foreground",
    primaryForeground(settings.primary),
  );

  if (settings.font === "serif") ensureSerifFont();
  if (options.persist !== false) persistReadingSettings(settings);
}

export function updateReadingSettings(
  patch: Partial<ReadingSettings>,
): void {
  applyReadingSettings({ ...readingSettingsStore.get(), ...patch });
}

export function resetReadingSettings(): void {
  applyReadingSettings(DEFAULT_READING_SETTINGS);
}

let initialized = false;

/** Read the stored value once per client session and apply it to <html>. */
export function initReadingSettings(): void {
  if (initialized || typeof document === "undefined") return;
  initialized = true;
  applyReadingSettings(readReadingSettings(), { persist: false });
}

/**
 * Re-apply after ClientRouter navigations: `swapRootAttributes` copies the new
 * SSR <html> (no data-* / inline vars), exactly like the existing theme reapply.
 */
export function reapplyReadingSettings(): void {
  if (typeof document === "undefined") return;
  applyReadingSettings(readReadingSettings(), { persist: false });
}

if (typeof document !== "undefined") {
  document.addEventListener("astro:after-swap", reapplyReadingSettings);
  document.addEventListener("astro:page-load", reapplyReadingSettings);
}
