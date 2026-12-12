import { describe, expect, it } from "vitest";
import { buildScriptTags } from "./block-assets";

describe("buildScriptTags", () => {
  it("marks module scripts and keeps classic ones synchronous", () => {
    const html = buildScriptTags([
      { handle: "a", src: "https://wp.test/a.js", type: "module" },
      { handle: "b", src: "https://wp.test/b.js" },
    ]);
    expect(html).toContain('<script src="https://wp.test/a.js" type="module"></script>');
    // WordPress prints classic view scripts without `defer`; Kadence's
    // accordion auto-init breaks when deferred, so we match WP exactly.
    expect(html).toContain('<script src="https://wp.test/b.js"></script>');
  });

  it("keeps dependency order and dedupes by handle", () => {
    const html = buildScriptTags([
      { handle: "dep", src: "https://wp.test/dep.js" },
      { handle: "main", src: "https://wp.test/main.js" },
      { handle: "dep", src: "https://wp.test/dep.js" },
    ]);
    expect(html.match(/dep\.js/g)).toHaveLength(1);
    expect(html.indexOf("dep.js")).toBeLessThan(html.indexOf("main.js"));
  });

  it("skips non-http sources and empty input", () => {
    expect(buildScriptTags([])).toBe("");
    expect(buildScriptTags([{ handle: "x", src: "/relative.js" }])).toBe("");
    expect(buildScriptTags([{ handle: "y", src: "" }])).toBe("");
  });

  it("escapes quotes in the src attribute", () => {
    const html = buildScriptTags([
      { handle: "q", src: 'https://wp.test/a.js?x="1"' },
    ]);
    expect(html).not.toContain('"1"');
    expect(html).toContain("&quot;");
  });

  it("interleaves localized data, before, external and after in WP order", () => {
    const html = buildScriptTags(
      [{ handle: "init", src: "https://wp.test/init.js" }],
      [
        { handle: "init", position: "after", code: "after();" },
        { handle: "init", position: "data", code: "var cfg = {};" },
        { handle: "init", position: "before", code: "before();" },
      ],
    );
    expect(html.indexOf("var cfg")).toBeGreaterThanOrEqual(0);
    expect(html.indexOf("var cfg")).toBeLessThan(html.indexOf("before();"));
    expect(html.indexOf("before();")).toBeLessThan(html.indexOf("init.js"));
    expect(html.indexOf("init.js")).toBeLessThan(html.indexOf("after();"));
  });

  it("emits inline-only handles and escapes closing script tags", () => {
    const html = buildScriptTags([], [
      { handle: "inline", position: "data", code: "var html = '</script>';" },
    ]);
    expect(html).toContain("<script>");
    expect(html).toContain("<\\/script");
    expect(html).not.toContain("</script>';");
  });
});
