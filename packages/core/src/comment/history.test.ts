import { describe, expect, it } from "vitest";
import { resolveHistoryEntries } from "./history";

const current = { id: "2", time: 200, initial: false, contentHtml: null };
const original = { id: "1", time: 100, initial: true, contentHtml: "<p>v1</p>" };

describe("resolveHistoryEntries", () => {
  it("shows the live comment body on the newest entry", () => {
    const [latest] = resolveHistoryEntries([original, current], "<p>v2</p>", true);
    expect(latest.isCurrent).toBe(true);
    expect(latest.html).toBe("<p>v2</p>");
    expect(latest.deletable).toBe(false);
  });

  it("falls back to the stored snapshot when the live body is empty", () => {
    const [latest] = resolveHistoryEntries(
      [{ id: "1", time: 1, initial: false, contentHtml: "<p>snap</p>" }],
      "",
      true,
    );
    expect(latest.html).toBe("<p>snap</p>");
  });

  it("orders newest first regardless of input order", () => {
    const resolved = resolveHistoryEntries([current, original], "x", true);
    expect(resolved.map((r) => r.entry.id)).toEqual(["2", "1"]);
    expect(resolved[1].isOriginal).toBe(true);
    expect(resolved[1].html).toBe("<p>v1</p>");
  });

  it("only allows deleting the middle snapshots", () => {
    const middle = { id: "1.5", time: 150, initial: false, contentHtml: "<p>v1.5</p>" };
    const resolved = resolveHistoryEntries([original, middle, current], "now", true);
    expect(resolved.map((r) => r.deletable)).toEqual([false, true, false]);
  });

  it("never marks entries deletable when the viewer cannot manage", () => {
    const middle = { id: "1.5", time: 150, initial: false, contentHtml: null };
    const resolved = resolveHistoryEntries([original, middle, current], "now", false);
    expect(resolved.every((r) => !r.deletable)).toBe(true);
  });

  it("keeps a single entry as both current and original with no delete", () => {
    const [only] = resolveHistoryEntries([current], "live", true);
    expect(only.isCurrent).toBe(true);
    expect(only.isOriginal).toBe(true);
    expect(only.deletable).toBe(false);
  });
});
