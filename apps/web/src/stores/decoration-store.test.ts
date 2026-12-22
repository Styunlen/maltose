// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import type { DecorationSnapshot } from "@maltose/core/decorations";
import {
  DECORATION_PREFERENCE_KEY,
  applyDecorationSnapshot,
  decorationStore,
  readVisitorDecorationPreference,
  resetDecorationStore,
  setDecorationReducedMotion,
  setVisitorDecorationChoice,
} from "./decoration-store";

function makeSnapshot(
  segmentKey = "ice-snow:s1",
  settings: Record<string, boolean | string> = {
    snowfall: true,
    snowcaps: true,
    palette: true,
    intensity: "light",
  },
): DecorationSnapshot {
  return {
    schemaVersion: 1,
    fingerprint: "fp",
    serverNow: 1000,
    timezone: { kind: "iana", name: "Asia/Shanghai" },
    current: {
      packId: "ice-snow",
      name: "冰雪",
      settings,
      segmentKey,
      startedAt: 1,
      endsAt: null,
      reason: "manual",
    },
    upcoming: [],
  };
}

const memoryStorage = (() => {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => map.clear(),
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() {
      return map.size;
    },
  };
})();

Object.defineProperty(window, "localStorage", {
  value: memoryStorage,
  configurable: true,
});

describe("decoration store", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute("data-maltose-decoration-pack");
    resetDecorationStore();
  });

  it("applies the effective pack and mirrors palette/snow attributes for CSS", () => {
    applyDecorationSnapshot(makeSnapshot());
    const state = decorationStore.get();
    expect(state.effective).toMatchObject({
      packId: "ice-snow",
      palette: true,
      snowcaps: true,
      snowfall: true,
      intensity: "light",
    });
    expect(document.documentElement.dataset.maltoseDecorationPack).toBe("ice-snow");
    expect(document.documentElement.dataset.maltoseDecorationPalette).toBe("on");
    expect(document.documentElement.dataset.maltoseDecorationSnowfall).toBe("on");
  });

  it("persists visitor choices only for the current display segment", () => {
    applyDecorationSnapshot(makeSnapshot("ice-snow:s1"));
    setVisitorDecorationChoice("static");
    expect(readVisitorDecorationPreference()).toEqual({
      segmentKey: "ice-snow:s1",
      choice: "static",
    });
    expect(decorationStore.get().effective.snowfall).toBe(false);
    expect(document.documentElement.dataset.maltoseDecorationSnowfall).toBe("off");
    expect(document.documentElement.dataset.maltoseDecorationPalette).toBe("on");

    // Same segment after reload keeps the choice.
    resetDecorationStore();
    applyDecorationSnapshot(makeSnapshot("ice-snow:s1"));
    expect(decorationStore.get().choice).toBe("static");
    expect(decorationStore.get().effective.snowfall).toBe(false);

    // A new display segment defaults back to following the site without
    // erasing the stored previous preference prematurely.
    applyDecorationSnapshot(makeSnapshot("ice-snow:s2"));
    expect(decorationStore.get().choice).toBe("follow");
    expect(decorationStore.get().effective.snowfall).toBe(true);
    expect(window.localStorage.getItem(DECORATION_PREFERENCE_KEY)).toContain("ice-snow:s1");
  });

  it("supports full opt-out and reduced-motion static fallback", () => {
    applyDecorationSnapshot(makeSnapshot("ice-snow:s1"));
    setVisitorDecorationChoice("off");
    expect(decorationStore.get().effective).toMatchObject({
      packId: null,
      palette: false,
      snowcaps: false,
      snowfall: false,
    });
    expect(document.documentElement.dataset.maltoseDecorationPack).toBeUndefined();

    resetDecorationStore();
    window.localStorage.clear();
    setDecorationReducedMotion(true);
    applyDecorationSnapshot(makeSnapshot("ice-snow:s3"));
    expect(decorationStore.get().effective).toMatchObject({
      palette: true,
      snowcaps: true,
      snowfall: false,
    });
    expect(document.documentElement.dataset.maltoseDecorationSnowfall).toBe("off");
  });

  it("does not save or honor visitor preferences in preview mode", () => {
    applyDecorationSnapshot(makeSnapshot("ice-snow:s1"), { preview: true });
    setVisitorDecorationChoice("off");
    expect(readVisitorDecorationPreference()).toBeNull();
    expect(decorationStore.get().choice).toBe("follow");
    expect(decorationStore.get().preview).toBe(true);
  });
});
