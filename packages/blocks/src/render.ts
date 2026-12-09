import type { SupportedBlock } from "./types";
import { WEB_RENDERED_TYPES } from "./coverage";

/**
 * Mirrors `WP_Block::render()` dispatch, reduced to what a headless client can
 * decide locally:
 *
 * - local renderer registered        → "renderer" (equivalent to render_callback)
 * - no renderer, rendered HTML saved → "html"     (equivalent to the static branch)
 * - no renderer, no HTML             → "empty"    (dynamic block lost its plugin)
 *
 * The "html" branch is what makes unknown plugin blocks work by default: WP
 * already rendered them, we just have to keep the markup.
 */
export type BlockRenderMode = "renderer" | "html" | "empty";

export function resolveRenderMode(
  hasRenderer: boolean,
  renderedHtml: string | null | undefined,
): BlockRenderMode {
  if (hasRenderer) return "renderer";
  return (renderedHtml ?? "").trim() ? "html" : "empty";
}

/** Block names (`core/verse`) the web renderer has no component for. */
export function collectFallbackBlockNames(blocks: SupportedBlock[]): string[] {
  const names = new Set<string>();
  const walk = (list: SupportedBlock[]) => {
    for (const block of list) {
      if (block.type && !WEB_RENDERED_TYPES.includes(block.type)) {
        if (block.name) names.add(block.name);
      }
      if (block.innerBlocks?.length) walk(block.innerBlocks);
    }
  };
  walk(blocks);
  return [...names];
}
