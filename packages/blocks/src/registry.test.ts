import { describe, expect, it } from "vitest";
import {
  BLOCK_DEFINITIONS,
  blockFragments,
  getBlockDefinition,
} from "./registry";

describe("@maltose/blocks registry", () => {
  it("registers every block and resolves aliases", () => {
    expect(BLOCK_DEFINITIONS.length).toBe(21);
    expect(getBlockDefinition("CoreParagraph")?.type).toBe("CoreParagraph");
    expect(getBlockDefinition("CorePullquote")?.type).toBe("CoreQuote");
    expect(getBlockDefinition("CoreFreeform")?.type).toBe("CoreHtml");
  });

  it("emits unique GraphQL fragments for editorBlocks", () => {
    const { entries, keys } = blockFragments();
    expect(entries).toContain("fragment ParagraphBlockFragment on CoreParagraph");
    expect(entries).toContain("fragment CoreCodeBlockFragment on CoreCode");
    expect(keys).toContain("...ParagraphBlockFragment");
    expect(keys).toContain("...CoreCodeBlockFragment");
    expect(keys.split("\n").length).toBe(20);
    expect(new Set(keys.split("\n")).size).toBe(20);
  });
});
