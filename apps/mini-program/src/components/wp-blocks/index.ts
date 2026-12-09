import { getBlockDefinition } from "@maltose/blocks";

/**
 * Canonical WP block type -> mini-program renderer component.
 *
 * mp-weixin cannot resolve `<component :is>` (uni-app platform matrix marks it
 * unsupported; dcloudio/uni-app#3469), so `BlockRenderer.vue` keeps explicit
 * static branches. This table is the single source of truth those branches
 * mirror — keep them in sync when adding a block.
 *
 * Aliases (CorePullquote, CoreFreeform, CoreGallery, ...) are resolved through
 * the shared registry in `@maltose/blocks`, so they are not duplicated here.
 */
export const COMPONENT_BY_CANONICAL_TYPE: Record<string, string> = {
  CoreParagraph: "CoreParagraph",
  CoreHeading: "CoreHeading",
  CoreImage: "CoreImage",
  CoreList: "CoreList",
  CoreListItem: "CoreList",
  CoreQuote: "CoreQuote",
  CoreCode: "CoreCode",
  CorePreformatted: "CorePreformatted",
  CoreSeparator: "CoreSeparator",
  CoreSpacer: "CoreSpacer",
  CoreHtml: "CoreHtml",
  CoreTable: "CoreTable",
  CoreVideo: "CoreVideo",
  CoreAudio: "CoreAudio",
  CoreVerse: "CoreVerse",
  CoreMediaText: "CoreMediaText",
  CoreEmbed: "CoreEmbed",
  CoreButton: "CoreButton",
  CoreFile: "CoreFile",
  CoreShortcode: "CoreShortcode",
  CoreGroup: "CoreGroup",
  CoreColumns: "CoreColumns",
  CoreColumn: "CoreColumn",
  CoreButtons: "CoreButtons",
};

/** Renderer keys that host `innerBlocks` and render a layout wrapper. */
export const CONTAINER_KEYS: ReadonlySet<string> = new Set([
  "CoreGroup",
  "CoreColumns",
  "CoreColumn",
  "CoreButtons",
]);

/** Block types that render nothing (web hides them the same way). */
export const HIDDEN_BLOCK_TYPES: ReadonlySet<string> = new Set([
  "CoreMore",
  "CoreNextpage",
]);

/**
 * Resolve a raw GraphQL block type (canonical or alias) to its renderer key.
 * Returns `null` when the block has no dedicated renderer (-> Unsupported).
 */
export function resolveComponentKey(type?: string | null): string | null {
  if (!type) return null;
  const canonical = getBlockDefinition(type)?.type ?? type;
  return COMPONENT_BY_CANONICAL_TYPE[canonical] ?? null;
}

export function isContainerKey(key: string | null): boolean {
  return key !== null && CONTAINER_KEYS.has(key);
}
