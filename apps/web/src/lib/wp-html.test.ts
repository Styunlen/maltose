import { describe, expect, it } from "vitest";
import { markInlineScriptsForRerun, markScriptsForRerun } from "./wp-html";

describe("WordPress raw HTML script rerun markers", () => {
  it("marks all script tags for rerun without touching existing markers", () => {
    const input =
      '<script>window.a=1</script><script src="https://wp.test/plugin.js"></script><script data-astro-rerun>window.b=2</script>';
    const output = markScriptsForRerun(input);
    expect(output.match(/<script data-astro-rerun/g)).toHaveLength(3);
    expect(output).toContain('<script data-astro-rerun>window.a=1</script>');
    expect(output).toContain(
      '<script data-astro-rerun src="https://wp.test/plugin.js"></script>',
    );
    expect(output).toContain("window.b=2");
    expect(output.match(/data-astro-rerun/g)).toHaveLength(3);
  });

  it("marks only inline scripts in head output", () => {
    const input =
      '<script src="https://wp.test/jquery.js"></script><script>window.cfg=1</script>';
    const output = markInlineScriptsForRerun(input);
    expect(output).toContain('<script src="https://wp.test/jquery.js"></script>');
    expect(output).toContain("<script data-astro-rerun>window.cfg=1</script>");
  });

  it("leaves html without script tags unchanged", () => {
    expect(markScriptsForRerun("<p>hello</p>")).toBe("<p>hello</p>");
    expect(markScriptsForRerun("")).toBe("");
  });
});
