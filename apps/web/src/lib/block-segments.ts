import { sanitizeHtml } from "@/lib/sanitize";
import type { SupportedBlock } from "@maltose/blocks";

/**
 * Plugin block inner comments support.
 *
 * Two paths:
 *  1. Real Gutenberg innerBlocks: only trusted when the parent renderedHtml is
 *     canonically equivalent to the concatenated child renderedHtml (no extra
 *     wrapper/content/attributes that would be lost by rendering children).
 *  2. Raw HTML plugin blocks: select block-level content segments and inject
 *     synthetic comment anchors in place (no wrapper elements added).
 *
 * No WordPress data is changed: synthetic anchors are only written to new
 * comment meta (`maltose_block_ref`) when users comment on a segment.
 */

const domDocument: Document = await (async () => {
  if (import.meta.env.SSR || typeof document === "undefined") {
    const { JSDOM } = await import("jsdom");
    return new JSDOM("").window.document as unknown as Document;
  }
  return document;
})();

function createContainer(html: string): HTMLElement {
  const container = domDocument.createElement("div");
  container.innerHTML = html;
  return container;
}

function hashString(value: string): string {
  let hash = 5381;
  for (let i = 0; i < value.length; i += 1) {
    hash = ((hash << 5) + hash + value.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
}

// ── Canonical innerBlocks safety check ─────────────────────────────────────

function normalizeAttrValue(name: string, value: string): string {
  if (name === "class") {
    return value.split(/\s+/).filter(Boolean).sort().join(" ");
  }
  if (name === "style") {
    return value
      .replace(/\s+/g, " ")
      .replace(/\s*([:;,{}])\s*/g, "$1")
      .trim();
  }
  return value.replace(/\s+/g, " ").trim();
}

function walkCanonical(node: Node, tokens: string[]): void {
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === 1) {
      const el = child as Element;
      const tag = el.tagName.toLowerCase();
      const attrs = Array.from(el.attributes)
        .map((attr) => {
          const name = attr.name.toLowerCase();
          return `${name}=${normalizeAttrValue(name, attr.value)}`;
        })
        .sort();
      tokens.push(`<${tag} ${attrs.join(" ")}>`);
      walkCanonical(el, tokens);
      tokens.push(`</${tag}>`);
    } else if (child.nodeType === 3) {
      const text = (child.textContent ?? "").replace(/\s+/g, " ");
      if (text.trim() !== "") {
        tokens.push(`#text:${text}`);
      }
    }
    // HTML comments/processing instructions are ignored.
  }
}

const canonicalCache = new Map<string, string[]>();

function canonicalTokens(html: string): string[] {
  const key = hashString(html);
  const cached = canonicalCache.get(key);
  if (cached) return cached;
  const tokens: string[] = [];
  walkCanonical(createContainer(html), tokens);
  if (canonicalCache.size > 100) canonicalCache.clear();
  canonicalCache.set(key, tokens);
  return tokens;
}

const innerBlocksCache = new Map<string, boolean>();

/**
 * Only use the real innerBlocks path when the parent's rendered HTML is
 * structurally equivalent to the concatenated child rendered HTML. Any extra
 * wrapper, text, icon, attribute or class fails the check and falls back to
 * raw HTML synthetic anchors (conservative: never lose plugin output/styles).
 */
export function canRenderUnsupportedInnerBlocks(block: SupportedBlock): boolean {
  const children = block.innerBlocks ?? [];
  if (children.length === 0) return false;
  const parentRaw = (block.renderedHtml ?? "").trim();
  if (!parentRaw) return false;
  const childRaws = children.map((child) => (child.renderedHtml ?? "").trim());
  if (childRaws.some((raw) => !raw)) return false;

  const cacheKey = `${block.clientId}|${hashString(parentRaw)}|${hashString(childRaws.join("\u0001"))}`;
  const cached = innerBlocksCache.get(cacheKey);
  if (cached !== undefined) return cached;

  let ok = false;
  try {
    const parentTokens = canonicalTokens(sanitizeHtml(parentRaw));
    const childTokens = canonicalTokens(
      childRaws.map((raw) => sanitizeHtml(raw)).join(""),
    );
    ok =
      parentTokens.length === childTokens.length &&
      parentTokens.every((token, index) => token === childTokens[index]);
  } catch {
    ok = false;
  }
  if (innerBlocksCache.size > 100) innerBlocksCache.clear();
  innerBlocksCache.set(cacheKey, ok);
  return ok;
}

// ── Raw HTML synthetic segments ────────────────────────────────────────────

const SEGMENT_TAGS = new Set([
  "P",
  "LI",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "BLOCKQUOTE",
  "FIGURE",
  "PRE",
  "DIV",
]);

const CONTAINER_TAGS = new Set([
  "DIV",
  "SECTION",
  "ARTICLE",
  "MAIN",
  "HEADER",
  "FOOTER",
  "ASIDE",
]);

const LIST_TAGS = new Set(["UL", "OL"]);
const IGNORED_TAGS = new Set(["SCRIPT", "STYLE", "LINK", "META", "NOSCRIPT", "TEMPLATE"]);

function elementChildren(el: Element): HTMLElement[] {
  return Array.from(el.children).filter(
    (child) => !IGNORED_TAGS.has(child.tagName),
  ) as HTMLElement[];
}

function isMeaningful(el: Element): boolean {
  if ((el.textContent ?? "").trim() !== "") return true;
  return Boolean(
    el.querySelector("img,video,audio,iframe,svg,button,input,select,textarea"),
  );
}

