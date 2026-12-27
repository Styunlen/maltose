import { describe, expect, it } from "vitest";
import {
  canRenderUnsupportedInnerBlocks,
  collectSyntheticBlockAnchors,
  segmentUnsupportedHtml,
} from "./block-segments";

describe("canRenderUnsupportedInnerBlocks", () => {
  it("accepts parent HTML equivalent to concatenated children", () => {
    const block = {
      type: "PluginWrap",
      clientId: "p1",
      renderedHtml: "<!-- wp:x --><p class='b a'>Hello</p>\n<p>World</p>",
      innerBlocks: [
        { type: "CoreParagraph", clientId: "c1", renderedHtml: '<p class="a b">Hello</p>' },
        { type: "CoreParagraph", clientId: "c2", renderedHtml: "<p>World</p>" },
      ],
      attributes: {},
    } as any;
    expect(canRenderUnsupportedInnerBlocks(block)).toBe(true);
  });

  it("rejects wrappers, extra text and missing child markup", () => {
    const base = {
      type: "PluginWrap",
      clientId: "p2",
      renderedHtml: "<p>A</p><p>B</p>",
      attributes: {},
    };
    const children = [
      { type: "CoreParagraph", clientId: "c1", renderedHtml: "<p>A</p>" },
      { type: "CoreParagraph", clientId: "c2", renderedHtml: "<p>B</p>" },
    ];
    expect(
      canRenderUnsupportedInnerBlocks({
        ...base,
        innerBlocks: children,
      } as any),
    ).toBe(true);
    expect(
      canRenderUnsupportedInnerBlocks({
        ...base,
        renderedHtml: '<div class="wrap"><p>A</p><p>B</p></div>',
        innerBlocks: children,
      } as any),
    ).toBe(false);
    expect(
      canRenderUnsupportedInnerBlocks({
        ...base,
        renderedHtml: "<p>A</p><p>B</p><p>extra</p>",
        innerBlocks: children,
      } as any),
    ).toBe(false);
    expect(
      canRenderUnsupportedInnerBlocks({
        ...base,
        innerBlocks: [{ ...children[0], renderedHtml: "" }],
      } as any),
    ).toBe(false);
    expect(
      canRenderUnsupportedInnerBlocks({ ...base, innerBlocks: [] } as any),
    ).toBe(false);
  });
});

describe("segmentUnsupportedHtml", () => {
  const html =
    '<div class="note"><p>第一段</p><p>第二段</p><ul><li>列表一</li><li>列表二</li></ul></div>';

  it("injects synthetic anchors and chips without adding wrappers", () => {
    const result = segmentUnsupportedHtml(html, "m1", {
      commentsByBlock: { "synthetic:m1:0.0": 2 },
    });
    expect(result.segmented).toBe(true);
    expect(result.anchors).toEqual([
      "synthetic:m1:0.0",
      "synthetic:m1:0.1",
      "synthetic:m1:0.2.0",
      "synthetic:m1:0.2.1",
    ]);
    expect(result.html).toContain('data-block-id="synthetic:m1:0.0"');
    expect(result.html).toContain('data-comment-count="2"');
    expect(result.html).toContain('class="note"');
    expect(result.html).toContain("block-comment-host block-comment-host--block");
    expect(result.html).toContain("block-comment-trigger");
    expect(result.html.match(/data-comment-trigger/g)).toHaveLength(4);
    expect(result.html).toContain("第一段");
    expect(result.html).not.toContain("<wrapper");
    // Generation is deterministic.
    expect(segmentUnsupportedHtml(html, "m1").anchors).toEqual(result.anchors);
  });

  it("preserves raw plugin scripts and styles while segmenting", () => {
    const raw =
      '<style>.note{color:red}</style><script>window.__ngg_test=1;</script><div class="note"><p>第一段</p><p>第二段</p></div>';
    const result = segmentUnsupportedHtml(raw, "m-script");
    expect(result.segmented).toBe(true);
    expect(result.anchors).toHaveLength(2);
    expect(result.html).toContain("<style>.note{color:red}</style>");
    expect(result.html).toContain("<script>window.__ngg_test=1;</script>");
    expect(result.html).toContain("第一段");
  });

  it("keeps single-segment or mixed-structure blocks as whole blocks", () => {
    const single = "<p>只有一段</p>";
    expect(segmentUnsupportedHtml(single, "m2").segmented).toBe(false);
    expect(segmentUnsupportedHtml(single, "m2").html).toBe(single);

    const mixed = "<div>intro<p>a</p><p>b</p></div>";
    expect(segmentUnsupportedHtml(mixed, "m3").segmented).toBe(false);

    expect(segmentUnsupportedHtml("", "m4").anchors).toEqual([]);
  });
});

describe("collectSyntheticBlockAnchors", () => {
  it("collects raw segments and recurses safe innerBlocks only", () => {
    const raw = {
      type: "PluginNote",
      clientId: "raw1",
      renderedHtml: "<p>one</p><p>two</p>",
      innerBlocks: [],
      attributes: {},
    };
    const innerUnsupported = {
      type: "PluginNote",
      clientId: "inner1",
      renderedHtml: "<p>a</p><p>b</p>",
      innerBlocks: [],
      attributes: {},
    };
    const safeParent = {
      type: "PluginWrap",
      clientId: "safe",
      renderedHtml: "<p>a</p><p>b</p>",
      innerBlocks: [innerUnsupported],
      attributes: {},
    };
    const unsafeParent = {
      type: "PluginWrap",
      clientId: "unsafe",
      renderedHtml: '<div class="wrap"><p>x</p><p>y</p></div>',
      innerBlocks: [
        { type: "PluginNote", clientId: "hidden", renderedHtml: "<p>h</p>", innerBlocks: [], attributes: {} },
      ],
      attributes: {},
    };
    const anchors = collectSyntheticBlockAnchors(
      [raw, safeParent, unsafeParent] as any,
      { isUnsupported: (type) => type.startsWith("Plugin") },
    );
    expect(anchors).toEqual([
      "synthetic:raw1:0",
      "synthetic:raw1:1",
      "synthetic:inner1:0",
      "synthetic:inner1:1",
      "synthetic:unsafe:0.0",
      "synthetic:unsafe:0.1",
    ]);
  });
});
