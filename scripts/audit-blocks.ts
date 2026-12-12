#!/usr/bin/env bun
/**
 * Block coverage audit.
 *
 * Answers three questions at once:
 *   1. which block types does the published content actually use?
 *   2. which of them does each front-end render with a dedicated component?
 *   3. which are still registered on WordPress (core/theme/plugin) but have no
 *      renderer — the set that only works through the HTML fallback.
 *
 * Also flags the dangerous case: a block appears in content but is no longer
 * registered on WP (theme/plugin removed), which means dynamic blocks lost
 * their renderer and may render empty.
 *
 * Usage:
 *   bun run audit:blocks
 *   AUDIT_GRAPHQL_URL=http://localhost:4322/api/graphql-proxy \
 *   AUDIT_WP_BASE=https://styunlen.cn bun run audit:blocks
 */

import { WEB_RENDERED_TYPES } from "../packages/blocks/src/coverage";
import { ALL_BLOCK_DEFINITIONS } from "../packages/blocks/src/definitions";
import { COMPONENT_BY_CANONICAL_TYPE } from "../apps/mini-program/src/components/wp-blocks/index";

const GRAPHQL_URL =
  process.env.AUDIT_GRAPHQL_URL || "http://localhost:4321/api/graphql-proxy";
const WP_BASE = (
  process.env.AUDIT_WP_BASE ||
  (process.env.WORDPRESS_API_URL || "").replace(/\/graphql\/?$/, "") ||
  "https://styunlen.cn"
).replace(/\/$/, "");

interface EditorBlock {
  type: string;
  name: string;
  renderedHtml?: string | null;
}

interface RegisteredBlock {
  name: string;
  title?: string;
  category?: string;
  dynamic?: boolean;
  scripts?: string[];
}

async function graphql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const res = await fetch(GRAPHQL_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`GraphQL ${res.status} — ${GRAPHQL_URL}`);
  const json = (await res.json()) as { data?: T; errors?: unknown };
  if (json.errors) throw new Error(`GraphQL errors: ${JSON.stringify(json.errors).slice(0, 300)}`);
  return json.data as T;
}

async function fetchAllBlocks(): Promise<{ posts: number; blocks: EditorBlock[] }> {
  const blocks: EditorBlock[] = [];
  let offset = 0;
  let posts = 0;
  for (;;) {
    const data = await graphql<{
      posts: {
        pageInfo: { offsetPagination: { total: number } };
        nodes: { editorBlocks?: EditorBlock[] | null }[];
      };
    }>(
      `query Audit($first: Int!, $offset: Int!) {
        posts(first: $first, where: { offsetPagination: { size: $first, offset: $offset } }) {
          pageInfo { offsetPagination { total } }
          nodes { editorBlocks { type name renderedHtml } }
        }
      }`,
      { first: 100, offset },
    );
    const total = data.posts.pageInfo.offsetPagination.total;
    for (const node of data.posts.nodes) {
      posts += 1;
      blocks.push(...(node.editorBlocks ?? []));
    }
    offset += 100;
    if (offset >= total) break;
  }
  return { posts, blocks };
}

