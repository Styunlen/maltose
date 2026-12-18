import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  initScrollActivity,
  isScrollActivityActive,
  markScrollActivity,
  resetScrollActivityForTests,
  subscribeScrollActivity,
} from "./scroll-activity";

describe("scroll activity", () => {
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;
  const handlers = new Map<string, Set<EventListener>>();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    handlers.clear();
    const dataset: Record<string, string> = {};
    (globalThis as any).document = {
      documentElement: { dataset },
    };
    (globalThis as any).window = {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      addEventListener(type: string, listener: EventListener) {
        const set = handlers.get(type) ?? new Set<EventListener>();
        set.add(listener);
        handlers.set(type, set);
      },
      removeEventListener(type: string, listener: EventListener) {
        handlers.get(type)?.delete(listener);
      },
    };
  });

  afterEach(() => {
    resetScrollActivityForTests();
    (globalThis as any).window = originalWindow;
    (globalThis as any).document = originalDocument;
    vi.useRealTimers();
  });

  it("sets the scrolling attribute and notifies subscribers", () => {
    const events: boolean[] = [];
    const off = subscribeScrollActivity((active) => events.push(active));
    expect(isScrollActivityActive()).toBe(false);
    initScrollActivity();
    expect(handlers.get("scroll")?.size).toBe(1);

    markScrollActivity();
    expect(isScrollActivityActive()).toBe(true);
    expect(document.documentElement.dataset.maltoseScrolling).toBe("true");
    expect(events).toEqual([true]);

    vi.advanceTimersByTime(140);
    expect(isScrollActivityActive()).toBe(false);
    expect(document.documentElement.dataset.maltoseScrolling).toBeUndefined();
    expect(events).toEqual([true, false]);
    off();
  });

  it("keeps the active state while marks continue", () => {
    const listener = vi.fn();
    const off = subscribeScrollActivity(listener);
    markScrollActivity();
    vi.advanceTimersByTime(90);
    markScrollActivity();
    vi.advanceTimersByTime(100);
    expect(isScrollActivityActive()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(140);
    expect(isScrollActivityActive()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);
    off();
  });
});