function selectSegments(root: HTMLElement): HTMLElement[] {
  const pick = (container: Element): HTMLElement[] | null => {
    const children = elementChildren(container).filter(isMeaningful);
    if (children.length === 0) return null;
    const directText = Array.from(container.childNodes).some(
      (node) => node.nodeType === 3 && (node.textContent ?? "").trim() !== "",
    );
    if (directText) return null;

    if (children.length === 1) {
      const only = children[0];
      if (CONTAINER_TAGS.has(only.tagName)) {
        const nested = pick(only);
        if (nested && nested.length >= 2) return nested;
      }
      if (SEGMENT_TAGS.has(only.tagName)) return [only];
      return null;
    }

    const segments: HTMLElement[] = [];
    for (const child of children) {
      if (SEGMENT_TAGS.has(child.tagName)) {
        segments.push(child);
      } else if (LIST_TAGS.has(child.tagName)) {
        const items = elementChildren(child).filter(
          (item) => item.tagName === "LI" && isMeaningful(item),
        ) as HTMLElement[];
        if (items.length === 0) return null;
        segments.push(...items);
      } else {
        return null;
      }
    }
    return segments;
  };

  const segments = pick(root);
  return segments && segments.length >= 2 ? segments : [];
}

function pathFrom(root: Element, el: Element): string {
  const parts: number[] = [];
  let current: Element | null = el;
  while (current && current !== root) {
    const parent: Element | null = current.parentElement;
    if (!parent) return "";
    const index = Array.prototype.indexOf.call(parent.children, current);
    if (index < 0) return "";
    parts.unshift(index);
    current = parent;
  }
  return parts.join(".");
}

function chipHtml(count: number): string {
  const digits = count > 0 ? String(count) : null;
  const width = 24 + Math.max(0, (digits?.length ?? 1) - 1) * 5;
  const fontSize =
    digits && digits.length >= 3 ? 6.5 : digits && digits.length === 2 ? 7.5 : 9;
  const text = digits
    ? `<text x="${width / 2}" y="10.5" text-anchor="middle" dominant-baseline="central" font-size="${fontSize}" font-weight="600" fill="currentColor" stroke="none" style="font-family:inherit">${digits}</text>`
    : "";
  const svg = `<svg viewBox="0 0 ${width} 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="overflow:visible"><path d="M${width - 3} 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h${width - 10}a2 2 0 0 1 2 2z"/>${text}</svg>`;
  const label = count > 0 ? `评论这段（${count} 条）` : "评论这段";
  return `<button type="button" class="block-comment-trigger" aria-label="${label}" data-comment-trigger>${svg}</button>`;
}

export interface SegmentUnsupportedOptions {
  commentsByBlock?: Record<string, number>;
}

export interface SegmentedHtmlResult {
  html: string;
  anchors: string[];
  segmented: boolean;
}

/**
 * Annotate raw plugin HTML content segments with synthetic comment anchors.
 * Returns the original HTML when fewer than two clean segments are found or
 * parsing fails. No wrapper elements are added.
 */
export function segmentUnsupportedHtml(
  html: string,
  parentClientId: string,
  options: SegmentUnsupportedOptions = {},
): SegmentedHtmlResult {
  const trimmed = (html ?? "").trim();
  if (!trimmed || !parentClientId) {
    return { html, anchors: [], segmented: false };
  }
  try {
    const container = createContainer(trimmed);
    const segments = selectSegments(container);
    if (segments.length === 0) {
      return { html, anchors: [], segmented: false };
    }
    const anchors: string[] = [];
    for (const el of segments) {
      const path = pathFrom(container, el);
      if (!path) continue;
      const id = `synthetic:${parentClientId}:${path}`;
      if (anchors.includes(id)) continue;
      anchors.push(id);
      const count = Number(options.commentsByBlock?.[id] ?? 0) || 0;
      const classes = (el.getAttribute("class") ?? "")
        .split(/\s+/)
        .filter(Boolean);
      for (const cls of ["block-comment-host", "block-comment-host--block"]) {
        if (!classes.includes(cls)) classes.push(cls);
      }
      el.setAttribute("class", classes.join(" "));
      el.setAttribute("data-block-id", id);
      if (count > 0) el.setAttribute("data-comment-count", String(count));
      el.insertAdjacentHTML("beforeend", chipHtml(count));
    }
    if (anchors.length === 0) {
      return { html, anchors: [], segmented: false };
    }
    return { html: container.innerHTML, anchors, segmented: true };
  } catch {
    return { html, anchors: [], segmented: false };
  }
}

export interface CollectSyntheticAnchorsOptions {
  isUnsupported: (type: string) => boolean;
  shortcodesHtml?: Record<string, string>;
}

/**
 * Collect synthetic anchor ids for orphan detection — mirrors the render
 * path: safe innerBlocks recurse into children; raw HTML blocks segment.
 */
export function collectSyntheticBlockAnchors(
  blocks: SupportedBlock[],
  options: CollectSyntheticAnchorsOptions,
): string[] {
  const anchors: string[] = [];
  const visit = (list: SupportedBlock[]) => {
    for (const block of list || []) {
      if (options.isUnsupported(block.type)) {
        const children = block.innerBlocks ?? [];
        if (children.length > 0 && canRenderUnsupportedInnerBlocks(block)) {
          visit(children);
          continue;
        }
        const raw = (
          options.shortcodesHtml?.[block.clientId] ||
          block.renderedHtml ||
          ""
        ).trim();
        if (raw) {
          const result = segmentUnsupportedHtml(
            sanitizeHtml(raw),
            block.clientId,
          );
          anchors.push(...result.anchors);
        }
        continue;
      }
      if (block.innerBlocks?.length) {
        visit(block.innerBlocks);
      }
    }
  };
  visit(blocks);
  return anchors;
}
