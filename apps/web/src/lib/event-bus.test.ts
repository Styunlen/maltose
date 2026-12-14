import { describe, expect, it } from "vitest";
import { onlineUserCount, publish, publishMany, subscribe } from "./event-bus";

function fakeClient() {
  const chunks: string[] = [];
  const client = {
    enqueue(chunk: Uint8Array) {
      chunks.push(new TextDecoder().decode(chunk));
    },
    close() {},
  };
  return { client, chunks };
}

describe("event bus", () => {
  it("fans a published event out to that user's subscribers only", () => {
    const a = fakeClient();
    const b = fakeClient();
    const offA = subscribe(1, a.client as never);
    const offB = subscribe(2, b.client as never);

    publish(1, "notification", { id: 7 });

    expect(a.chunks.join("")).toContain("event: notification");
    expect(a.chunks.join("")).toContain('"id":7');
    expect(b.chunks).toHaveLength(0);

    offA();
    offB();
  });

  it("stops delivering after unsubscribe and drops empty user buckets", () => {
    const before = onlineUserCount();
    const { client, chunks } = fakeClient();
    const off = subscribe(9, client as never);
    expect(onlineUserCount()).toBe(before + 1);
    off();
    publish(9, "notification", { id: 1 });
    expect(chunks).toHaveLength(0);
    expect(onlineUserCount()).toBe(before);
  });

  it("filters invalid recipients in publishMany", () => {
    const { client, chunks } = fakeClient();
    const off = subscribe(3, client as never);
    publishMany([
      { userId: 3, data: { id: 1 } },
      { userId: 0, data: { id: 2 } },
      { userId: 4, data: { id: 3 } },
    ]);
    expect(chunks.join("")).toContain('"id":1');
    expect(chunks.join("")).not.toContain('"id":2');
    expect(chunks.join("")).not.toContain('"id":3');
    off();
  });
});
