import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Layering guard for the three-bucket API split:
 *   - `components/`, `stores/`, `scripts/` never import SSR-only API modules.
 *   - `api/web/**` never imports Node builtins or the SSR Apollo facade.
 *   - `api/shared/**` imports neither `api/web` nor `api/ssr` nor Node builtins.
 */
const API_ROOT = dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = resolve(API_ROOT, "..");

const CODE_FILE_RE = /\.(?:ts|tsx|js|jsx|mjs|cjs|astro|vue)$/;
const IMPORT_RE =
  /(?:\bfrom\s+|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)(["'`])([^"'`]+)\1/g;

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.isFile() && CODE_FILE_RE.test(entry.name)) out.push(full);
  }
  return out;
}

function importsOf(file: string): string[] {
  const src = readFileSync(file, "utf8");
  const specs: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = IMPORT_RE.exec(src))) {
    specs.push(match[2]);
  }
  return specs;
}

function violations(
  files: string[],
  predicate: (spec: string, file: string) => boolean,
): string[] {
  const out: string[] = [];
  for (const file of files) {
    for (const spec of importsOf(file)) {
      if (predicate(spec, file)) {
        out.push(`${relative(SRC_ROOT, file)} -> ${spec}`);
      }
    }
  }
  return out;
}

const ssrImport = (spec: string) =>
  /^(?:@\/api\/ssr|@api\/ssr)(?:\/|$)/.test(spec);
const nodeBuiltin = (spec: string) => spec.startsWith("node:");

describe("api directory boundaries", () => {
  it("components/stores/scripts never import @/api/ssr or @api/ssr", () => {
    // `.astro` files under components/ are server-rendered Astro entrypoints
    // (HomePage.astro, wp-templates/*.astro) that legitimately prefetch SSR
    // data; the boundary guards browser-side modules/hydrated islands.
    const files = [
      ...walk(join(SRC_ROOT, "components")),
      ...walk(join(SRC_ROOT, "stores")),
      ...walk(join(SRC_ROOT, "scripts")),
    ].filter((file) => !file.endsWith(".astro"));
    expect(violations(files, ssrImport)).toEqual([]);
  });

  it("api/web never imports node:* or @/api/ssr", () => {
    const files = walk(join(API_ROOT, "web"));
    const found = violations(
      files,
      (spec) => nodeBuiltin(spec) || ssrImport(spec),
    );
    expect(found).toEqual([]);
  });

  it("api/shared never imports api/ssr, api/web, or node:*", () => {
    const files = walk(join(API_ROOT, "shared"));
    const found = violations(files, (spec) => {
      if (nodeBuiltin(spec)) return true;
      if (/(?:^|[/@])api\/(?:ssr|web)(?:\/|$)/.test(spec)) return true;
      return /^(?:\.\.?\/(?:ssr|web|api\/ssr|api\/web))(?:\/|$)/.test(spec);
    });
    expect(found).toEqual([]);
  });
});
