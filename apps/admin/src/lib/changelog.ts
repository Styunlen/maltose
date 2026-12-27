import {
  parseChangelogFiles,
  type ChangelogData,
  type ChangelogVersion,
} from "@maltose/core/changelog";

export type { ChangelogData, ChangelogVersion };

/**
 * Admin-only release notes live in `content/changelog/admin/*.md` and are
 * bundled into the admin app at build time.
 */
const rawFiles = import.meta.glob("../../../../content/changelog/admin/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

let cached: ChangelogData | null = null;

export function getAdminChangelog(): ChangelogData {
  if (!cached) cached = parseChangelogFiles(rawFiles);
  return cached;
}
