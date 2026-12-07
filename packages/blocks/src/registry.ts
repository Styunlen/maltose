import { ALL_BLOCK_DEFINITIONS } from "./definitions";
import type { BlockDefinition } from "./types";

/** All block definitions, one per canonical editor block type. */
export const BLOCK_DEFINITIONS: BlockDefinition[] = ALL_BLOCK_DEFINITIONS;

const definitionsByType = new Map<string, BlockDefinition>();
for (const definition of BLOCK_DEFINITIONS) {
  for (const alias of definition.aliases) {
    definitionsByType.set(alias, definition);
  }
}

/** Resolve a canonical type or alias (CoreQuote / CorePullquote). */
export function getBlockDefinition(type: string): BlockDefinition | undefined {
  return definitionsByType.get(type);
}

/**
 * GraphQL fragment entries and spread keys for `editorBlocks` queries.
 * Deduplicated by fragment key so aliases (CoreQuote/CorePullquote) do not
 * emit the same fragment twice.
 */
export function blockFragments(): { entries: string; keys: string } {
  const seen = new Set<string>();
  const entries: string[] = [];
  const keys: string[] = [];
  for (const definition of BLOCK_DEFINITIONS) {
    const fragment = definition.fragment;
    if (!fragment || seen.has(fragment.key)) continue;
    seen.add(fragment.key);
    entries.push(fragment.entry);
    keys.push(`...${fragment.key}`);
  }
  return { entries: entries.join(""), keys: keys.join("  \n") };
}

export const COMMENTABLE_BLOCK_TYPES = new Set(
  BLOCK_DEFINITIONS.filter((definition) => definition.commentable).flatMap(
    (definition) => definition.aliases,
  ),
);

export const INLINE_TAIL_BLOCK_TYPES = new Set(
  BLOCK_DEFINITIONS.filter((definition) => definition.inlineTail).flatMap(
    (definition) => definition.aliases,
  ),
);
