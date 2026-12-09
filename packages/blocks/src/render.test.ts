import { describe, expect, it } from "vitest";
import { collectFallbackBlockNames, resolveRenderMode } from "./render";
import { WEB_RENDERED_TYPES } from "./coverage";
import type { SupportedBlock } from "./types";

function block(type: string, name: string, inner: SupportedBlock[] = []): SupportedBlock {
  return {
    type,
    name,
    clientId: `${type}-${name}`,
    attributes: {},
    innerBlocks: inner,
  } as SupportedBlock;
}

describe("resolveRenderMode", () => {
  it("prefers a local renderer", () => {
    expect(resolveRenderMode(true, "<p>x</p>")).toBe("renderer");
    expect(resolveRenderMode(true, "")).toBe("renderer");
  });

  it("falls back to saved HTML", () => {
    expect(resolveRenderMode(false, "<p>x</p>")).toBe("html");
  });

  it("reports empty when a dynamic block lost its renderer", () => {
    expect(resolveRenderMode(false, "   ")).toBe("empty");
    expect(resolveRenderMode(false, null)).toBe("empty");
  });
});

describe("collectFallbackBlockNames", () => {
  it("collects nested blocks without a component", () => {
    const tree = [
      block("acme/hero", "acme/hero"),
      block("CoreColumns", "core/columns", [
        block("acme/card", "acme/card"),
      ]),
    ];
    expect(collectFallbackBlockNames(tree).sort()).toEqual([
      "acme/card",
      "acme/hero",
    ]);
  });

  it("ignores types that have a renderer", () => {
    expect(collectFallbackBlockNames([block("CoreParagraph", "core/paragraph")])).toEqual([]);
  });

  it("keeps the coverage list free of duplicates", () => {
    expect(new Set(WEB_RENDERED_TYPES).size).toBe(WEB_RENDERED_TYPES.length);
  });
});
