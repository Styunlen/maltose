import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchReactionSummaries } from "./reactions";

describe("browser reaction GraphQL requests", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("chunks summary requests at the server limit of 100 ids", async () => {
    const calls: number[][] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body));
        const ids = body.variables.ids as number[];
        calls.push(ids);
        return new Response(
          JSON.stringify({
            data: {
              reactionSummaries: ids.map((objectId) => ({
                objectId,
                total: 0,
                reactions: [],
                reacted: [],
              })),
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }),
    );
    const ids = Array.from({ length: 205 }, (_, i) => i + 1);
    const rows = await fetchReactionSummaries("comment", ids);
    expect(calls.map((chunk) => chunk.length)).toEqual([100, 100, 5]);
    expect(rows).toHaveLength(205);
    expect(rows[0].objectId).toBe(1);
    expect(rows[204].objectId).toBe(205);
  });
});
