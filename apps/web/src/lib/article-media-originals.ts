// Original (full-size) media URL lookup for article images (ADR-0036 rev C).
//
// Article editor blocks reference attachments by databaseId (`core/image`
// attributes.id, or `wp-image-<id>` classes in rendered HTML / comment
// content). The rendered `<img>` serves a resized intermediate size; the
// "view original" affordance needs the full-resolution source. This module
// only collects the IDs during SSR; the lightbox resolves them on the client.

/** Matches WordPress's attachment class `wp-image-123` in rendered HTML. */
const WP_IMAGE_RE = /wp-image-(\d+)/g;

function pushId(acc: number[], value: unknown): void {
  if (typeof value !== "number" && typeof value !== "string") return;
  const n = Number(value);
  if (Number.isFinite(n) && n > 0) acc.push(n);
}

/** Extract `wp-image-\d+` IDs from an HTML/comment string. */
function collectFromHtml(acc: number[], html: unknown): void {
  if (typeof html !== "string") return;
  const re = new RegExp(WP_IMAGE_RE.source, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) pushId(acc, m[1]);
}

/** Depth-first walk of (possibly nested) editor blocks. */
function walkBlocks(blocks: unknown, acc: number[]): void {
  if (!Array.isArray(blocks)) return;
  for (const block of blocks) {
    if (!block || typeof block !== "object") continue;
    const b = block as any;
    if (b.name === "core/image") pushId(acc, b.attributes?.id);
    collectFromHtml(acc, b.renderedHtml);
    collectFromHtml(acc, b.attributes?.content);
    if (Array.isArray(b.innerBlocks)) walkBlocks(b.innerBlocks, acc);
  }
}

/**
 * Collect every attachment ID referenced by an article's blocks and comments.
 * Sources: `core/image` attributes.id, `renderedHtml` / `attributes.content`
 * HTML, and comment `content` — each scanned for `wp-image-\d+`. De-duplicated.
 */
export function collectArticleMediaIds(
  blocks: any[] = [],
  comments: any[] = [],
): number[] {
  const acc: number[] = [];
  walkBlocks(blocks, acc);
  for (const comment of comments ?? []) {
    collectFromHtml(acc, comment?.content);
  }
  return [...new Set(acc)];
}
