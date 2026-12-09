import { describe, expect, it } from "vitest";
import { countContentWords } from "./text";

describe("countContentWords", () => {
  it("counts CJK characters individually", () => {
    expect(countContentWords("<p>你好世界</p>")).toBe(4);
  });

  it("counts latin tokens by whitespace", () => {
    expect(countContentWords("<p>hello brave new world</p>")).toBe(4);
  });

  it("mixes CJK and latin and strips tags/entities", () => {
    expect(countContentWords("<p>用 Bun 构建 &amp; 测试</p>")).toBe(6);
  });

  it("returns 0 for empty input", () => {
    expect(countContentWords("")).toBe(0);
  });
});
