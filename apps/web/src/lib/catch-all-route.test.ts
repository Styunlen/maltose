import { describe, expect, it } from "vitest";
import { catchAllKindFor, isCatchAllSingular } from "./catch-all-route";

describe("catch-all route policy", () => {
  it("maps supported WordPress content nodes to templates", () => {
    expect(catchAllKindFor({ __typename: "Post" })).toBe("single");
    expect(catchAllKindFor({ __typename: "Page" })).toBe("single");
    expect(catchAllKindFor({ __typename: "Category" })).toBe("archive");
    expect(catchAllKindFor({ __typename: "Tag" })).toBe("archive");
    expect(catchAllKindFor({ __typename: "MediaItem" })).toBe("media");
  });

  it("rejects unknown or missing nodes", () => {
    expect(catchAllKindFor({ __typename: "Comment" })).toBeNull();
    expect(catchAllKindFor({ __typename: "UnknownType" })).toBeNull();
    expect(catchAllKindFor({})).toBeNull();
    expect(catchAllKindFor(null)).toBeNull();
    expect(catchAllKindFor(undefined)).toBeNull();
  });

  it("identifies singular nodes for postId document slots", () => {
    expect(isCatchAllSingular({ __typename: "Post" })).toBe(true);
    expect(isCatchAllSingular({ __typename: "Page" })).toBe(true);
    expect(isCatchAllSingular({ __typename: "MediaItem" })).toBe(true);
    expect(isCatchAllSingular({ __typename: "Category" })).toBe(false);
    expect(isCatchAllSingular({ __typename: "Tag" })).toBe(false);
    expect(isCatchAllSingular(null)).toBe(false);
  });
});
