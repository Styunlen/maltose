import {
  parseChangelogFiles,
  type ChangelogData,
  type ChangelogVersion,
} from "@maltose/core/changelog";

export type { ChangelogData, ChangelogVersion };

/**
 * Mini-program-only release notes live in
 * `content/changelog/mini-program/*.md` and are bundled into the mini-program
 * build at compile time.
 */
const rawFiles = import.meta.glob(
  "../../../../content/changelog/mini-program/*.md",
  {
    query: "?raw",
    import: "default",
    eager: true,
  },
) as Record<string, string>;

let cached: ChangelogData | null = null;

export function getMiniProgramChangelog(): ChangelogData {
  if (!cached) cached = parseChangelogFiles(rawFiles);
  return cached;
}
