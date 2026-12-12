import { describe, expect, it } from "vitest";
import { parseContentWithCode, parseShortcodes } from "./parser";

describe("parseShortcodes", () => {
  it("extracts a collapse shortcode with attrs and content", () => {
    const raw =
      '<p>[collapse title="webpack.config.js"]</p><pre><code class="fenced-code-block language-js">const a = 1;</code></pre><p>[/collapse]</p>';
    const parsed = parseShortcodes(raw);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].tag).toBe("collapse");
    expect(parsed[0].attrs.title).toBe("webpack.config.js");
    expect(parsed[0].content).toContain("const a = 1;");
  });

  it("finds multiple shortcodes and ignores unclosed ones", () => {
    const raw = "[collapse title=\"a\"]A[/collapse] [collapse title=\"b\"]B[/collapse]";
    const parsed = parseShortcodes(raw);
    expect(parsed.map((item) => item.attrs.title)).toEqual(["a", "b"]);
    expect(parseShortcodes("[collapse title=\"x\"]no close")).toEqual([]);
  });

  it("returns nothing for plain html", () => {
    expect(parseShortcodes("<p>hello</p>")).toEqual([]);
  });
});

describe("parseContentWithCode", () => {
  it("splits html and fenced code segments with language", () => {
    const content =
      '<p>intro</p><pre><code class="language-ts">const x = 1;</code></pre><p>outro</p>';
    const segments = parseContentWithCode(content);
    expect(segments.map((segment) => segment.type)).toEqual(["html", "code", "html"]);
    expect(segments[1]).toMatchObject({ lang: "ts", value: "const x = 1;" });
  });

  it("falls back to plaintext when the code has no language class", () => {
    const segments = parseContentWithCode("<pre><code>plain</code></pre>");
    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({ type: "code", lang: "plaintext", value: "plain" });
  });
});
