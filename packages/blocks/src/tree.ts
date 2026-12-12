import type { SupportedBlock } from "./types";

/** Normalize raw `editorBlocks` nodes into the renderer model. */
export function normalizeEditorBlocks(rawBlocks: any[] = []): SupportedBlock[] {
  return (rawBlocks || []).map((block) => {
    let attributes: Record<string, any> = {};
    if (block.attributes) {
      attributes = block.attributes;
    }
    if (!attributes.content && block.renderedHtml) {
      attributes.content = block.renderedHtml;
    }
    return {
      name: block.name,
      renderedHtml: block.renderedHtml,
      clientId: block.clientId,
      parentClientId: block.parentClientId,
      attributes,
      cssClassNames: block.cssClassNames,
      type: block.type,
      innerBlocks: [],
    };
  });
}

/** Build the nested block tree from `parentClientId` links. */
export function buildBlockTree(blocks: SupportedBlock[]): SupportedBlock[] {
  const roots: SupportedBlock[] = [];
  const byId = new Map<string, SupportedBlock>();
  for (const block of blocks) {
    byId.set(block.clientId, block);
    if (!block.innerBlocks) block.innerBlocks = [];
  }
  for (const block of blocks) {
    if (block.parentClientId) {
      const parent = byId.get(block.parentClientId);
      // Parent present → normal nesting.
      if (parent) {
        parent.innerBlocks!.push(block);
        continue;
      }
      // Parent missing: WPGraphQL filtered it out because its block type is not
      // registered server-side (Kadence `kadence/pane` is JS-only). The nearest
      // rendered ancestor's HTML already contains this subtree, so promoting
      // the orphan to a root would duplicate its markup on the page.
      continue;
    }
    roots.push(block);
  }
  return roots;
}

/** Split blocks into pages at CoreNextpage markers (web article pagination). */
export function splitBlockPages(blocks: SupportedBlock[]): SupportedBlock[][] {
  const pages: SupportedBlock[][] = [];
  let current: SupportedBlock[] = [];
  for (const block of blocks) {
    if (block.type === "CoreNextpage" || block.name === "core/nextpage") {
      if (current.length > 0) {
        current.push(block);
        pages.push(current);
        current = [];
      }
    } else {
      current.push(block);
    }
  }
  if (current.length > 0) pages.push(current);
  return pages;
}

/** All clientIds, including nested blocks (orphan detection). */
export function collectClientIds(blocks: SupportedBlock[]): string[] {
  const ids: string[] = [];
  for (const block of blocks || []) {
    if (block?.clientId) ids.push(block.clientId);
    if (block?.innerBlocks?.length) ids.push(...collectClientIds(block.innerBlocks));
  }
  return ids;
}

/**
 * Merge Gutenberg class sources for a block wrapper:
 * attributes.cssClassName (generated) + cssClassNames (user classes) + wp-block.
 */
export function mergeBlockClasses(block: SupportedBlock): string {
  const allClasses = [
    ...((block.attributes?.cssClassName as string) || "").split(/\s+/),
    ...(block.cssClassNames || []),
    "wp-block",
  ].filter(Boolean);
  return [...new Set(allClasses)].join(" ");
}
