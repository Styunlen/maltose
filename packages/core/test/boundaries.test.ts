import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL("../src", import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")
      ? [full]
      : [];
  });
}

const FORBIDDEN_SPECIFIERS = [
  /^astro(\/|$)/,
  /^@astrojs\//,
  /^react(\/|$)/,
  /^react-dom(\/|$)/,
  /^node:/,
];

const FORBIDDEN_GLOBALS = [
  /\bwindow\s*\./,
  /\bdocument\s*\./,
  /\blocalStorage\b/,
  /\bsessionStorage\b/,
  /\bHTMLElement\b/,
];

describe("@maltose/core boundaries", () => {
  const files = sourceFiles(SRC);

  it("contains source files", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it("does not import platform packages", () => {
    const violations: string[] = [];
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      for (const match of source.matchAll(
        /(?:from\s+|import\s*\(\s*)["']([^"']+)["']/g,
      )) {
        if (FORBIDDEN_SPECIFIERS.some((re) => re.test(match[1]))) {
          violations.push(`${file}: ${match[1]}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("does not reference browser globals", () => {
    const violations: string[] = [];
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      for (const re of FORBIDDEN_GLOBALS) {
        if (re.test(source)) violations.push(`${file}: ${re}`);
      }
    }
    expect(violations).toEqual([]);
  });
});
