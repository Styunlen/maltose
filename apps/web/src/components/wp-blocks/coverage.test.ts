import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { WEB_RENDERED_TYPES } from "@maltose/blocks";

/**
 * The coverage manifest lives in `@maltose/blocks` (no React), while the real
 * components live here. Importing them in a unit test pulls the whole UI graph
 * (and aliases vitest does not resolve), so this test scans the source instead:
 * every listed type must appear either as a map key or in a `displayName`.
 */
function implementedTypes(): Set<string> {
  const dir = new URL("./", import.meta.url);
  const names = new Set<string>();

  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".tsx") && file !== "index.ts") continue;
    const source = readFileSync(new URL(file, dir), "utf8");

    for (const match of source.matchAll(/displayName\s*=\s*(\[[^\]]*\]|"[^"]*")/g)) {
      for (const name of match[1].matchAll(/"([^"]+)"/g)) {
        names.add(name[1]);
      }
    }

    if (file === "index.ts") {
      for (const match of source.matchAll(/^\s{2}(Core[A-Za-z]+),\s*$/gm)) {
        names.add(match[1]);
      }
    }
  }

  return names;
}

describe("web block coverage", () => {
  it("lists only types the renderer actually implements", () => {
    const implemented = implementedTypes();
    const missing = WEB_RENDERED_TYPES.filter((type) => !implemented.has(type));
    expect(missing).toEqual([]);
  });
});
