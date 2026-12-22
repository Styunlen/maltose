// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DecorationSnapshot } from "@maltose/core/decorations";
import { rememberDecorationPalette } from "@/lib/decoration-first-paint";
import bootScript from "@/lib/decoration-boot.js?raw";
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

describe("public decoration first paint", () => {
  const key = "maltose:palette-v1:dev";
  const root = document.documentElement.dataset;
  // Run the exact classic script embedded by MainLayout, with the parser
  // still in <head>, rather than simulating its decision in the test.
  const boot = new Function("document", "window", "localStorage", "fetch", bootScript);
  const start = (fetch = vi.fn().mockResolvedValue({ ok: false })) => {
    boot(document, window, memoryStorage, fetch);
    return fetch;
  };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(document, "readyState", "get").mockReturnValue("loading");
    memoryStorage.clear();
    resetDecorationStore();
    root.decorationHint = key;
  });
  afterEach(() => {
    window.__maltoseDecorationBoot?.cancel();
    delete window.__maltoseDecorationBoot;
    delete root.decorationHint;
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("uses the earlier server boundary even with clock skew or delayed hydration", async () => {
    const snap = makeSnapshot();
    snap.current!.endsAt = 5_000;
    snap.upcoming = [{ at: 3_000, current: null }];
    rememberDecorationPalette(snap, 500);
    const fetch = start();
    expect(root.maltoseDecorationPalette).toBe("on");
    expect(root.maltoseDecorationSnowfall).toBeUndefined();
    expect(fetch).toHaveBeenCalledWith("/api/decorations/state", expect.objectContaining({ cache: "no-store" }));
    await window.__maltoseDecorationBoot?.request;
    vi.advanceTimersByTime(1_499);
    expect(root.maltoseDecorationPalette).toBe("on");
    vi.advanceTimersByTime(1);
    expect(root.maltoseDecorationPalette).toBeUndefined();
  });

  it("bounds a manual hint to five minutes and removes it when the palette stops", () => {
    rememberDecorationPalette(makeSnapshot(), 0);
    expect(JSON.parse(memoryStorage.getItem(key)!)).toEqual({
      packId: "ice-snow", segmentKey: "ice-snow:s1", until: Date.now() + 300_000,
    });
    rememberDecorationPalette(makeSnapshot("ice-snow:s1", { palette: false }), 0);
    expect(memoryStorage.getItem(key)).toBeNull();
    rememberDecorationPalette(makeSnapshot(), 0);
    rememberDecorationPalette({ ...makeSnapshot(), current: null }, 0);
    expect(memoryStorage.getItem(key)).toBeNull();
  });

  it.each([
    ["off", "ice-snow:s1", undefined],
    ["static", "ice-snow:s1", "on"],
    ["off", "ice-snow:previous", "on"],
  ])("honors %s only for %s, before and after a fast response", async (choice, segmentKey, expected) => {
    rememberDecorationPalette(makeSnapshot(), 0);
    memoryStorage.setItem(DECORATION_PREFERENCE_KEY, JSON.stringify({ choice, segmentKey }));
    start(vi.fn().mockResolvedValue({ ok: true, json: () => makeSnapshot() }));
    expect(root.maltoseDecorationPalette).toBe(expected);
    await window.__maltoseDecorationBoot?.request;
    expect(root.maltoseDecorationPalette).toBe(expected);
  });

  it("skips preview documents and isolates the environment", () => {
    rememberDecorationPalette(makeSnapshot(), 0);
    delete root.decorationHint;
    expect(start()).not.toHaveBeenCalled();
    root.decorationHint = "maltose:palette-v1:production";
    expect(start()).toHaveBeenCalledTimes(1);
    expect(root.maltoseDecorationPalette).toBeUndefined();
  });

  it.each(["expired", "malformed", "blocked"])("ignores %s storage and still starts the request", (kind) => {
    rememberDecorationPalette(makeSnapshot(), 0);
    if (kind === "expired") vi.advanceTimersByTime(300_000);
    if (kind === "malformed") memoryStorage.setItem(key, "{");
    if (kind === "blocked") vi.spyOn(memoryStorage, "getItem").mockImplementation(() => { throw Error("blocked"); });
    expect(start()).toHaveBeenCalledTimes(1);
    expect(root.maltoseDecorationPalette).toBeUndefined();
  });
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

  it("does not erase the pre-paint palette while reduced motion initializes", () => {
    const root = document.documentElement.dataset;
    root.maltoseDecorationPack = "ice-snow";
    root.maltoseDecorationPalette = "on";
    setDecorationReducedMotion(true);
    expect(root.maltoseDecorationPalette).toBe("on");
    expect(decorationStore.get().hydrated).toBe(false);
    applyDecorationSnapshot({ ...makeSnapshot(), current: null });
    expect(root.maltoseDecorationPalette).toBeUndefined();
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
