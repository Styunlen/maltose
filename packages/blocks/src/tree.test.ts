import { describe, expect, it } from "vitest";
import {
  buildBlockTree,
  collectClientIds,
  mergeBlockClasses,
  normalizeEditorBlocks,
  splitBlockPages,
} from "./tree";

describe("@maltose/blocks tree helpers", () => {
  it("normalizes renderedHtml into content and builds nested trees", () => {
    const blocks = normalizeEditorBlocks([
      { clientId: "a", type: "CoreParagraph", renderedHtml: "<p>hi</p>" },
      { clientId: "b", parentClientId: "a", type: "CoreParagraph", attributes: { content: "child" } },
    ]);
    expect(blocks[0].attributes.content).toBe("<p>hi</p>");
    const roots = buildBlockTree(blocks);
    expect(roots).toHaveLength(1);
    expect(roots[0].innerBlocks?.[0].clientId).toBe("b");
    expect(collectClientIds(roots)).toEqual(["a", "b"]);
  });

  it("drops orphans whose parent was filtered out (no duplicate markup)", () => {
    // Kadence accordion renders its panes in `renderedHtml`; `kadence/pane`
    // itself is not registered server-side, so the pane's children arrive with
    // a parentClientId that has no matching block.
    const blocks = normalizeEditorBlocks([
      {
        clientId: "accordion",
        type: "KadenceAccordion",
        renderedHtml: "<div><p>pane child</p></div>",
      },
      {
        clientId: "heading",
        parentClientId: "missing-pane",
        type: "KadenceAdvancedheading",
        renderedHtml: "<p>pane child</p>",
      },
      { clientId: "paragraph", type: "CoreParagraph", renderedHtml: "<p>hi</p>" },
    ]);
    const roots = buildBlockTree(blocks);
    expect(roots.map((block) => block.clientId)).toEqual([
      "accordion",
      "paragraph",
    ]);
  });

  it("splits pages at CoreNextpage", () => {
    const blocks = normalizeEditorBlocks([
      { clientId: "1", type: "CoreParagraph" },
      { clientId: "2", type: "CoreNextpage" },
      { clientId: "3", type: "CoreParagraph" },
    ]);
    expect(splitBlockPages(blocks).map((page) => page.length)).toEqual([2, 1]);
  });

  it("merges class sources without duplicates", () => {
    const [block] = normalizeEditorBlocks([
      {
        clientId: "a",
        type: "CoreParagraph",
        attributes: { cssClassName: "a b" },
        cssClassNames: ["b", "c"],
      },
    ]);
    expect(mergeBlockClasses(block)).toBe("a b c wp-block");
  });
});
