import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEventBus, type EventBus } from "./event-bus";
import {
  LmdbEventBusBackend,
  type RemoteEvent,
  type SharedEventBusBackend,
} from "./event-bus-shared";
import { resetSharedLmdbRootForTests } from "./cache/lmdb-root";

function fakeClient() {
  const chunks: string[] = [];
  let closed = false;
  const client = {
    enqueue(chunk: Uint8Array) {
      if (closed) throw new Error("closed");
      chunks.push(new TextDecoder().decode(chunk));
    },
    close() {},
  };
  return { client, chunks };
}

/**
 * In-process stand-in for two workers attached to one shared bus. Broadcasts
 * to every backend's listener including the publisher (same as Redis Pub/Sub)
 * so origin suppression is exercised.
 */
function createRelayBackends(): SharedEventBusBackend[] {
  const listeners: Array<((message: RemoteEvent) => void) | null> = [];
  const publish = (
    index: number,
    channel: string,
    event: string,
    data: unknown,
    origin: string,
  ) => {
    const message: RemoteEvent = { channel, event, data, origin };
    listeners.forEach((listener) => listener?.(message));
    void index;
  };
  return [0, 1].map((index) => ({
    publish(channel, event, data, origin) {
      publish(index, channel, event, data, origin);
    },
    setListener(listener) {
      listeners[index] = listener;
    },
  }));
}

async function waitFor(predicate: () => boolean, timeoutMs = 800): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) {
      throw new Error("timed out waiting for SSE bus delivery");
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe("createEventBus shared backend", () => {
  it("delivers local and remote events once without origin echo duplicates", () => {
    const [backendA, backendB] = createRelayBackends();
    const busA = createEventBus({ backend: backendA, origin: "worker-a" });
    const busB = createEventBus({ backend: backendB, origin: "worker-b" });
    const local = fakeClient();
    const remote = fakeClient();
    const offA = busA.subscribe("post:9", local.client as never);
    const offB = busB.subscribe("post:9", remote.client as never);

    busA.publish("post:9", "post-event", { eventId: "e1", event: "comment.created" });

    expect(local.chunks).toHaveLength(1);
    expect(local.chunks[0]).toContain("event: post-event");
    expect(remote.chunks).toHaveLength(1);
    expect(remote.chunks[0]).toContain('"eventId":"e1"');

    offA();
    offB();
    busA.close();
    busB.close();
  });

  it("publishes across workers even when the publisher has no local subscribers", () => {
    const [backendA, backendB] = createRelayBackends();
    const busA = createEventBus({ backend: backendA, origin: "worker-a" });
    const busB = createEventBus({ backend: backendB, origin: "worker-b" });
    const remote = fakeClient();
    const off = busB.subscribe("user:7", remote.client as never);

    busA.publishUser(7, "notification", { id: 42 });

    expect(remote.chunks.join("")).toContain('"id":42');
    off();
    busA.close();
    busB.close();
  });

  it("stops remote delivery after unsubscribe and falls back locally on backend errors", () => {
    const [backendA, backendB] = createRelayBackends();
    const busA = createEventBus({ backend: backendA, origin: "worker-a" });
    const busB = createEventBus({ backend: backendB, origin: "worker-b" });
    const remote = fakeClient();
    const off = busB.subscribe("post:3", remote.client as never);
    off();
    busA.publish("post:3", "post-event", { eventId: "after-off" });
    expect(remote.chunks).toHaveLength(0);

    const broken = createEventBus({
      backend: {
        publish() {
          throw new Error("backend down");
        },
        setListener() {
          throw new Error("backend down");
        },
      },
      origin: "broken",
    });
    const local = fakeClient();
    const offBroken = broken.subscribe("post:4", local.client as never);
    broken.publish("post:4", "post-event", { eventId: "local-only" });
    expect(local.chunks.join("")).toContain('"eventId":"local-only"');
    offBroken();
    broken.close();
    busA.close();
    busB.close();
  });
});

describe("LmdbEventBusBackend", () => {
  let dir: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "maltose-sse-bus-"));
  });

  afterAll(() => {
    resetSharedLmdbRootForTests();
    rmSync(dir, { recursive: true, force: true });
  });

  function makeBus(origin: string): EventBus {
    const backend = new LmdbEventBusBackend({
      path: dir,
      mapSize: 16 * 1024 * 1024,
      pollIntervalMs: 10,
    });
    return createEventBus({ backend, origin });
  }

  it("relays events between two workers sharing one LMDB sub-database", async () => {
    const busA = makeBus("lmdb-a");
    const busB = makeBus("lmdb-b");
    const local = fakeClient();
    const remote = fakeClient();
    const offA = busA.subscribe("post:11", local.client as never);
    const offB = busB.subscribe("post:11", remote.client as never);

    busA.publish("post:11", "post-event", {
      eventId: "lmdb-1",
      event: "comment.created",
      postId: 11,
      data: { commentId: 5 },
    });

    await waitFor(() => remote.chunks.length > 0);
    // Local delivery is synchronous and the poller skips our own origin.
    expect(local.chunks).toHaveLength(1);
    expect(remote.chunks.join("")).toContain('"eventId":"lmdb-1"');
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(local.chunks).toHaveLength(1);

    offA();
    offB();
    busA.close();
    busB.close();
  });

  it("does not poll or deliver after the last local subscriber leaves", async () => {
    const busA = makeBus("lmdb-c");
    const busB = makeBus("lmdb-d");
    const remote = fakeClient();
    const off = busB.subscribe("user:9", remote.client as never);
    off();

    busA.publishUser(9, "notification", { id: 1 });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(remote.chunks).toHaveLength(0);

    busA.close();
    busB.close();
  });
});
