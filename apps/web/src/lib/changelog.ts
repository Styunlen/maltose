import {
  parseChangelogFiles,
  type ChangelogData,
  type ChangelogVersion,
  type ParsedFrontmatter,
} from "@maltose/core/changelog";

export type { ChangelogData, ChangelogVersion, ParsedFrontmatter };
export { parseChangelogFiles, parseFrontmatter } from "@maltose/core/changelog";

/**
 * Web-facing release notes live in `content/changelog/web/*.md` and are
 * bundled at build time through Vite's `import.meta.glob`. Admin and
 * mini-program read their own sibling directories with the shared parser.
 */
const rawFiles = import.meta.glob("../../../../content/changelog/web/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

let cached: ChangelogData | null = null;

export function getChangelog(): ChangelogData {
  if (!cached) cached = parseChangelogFiles(rawFiles);
  return cached;
}
