import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("public SSR reaction summaries", () => {
  beforeEach(async () => {
    const body = JSON.stringify({
      data: {
        reactionSummaries: [
          {
            objectId: 1846,
            total: 1,
            // Even if a viewer state were returned, SSR must never embed it.
            reacted: ["unicode:👍"],
            reactions: [
              {
                key: "unicode:👍",
                count: 1,
                customEmoji: null,
              },
            ],
          },
        ],
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        statusText: "OK",
        url: "http://localhost:4321/api/graphql-proxy",
        headers: new Headers({ "Content-Type": "application/json" }),
        clone: () => ({ text: async () => body }),
        text: async () => body,
        json: async () => JSON.parse(body),
      })),
    );
    const { __internalLruCache } = await import("./client");
    __internalLruCache.deleteByPrefix("PublicReactionSummaries");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("returns public counts with viewer reacted stripped", async () => {
    const { getPublicReactionSummaries } = await import("./reactions");
    const summaries = await getPublicReactionSummaries("post", [1846]);
    expect(summaries[1846]).toMatchObject({
      objectId: 1846,
      total: 1,
      reacted: [],
    });
    expect(summaries[1846].reactions[0]).toMatchObject({
      key: "unicode:👍",
      count: 1,
      reacted: false,
      customEmoji: null,
    });
  });

  it("returns an empty map without querying when ids are empty", async () => {
    const { getPublicReactionSummaries } = await import("./reactions");
    expect(await getPublicReactionSummaries("post", [])).toEqual({});
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});
