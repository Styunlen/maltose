import { describe, expect, it } from "vitest";
import {
  channelForPost,
  channelForUser,
  onlineUserCount,
  publish,
  publishMany,
  publishPostEvent,
  publishUser,
  subscribe,
} from "./event-bus";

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
  it("fans a published event out to that channel only", () => {
    const a = fakeClient();
    const b = fakeClient();
    const offA = subscribe(channelForUser(1), a.client as never);
    const offB = subscribe(channelForUser(2), b.client as never);

    publishUser(1, "notification", { id: 7 });

    expect(a.chunks.join("")).toContain("event: notification");
    expect(a.chunks.join("")).toContain('"id":7');
    expect(b.chunks).toHaveLength(0);

    offA();
    offB();
  });

  it("stops delivering after unsubscribe and drops empty channel buckets", () => {
    const before = onlineUserCount();
    const { client, chunks } = fakeClient();
    const channel = channelForPost(9);
    const off = subscribe(channel, client as never);
    expect(onlineUserCount()).toBe(before + 1);
    off();
    publish(channel, "post-event", { event: "comment.created" });
    expect(chunks).toHaveLength(0);
    expect(onlineUserCount()).toBe(before);
  });

  it("filters invalid recipients in publishMany", () => {
    const { client, chunks } = fakeClient();
    const off = subscribe(channelForUser(3), client as never);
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

  it("publishes post events with event metadata", () => {
    const { client, chunks } = fakeClient();
    const off = subscribe(channelForPost(1469), client as never);
    publishPostEvent(1469, {
      eventId: "comment:1:created:1",
      event: "comment.created",
      data: { commentId: 1 },
    });
    const output = chunks.join("");
    expect(output).toContain("event: post-event");
    expect(output).toContain('"event":"comment.created"');
    expect(output).toContain('"postId":1469');
    off();
  });
});
