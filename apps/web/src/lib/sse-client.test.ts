// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { subscribeSSE, syncSSEAuth } from "./sse-client";

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 2;
  url: string;
  readyState = FakeEventSource.OPEN;
  closed = false;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  listeners = new Map<string, Set<(event: MessageEvent) => void>>();

  constructor(url: string) {
    this.url = url;
    FakeEventSource.instances.push(this);
  }

  addEventListener(type: string, listener: (event: MessageEvent) => void) {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }

  close() {
    this.closed = true;
    this.readyState = FakeEventSource.CLOSED;
  }

  emit(type: string, data: unknown) {
    if (type === "open") {
      this.onopen?.();
      return;
    }
    if (type === "error") {
      this.onerror?.();
      return;
    }
    const event = { type, data: JSON.stringify(data) } as MessageEvent;
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

describe("shared SSE client", () => {
  beforeEach(() => {
    FakeEventSource.instances = [];
    vi.stubGlobal("EventSource", FakeEventSource);
    // Clear shared window state between tests.
    delete (window as unknown as Record<string, unknown>).__maltoseSSEState;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reuses one connection and merges channels into the stream URL", () => {
    const events: string[] = [];
    const offPost = subscribeSSE(["post:1469"], (name) => events.push(name));
    const offUser = subscribeSSE([], () => undefined);
    expect(FakeEventSource.instances).toHaveLength(1);
    expect(FakeEventSource.instances[0].url).toBe(
      "/api/events/stream?channels=post%3A1469",
    );

    FakeEventSource.instances[0].emit("post-event", {
      event: "comment.created",
      postId: 1469,
      data: { commentId: 1 },
    });
    expect(events).toEqual(["post-event"]);
    offPost();
    offUser();
    expect(FakeEventSource.instances[0].closed).toBe(true);
  });

  it("subscribes to the public decorations channel and dispatches version events", () => {
    const received: Array<{ event: string; data: unknown }> = [];
    const off = subscribeSSE(["decorations"], (event, data) => {
      received.push({ event, data });
    });
    const source = FakeEventSource.instances[0];
    expect(source.url).toBe("/api/events/stream?channels=decorations");
    source.emit("decoration", {
      env: "production",
      revision: 2,
      fingerprint: "abc",
    });
    expect(received).toEqual([
      {
        event: "decoration",
        data: { env: "production", revision: 2, fingerprint: "abc" },
      },
    ]);
    off();
    expect(source.closed).toBe(true);
  });

  it("reconnects when the signed-in user changes so the old user channel drops", () => {
    syncSSEAuth(null);
    const off = subscribeSSE(["post:1469"], () => undefined);
    expect(FakeEventSource.instances).toHaveLength(1);
    syncSSEAuth(null);
    expect(FakeEventSource.instances).toHaveLength(1);

    syncSSEAuth("wp-42");
    expect(FakeEventSource.instances[0].closed).toBe(true);
    expect(FakeEventSource.instances).toHaveLength(2);
    expect(FakeEventSource.instances[1].url).toBe(
      "/api/events/stream?channels=post%3A1469",
    );

    syncSSEAuth(null);
    expect(FakeEventSource.instances).toHaveLength(3);
    off();
  });

  it("closes while the page is hidden and reconnects automatically when visible", () => {
    let visibility: DocumentVisibilityState = "visible";
    const events: string[] = [];
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => visibility,
    });
    const off = subscribeSSE(["post:1469"], (name) => events.push(name));
    const first = FakeEventSource.instances[0];
    expect(FakeEventSource.instances).toHaveLength(1);

    try {
      visibility = "hidden";
      document.dispatchEvent(new Event("visibilitychange"));
      expect(first.closed).toBe(true);

      visibility = "visible";
      document.dispatchEvent(new Event("visibilitychange"));
      expect(FakeEventSource.instances).toHaveLength(2);
      const second = FakeEventSource.instances[1];
      expect(second.url).toBe("/api/events/stream?channels=post%3A1469");
      second.emit("open", null);
      expect(events).toContain("open");
    } finally {
      off();
      delete (document as unknown as { visibilityState?: DocumentVisibilityState })
        .visibilityState;
    }
  });
});
