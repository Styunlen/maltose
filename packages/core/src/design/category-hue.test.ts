import { describe, expect, it } from "vitest";
import { CATEGORY_HUES, categoryHue } from "./category-hue";

describe("categoryHue", () => {
  it("is deterministic for the same name", () => {
    expect(categoryHue("编程")).toBe(categoryHue("编程"));
    expect(categoryHue("披沙拣金")).toBe(categoryHue("披沙拣金"));
  });

  it("always returns one of the five hues", () => {
    for (const name of ["编程", "生活", "GraphQL", "", "天荒遗痕"]) {
      expect(CATEGORY_HUES).toContain(categoryHue(name));
    }
  });

  it("falls back to mint for an empty name", () => {
    expect(categoryHue(null)).toBe("mint");
    expect(categoryHue("")).toBe("mint");
  });

  it("spreads different names across hues", () => {
    const seen = new Set(
      ["编程", "生活", "随笔", "GraphQL", "摄影"].map((name) => categoryHue(name)),
    );
    expect(seen.size).toBeGreaterThan(1);
  });
});
