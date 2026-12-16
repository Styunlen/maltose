import { describe, expect, it } from "vitest";
import {
  isAutoMomentTitle,
  momentDisplayTitle,
  momentFallbackTitle,
} from "./moments";

describe("moment title helpers", () => {
  it("hides auto-generated moment titles", () => {
    expect(isAutoMomentTitle("说说 · 2026-12-16 10:00")).toBe(true);
    expect(momentDisplayTitle("说说 · 2026-12-16 10:00")).toBe("");
  });

  it("keeps custom titles and trims whitespace", () => {
    expect(momentDisplayTitle("  今天天气不错  ")).toBe("今天天气不错");
    expect(momentDisplayTitle("")).toBe("");
    expect(momentDisplayTitle(null)).toBe("");
  });

  it("falls back for notifications", () => {
    expect(momentFallbackTitle("标题")).toBe("标题");
    expect(momentFallbackTitle("说说 · 2026-12-16 10:00")).toBe(
      "说说 · 2026-12-16 10:00",
    );
    expect(momentFallbackTitle("")).toBe("说说");
  });
});
