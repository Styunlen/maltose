import { describe, expect, it } from "vitest";
import { collectCommentReactionIds } from "./comment-reaction-ids";

describe("collectCommentReactionIds", () => {
  it("collects top-level, nested children and deduplicates ids", () => {
    expect(
      collectCommentReactionIds([
        { databaseId: 1, children: [{ databaseId: 2 }, { databaseId: "3" }] },
        { databaseId: 1 },
        { databaseId: 4, children: [] },
        { databaseId: 0 },
        { databaseId: null },
      ]),
    ).toEqual([1, 2, 3, 4]);
  });

  it("returns an empty array for non-array payloads", () => {
    expect(collectCommentReactionIds(null)).toEqual([]);
    expect(collectCommentReactionIds({ databaseId: 5 })).toEqual([]);
  });
});
