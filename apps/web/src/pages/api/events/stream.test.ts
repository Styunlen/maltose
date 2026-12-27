import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./stream";
import { onlineUserCount } from "@/lib/event-bus";

function makeContext(rawUrl: string) {
  const url = new URL(rawUrl);
  const abort = new AbortController();
  const request = new Request(rawUrl, { signal: abort.signal });
  const context = {
    request,
    url,
    cookies: { get: () => undefined },
    locals: {},
  } as never;
  return { context, abort };
}

describe("public decorations SSE stream", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("accepts anonymous decorations subscribers, sends 10s heartbeats, and cleans up", async () => {
    vi.useFakeTimers();
    const before = onlineUserCount();
    const { context, abort } = makeContext(
      "http://localhost/api/events/stream?channels=decorations",
    );
    const response = await GET(context);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("connection")).toBe("keep-alive");
    expect(response.headers.get("x-accel-buffering")).toBe("no");
    expect(onlineUserCount()).toBe(before + 1);
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    const first = await reader.read();
    expect(decoder.decode(first.value)).toContain(": connected");

    await vi.advanceTimersByTimeAsync(10_000);
    const ping = await reader.read();
    expect(decoder.decode(ping.value)).toBe(": ping\n\n");

    abort.abort();
    await Promise.resolve();
    expect(onlineUserCount()).toBe(before);
    await reader.cancel().catch(() => undefined);
  });

  it("rejects unknown channels and limits repeated channel parts", async () => {
    const { context } = makeContext(
      "http://localhost/api/events/stream?channels=decorations,evil",
    );
    expect((await GET(context)).status).toBe(400);

    const { context: tooMany } = makeContext(
      `http://localhost/api/events/stream?channels=${Array.from({ length: 21 }, (_, i) => `post:${i + 1}`).join(",")}`,
    );
    expect((await GET(tooMany)).status).toBe(400);
  });

  it("allows public post channels without a session", async () => {
    const before = onlineUserCount();
    const { context, abort } = makeContext(
      "http://localhost/api/events/stream?channels=post%3A1591",
    );
    const response = await GET(context);
    expect(response.status).toBe(200);
    expect(onlineUserCount()).toBe(before + 1);
    abort.abort();
    await Promise.resolve();
    expect(onlineUserCount()).toBe(before);
  });

  it("releases subscriptions when the reader cancels the stream", async () => {
    const before = onlineUserCount();
    const { context } = makeContext(
      "http://localhost/api/events/stream?channels=post%3A1591",
    );
    const response = await GET(context);
    expect(response.status).toBe(200);
    expect(onlineUserCount()).toBe(before + 1);
    const reader = response.body!.getReader();
    const chunk = await reader.read();
    expect(new TextDecoder().decode(chunk.value)).toContain(": connected");
    await reader.cancel();
    await Promise.resolve();
    expect(onlineUserCount()).toBe(before);
  });
});
