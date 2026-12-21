import { marked } from "marked";
import { sanitizeHtml } from "@/lib/sanitize";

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
  const html = marked.parse(markdown, { async: false, gfm: true }) as string;
  return sanitizeHtml(html);
}

function compareVersions(a: string, b: string): number {
  const parse = (value: string) =>
    value
      .replace(/^v/i, "")
      .split(/[^\d]+/)
      .filter(Boolean)
      .map((part) => Number(part));
  const left = parse(a);
  const right = parse(b);
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) {
    const x = left[i] ?? 0;
    const y = right[i] ?? 0;
    if (x !== y) return x - y;
  }
  return a.localeCompare(b);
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