async function fetchRegistered(): Promise<RegisteredBlock[] | null> {
  try {
    const res = await fetch(`${WP_BASE}/wp-json/maltose/v1/block-types`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

/** Mini-program support: canonical map + every alias of a mapped definition. */
function miniSupported(): Set<string> {
  const supported = new Set<string>(Object.keys(COMPONENT_BY_CANONICAL_TYPE));
  for (const definition of ALL_BLOCK_DEFINITIONS) {
    if (COMPONENT_BY_CANONICAL_TYPE[definition.type]) {
      for (const alias of definition.aliases) supported.add(alias);
    }
  }
  return supported;
}

/** Renderer-level "supported": hidden blocks are intentionally not rendered. */
const HIDDEN_TYPES = new Set(["CoreMore", "CoreNextpage"]);

function pad(value: string | number, width: number): string {
  const text = String(value);
  return text.length >= width ? text : text + " ".repeat(width - text.length);
}

async function main(): Promise<void> {
  const [{ posts, blocks }, registered] = await Promise.all([
    fetchAllBlocks(),
    fetchRegistered(),
  ]);

  const web = new Set(WEB_RENDERED_TYPES);
  const mini = miniSupported();
  const registeredNames = new Set((registered ?? []).map((b) => b.name));
  const blocksWithScripts = (registered ?? []).filter(
    (b) => (b.scripts?.length ?? 0) > 0,
  ).length;
  const dynamicNames = new Set(
    (registered ?? []).filter((b) => b.dynamic).map((b) => b.name),
  );

  const counts = new Map<string, { count: number; empty: number; name: string }>();
  for (const block of blocks) {
    const key = block.type || block.name || "(unknown)";
    const entry = counts.get(key) ?? { count: 0, empty: 0, name: block.name || key };
    entry.count += 1;
    if (!(block.renderedHtml ?? "").trim()) entry.empty += 1;
    counts.set(key, entry);
  }

  const rows = [...counts.entries()].sort((a, b) => b[1].count - a[1].count);

  console.log(`\nBlock audit — ${posts} posts, ${blocks.length} blocks, ${rows.length} types`);
  console.log(`GraphQL: ${GRAPHQL_URL}`);
  console.log(`WP REST: ${WP_BASE} ${registered ? "(registered list OK)" : "(unavailable — deploy the theme to enable)"}\n`);

  console.log(
    pad("type", 22) + pad("count", 7) + pad("wp", 7) + pad("dynamic", 9) + pad("web", 6) + pad("mini", 6) + "emptyHtml",
  );
  console.log("-".repeat(64));
  for (const [type, info] of rows) {
    const isRegistered = registeredNames.has(info.name);
    console.log(
      pad(type, 22) +
        pad(info.count, 7) +
        pad(registered ? (isRegistered ? "yes" : "NO") : "?", 7) +
        pad(registered ? (dynamicNames.has(info.name) ? "yes" : "-") : "?", 9) +
        pad(web.has(type) || HIDDEN_TYPES.has(type) ? "yes" : "html", 6) +
        pad(mini.has(type) || HIDDEN_TYPES.has(type) ? "yes" : "html", 6) +
        String(info.empty),
    );
  }

  const fallbackOnly = rows
    .filter(([type]) => !HIDDEN_TYPES.has(type) && (!web.has(type) || !mini.has(type)))
    .map(([type]) => type);
  const registeredButUnrendered = registered
    ? rows
        .filter(
          ([type, info]) =>
            !HIDDEN_TYPES.has(type) && !web.has(type) && registeredNames.has(info.name),
        )
        .map(([type]) => type)
    : [];
  const inContentNotRegistered = registered
    ? rows.filter(([, info]) => !registeredNames.has(info.name)).map(([type, info]) => `${type} (${info.name})`)
    : [];
  const emptyHtml = rows.filter(([, info]) => info.empty > 0).map(([type, info]) => `${type} ×${info.empty}`);

  console.log("\nGroups");
  console.log(`  fallbackOnly (HTML branch): ${fallbackOnly.length ? fallbackOnly.join(", ") : "none"}`);
  console.log(`  registeredButUnrendered:    ${registeredButUnrendered.length ? registeredButUnrendered.join(", ") : registered ? "none" : "unknown (theme not deployed)"}`);
  console.log(`  inContentNotRegistered:     ${inContentNotRegistered.length ? inContentNotRegistered.join(", ") : registered ? "none" : "unknown"}`);
  console.log(`  emptyRenderedHtml:          ${emptyHtml.length ? emptyHtml.join(", ") : "none"}`);
  console.log(`  blocksWithScripts:          ${registered ? blocksWithScripts : "unknown"}`);

  if (inContentNotRegistered.length || emptyHtml.length) {
    console.error("\nFAIL: content references blocks that no longer render (removed theme/plugin).");
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(2);
});
