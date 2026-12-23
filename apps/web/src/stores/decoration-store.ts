"use client";

import { atom } from "nanostores";
import type {
  DecorationSettings,
  DecorationSnapshot,
} from "@maltose/core/decorations";

export type VisitorDecorationChoice = "follow" | "static" | "off";
export type SnowIntensity = "light" | "medium" | "heavy";

export interface StoredDecorationPreference {
  segmentKey: string;
  choice: VisitorDecorationChoice;
}

export interface DecorationEffective {
  packId: string | null;
  segmentKey: string | null;
  palette: boolean;
  snowcaps: boolean;
  snowfall: boolean;
  intensity: SnowIntensity;
}

export interface DecorationState {
  snapshot: DecorationSnapshot | null;
  effective: DecorationEffective;
  choice: VisitorDecorationChoice;
  reducedMotion: boolean;
  preview: boolean;
  hydrated: boolean;
}

export const DECORATION_PREFERENCE_KEY = "maltose:decoration-preference-v1";

const EMPTY_EFFECTIVE: DecorationEffective = {
  packId: null,
  segmentKey: null,
  palette: false,
  snowcaps: false,
  snowfall: false,
  intensity: "light",
};

export const decorationStore = atom<DecorationState>({
  snapshot: null,
  effective: EMPTY_EFFECTIVE,
  choice: "follow",
  reducedMotion: false,
  preview: false,
  hydrated: false,
});

function isChoice(value: unknown): value is VisitorDecorationChoice {
  return value === "follow" || value === "static" || value === "off";
}

function isIntensity(value: unknown): value is SnowIntensity {
  return value === "light" || value === "medium" || value === "heavy";
}

export function readVisitorDecorationPreference(): StoredDecorationPreference | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DECORATION_PREFERENCE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDecorationPreference>;
    if (
      parsed &&
      typeof parsed.segmentKey === "string" &&
      parsed.segmentKey &&
      isChoice(parsed.choice)
    ) {
      return { segmentKey: parsed.segmentKey, choice: parsed.choice };
    }
    return null;
  } catch {
    return null;
  }
}

function writeVisitorPreference(value: StoredDecorationPreference): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DECORATION_PREFERENCE_KEY, JSON.stringify(value));
  } catch {
    // Storage unavailable (private mode/quota): keep this page's in-memory choice.
  }
}

export function resolveChoiceForSnapshot(
  snapshot: DecorationSnapshot | null,
  stored: StoredDecorationPreference | null,
  preview: boolean,
): VisitorDecorationChoice {
  if (preview || !snapshot?.current || !stored) return "follow";
  if (stored.segmentKey !== snapshot.current.segmentKey) return "follow";
  return stored.choice;
}

export function computeDecorationEffective(
  snapshot: DecorationSnapshot | null,
  choice: VisitorDecorationChoice,
  reducedMotion: boolean,
): DecorationEffective {
  const current = snapshot?.current ?? null;
  if (!current || choice === "off") return EMPTY_EFFECTIVE;
  const settings: DecorationSettings = current.settings ?? {};
  const intensity = isIntensity(settings.intensity) ? settings.intensity : "light";
  const palette = settings.palette === true;
  const snowcaps = settings.snowcaps === true;
  const snowfall =
    choice === "follow" && settings.snowfall === true && !reducedMotion;
  return {
    packId: current.packId,
    segmentKey: current.segmentKey,
    palette,
    snowcaps,
    snowfall,
    intensity,
  };
}

export function syncDecorationDocument(effective: DecorationEffective): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (effective.packId) {
    root.dataset.maltoseDecorationPack = effective.packId;
    root.dataset.maltoseDecorationPalette = effective.palette ? "on" : "off";
    root.dataset.maltoseDecorationSnowcaps = effective.snowcaps ? "on" : "off";
    root.dataset.maltoseDecorationSnowfall = effective.snowfall ? "on" : "off";
    root.dataset.maltoseDecorationIntensity = effective.intensity;
  } else {
    delete root.dataset.maltoseDecorationPack;
    delete root.dataset.maltoseDecorationPalette;
    delete root.dataset.maltoseDecorationSnowcaps;
    delete root.dataset.maltoseDecorationSnowfall;
    delete root.dataset.maltoseDecorationIntensity;
  }
}

function applyState(
  snapshot: DecorationSnapshot | null,
  options: {
    preview?: boolean;
    reducedMotion?: boolean;
    stored?: StoredDecorationPreference | null;
    forceChoice?: VisitorDecorationChoice;
  } = {},
): DecorationState {
  const previous = decorationStore.get();
  const preview = options.preview ?? previous.preview;
  const reducedMotion = options.reducedMotion ?? previous.reducedMotion;
  const stored =
    options.stored !== undefined
      ? options.stored
      : readVisitorDecorationPreference();
  const choice =
    options.forceChoice ??
    resolveChoiceForSnapshot(snapshot, stored, preview);
  const effective = computeDecorationEffective(snapshot, choice, reducedMotion);
  const next: DecorationState = {
    snapshot,
    effective,
    choice,
    reducedMotion,
    preview,
    hydrated: snapshot !== null || preview,
  };
  decorationStore.set(next);
  syncDecorationDocument(effective);
  return next;
}

export function applyDecorationSnapshot(
  snapshot: DecorationSnapshot,
  options: { preview?: boolean } = {},
): DecorationState {
  return applyState(snapshot, { preview: options.preview === true });
}

export function setVisitorDecorationChoice(choice: VisitorDecorationChoice): DecorationState {
  const current = decorationStore.get();
  if (current.preview) return current;
  const segmentKey = current.snapshot?.current?.segmentKey;
  if (!segmentKey) return current;
  const stored: StoredDecorationPreference = { segmentKey, choice };
  writeVisitorPreference(stored);
  return applyState(current.snapshot, { stored });
}

export function setDecorationReducedMotion(reduced: boolean): DecorationState {
  const current = decorationStore.get();
  if (current.reducedMotion === reduced) return current;
  // No snapshot yet: the document head still owns the provisional palette.
  if (!current.hydrated) {
    const next = { ...current, reducedMotion: reduced };
    decorationStore.set(next);
    return next;
  }
  return applyState(current.snapshot, { reducedMotion: reduced });
}

export function clearDecorationPreviewState(): void {
  if (!decorationStore.get().preview) return;
  applyState(null, { preview: false, stored: null });
}

export function resetDecorationStore(): void {
  decorationStore.set({
    snapshot: null,
    effective: EMPTY_EFFECTIVE,
    choice: "follow",
    reducedMotion: false,
    preview: false,
    hydrated: false,
  });
  if (typeof document !== "undefined") syncDecorationDocument(EMPTY_EFFECTIVE);
}
