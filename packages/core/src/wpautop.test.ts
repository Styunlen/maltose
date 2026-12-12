import { describe, expect, it } from "vitest";
import { reverseWpautop } from "./wpautop";

describe("reverseWpautop", () => {
  it("restores markdown from wpautop paragraphs", () => {
    expect(reverseWpautop("<p>**bold**</p><p>next<br>line</p>")).toBe("**bold**\n\nnext\nline");
  });

  it("collapses blank lines before list/table/heading blocks", () => {
    expect(reverseWpautop("<p>intro</p><p>- a</p><p>| a | b |</p>")).toBe("intro\n- a\n| a | b |");
  });

  it("decodes entities and collapses excessive blank lines", () => {
    expect(reverseWpautop("<p>a &amp; b&nbsp;c</p><p></p><p></p><p>d</p>")).toBe("a & b c\n\nd");
  });
});
