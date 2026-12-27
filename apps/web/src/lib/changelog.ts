import { marked } from "marked";

/**
 * User-facing release notes live in `content/changelog/*.md` at the repo root.
 * Files are bundled at build time through Vite's `import.meta.glob` so the
 * deployed server does not need to ship the markdown directory alongside dist.
 */
export interface ChangelogVersion {
  version: string;
  date: string;
  title: string;
  bodyHtml: string;
}

export interface ChangelogData {
  versions: ChangelogVersion[];
  latest: ChangelogVersion | null;
  inProgressHtml: string;
}

export interface ParsedFrontmatter {
  data: Record<string, string>;
  body: string;
}

const FRONTMATTER_RE = /^---\s*\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/;

function unquote(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

export function parseFrontmatter(source: string): ParsedFrontmatter {
  const normalized = source.replace(/^\uFEFF/, "");
  const match = FRONTMATTER_RE.exec(normalized);
  if (!match) {
    return { data: {}, body: normalized.trim() };
  }
  const data: Record<string, string> = {};
  for (const rawLine of match[1].split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim();
    const value = unquote(line.slice(colon + 1));
    if (key) data[key] = value;
  }
  return { data, body: normalized.slice(match[0].length).trim() };
}

function renderMarkdown(markdown: string): string {
  if (!markdown.trim()) return "";
  return marked.parse(markdown, { async: false, gfm: true }) as string;
}

function comparePrereleaseIdentifiers(a: string, b: string): number {
  const left = a.split(".");
  const right = b.split(".");
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) {
    const x = left[i];
    const y = right[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const xNumeric = /^\d+$/.test(x);
    const yNumeric = /^\d+$/.test(y);
    if (xNumeric && yNumeric) {
      const diff = Number(x) - Number(y);
      if (diff !== 0) return diff;
      continue;
    }
    if (xNumeric !== yNumeric) return xNumeric ? -1 : 1;
    if (x !== y) return x.localeCompare(y);
  }
  return 0;
}

function parseVersion(
  value: string,
): { numbers: number[]; prerelease: string } | null {
  const normalized =
    value.trim().replace(/^v/i, "").split("+")[0] ?? "";
  const dash = normalized.indexOf("-");
  const core = dash === -1 ? normalized : normalized.slice(0, dash);
  const prerelease = dash === -1 ? "" : normalized.slice(dash + 1);
  const parts = core.split(".");
  if (parts.some((part) => !/^\d+$/.test(part))) return null;
  return { numbers: parts.map((part) => Number(part)), prerelease };
}

function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return a.localeCompare(b);
  const length = Math.max(left.numbers.length, right.numbers.length);
  for (let i = 0; i < length; i++) {
    const x = left.numbers[i] ?? 0;
    const y = right.numbers[i] ?? 0;
    if (x !== y) return x - y;
  }
  if (!left.prerelease || !right.prerelease) {
    if (left.prerelease === right.prerelease) return 0;
    return left.prerelease ? -1 : 1;
  }
  return comparePrereleaseIdentifiers(left.prerelease, right.prerelease);
}

/** Pure parser used by both the build-time loader and unit tests. */
export function parseChangelogFiles(
  files: Record<string, string>,
): ChangelogData {
  const versions: ChangelogVersion[] = [];
  let inProgressMarkdown = "";

  for (const [path, raw] of Object.entries(files)) {
    const filename = path.split("/").pop() || path;
    const { data, body } = parseFrontmatter(raw);
    if (filename === "in-progress.md") {
      inProgressMarkdown = body;
      continue;
    }
    const version = (data.version || filename.replace(/\.md$/i, "")).trim();
    if (!version) continue;
    versions.push({
      version,
      date: (data.date || "").trim(),
      title: (data.title || "").trim(),
      bodyHtml: renderMarkdown(body),
    });
  }

  versions.sort(
    (a, b) =>
      compareVersions(b.version, a.version) || b.date.localeCompare(a.date),
  );

  return {
    versions,
    latest: versions[0] ?? null,
    inProgressHtml: renderMarkdown(inProgressMarkdown),
  };
}

const rawFiles = import.meta.glob("../../../../content/changelog/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

let cached: ChangelogData | null = null;

export function getChangelog(): ChangelogData {
  if (!cached) cached = parseChangelogFiles(rawFiles);
  return cached;
}
