import type { SupportedBlock } from "@/lib/blocks/types";
import { localizedHref } from "@/lib/i18n";

export interface MomentTagTerm {
  name: string;
  slug: string;
  uri?: string;
  count?: number;
  databaseId?: number;
}

interface HtmlToken {
  type: "comment" | "tag" | "text";
  raw: string;
  name?: string;
  closing?: boolean;
  selfClosing?: boolean;
  excluded?: boolean;
  block?: boolean;
  excludedText?: boolean;
}

export interface TagOccurrence {
  tokenIndex: number;
  start: number;
  end: number;
  raw: string;
  name: string;
}

const EXCLUDED_TAGS = new Set(["pre", "code", "a", "script", "style"]);
const BLOCK_TAGS = new Set([
  "address", "article", "aside", "blockquote", "div", "dl", "dt", "dd",
  "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3",
  "h4", "h5", "h6", "header", "hr", "li", "main", "nav", "ol", "p", "pre",
  "section", "table", "tbody", "td", "tfoot", "th", "thead", "tr", "ul", "br",
]);

const WHITESPACE = /^[ \t\r\n\f\u00a0]+$/u;
const TRAILING_TAGS =
  /(?:^|\s)((?:#[\p{L}\p{N}_-]+)(?:\s+#[\p{L}\p{N}_-]+)*)$/u;
const TAG_TOKEN = /#[\p{L}\p{N}_-]+/gu;

export function normalizeMomentTagKey(name: string): string {
  return name.trim().toLocaleLowerCase();
}

export function momentTagHref(slug: string): string {
  return localizedHref(`/moments/tag/${encodeURIComponent(slug)}`);
}

/**
 * Tokenize HTML while tracking excluded containers and block boundaries.
 * Mirrors `MaltoseMomentTags::visibleText()` in the WordPress theme.
 */
function tokenizeHtml(html: string): HtmlToken[] {
  const tokens: HtmlToken[] = [];
  const re = /<!--[\s\S]*?-->|<\/?[a-zA-Z][^>]*>|[^<]+/g;
  let excludedDepth = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html))) {
    const raw = match[0];
    if (raw.startsWith("<!--")) {
      tokens.push({ type: "comment", raw });
      continue;
    }
    if (raw.startsWith("<")) {
      const tagMatch = /^<\s*(\/?)\s*([a-zA-Z0-9-]+)/.exec(raw);
      if (!tagMatch) {
        tokens.push({ type: "text", raw, excludedText: excludedDepth > 0 });
        continue;
      }
      const closing = tagMatch[1] === "/";
      const name = tagMatch[2].toLowerCase();
      const selfClosing = /\/\s*>$/.test(raw);
      const excluded = EXCLUDED_TAGS.has(name);
      tokens.push({
        type: "tag",
        raw,
        name,
        closing,
        selfClosing,
        excluded,
        block: BLOCK_TAGS.has(name),
      });
      if (excluded && !selfClosing) {
        if (closing) excludedDepth = Math.max(0, excludedDepth - 1);
        else excludedDepth += 1;
      }
      continue;
    }
    tokens.push({ type: "text", raw, excludedText: excludedDepth > 0 });
  }
  return tokens;
}

/**
 * Scan the token stream from the end and collect the trailing consecutive
 * `#tag` segments. Excluded content and non-tag text stop the scan.
 */
export function findTrailingTagOccurrences(tokens: HtmlToken[]): TagOccurrence[] {
  const collected: TagOccurrence[] = [];
  for (let index = tokens.length - 1; index >= 0; index--) {
    const token = tokens[index];
    if (token.type === "comment") continue;
    if (token.type === "tag") {
      if (token.excluded) break;
      continue;
    }
    if (token.excludedText) break;
    const trimmed = token.raw
      .replace(/&nbsp;|&#0*160;|&#x0*a0;/gi, " ")
      .replace(/[ \t\r\n\f\u00a0]+$/u, "");
    if (trimmed === "") continue;
    if (WHITESPACE.test(trimmed)) continue;
    const match = TRAILING_TAGS.exec(trimmed);
    if (!match) break;
    const sequence = match[1];
    const sequenceStart = match.index + (match[0].length - sequence.length);
    let tagMatch: RegExpExecArray | null;
    TAG_TOKEN.lastIndex = 0;
    while ((tagMatch = TAG_TOKEN.exec(sequence))) {
      const start = sequenceStart + tagMatch.index;
      const end = start + tagMatch[0].length;
      collected.push({
        tokenIndex: index,
        start,
        end,
        raw: tagMatch[0],
        name: tagMatch[0].slice(1),
      });
    }
    const prefix = trimmed.slice(0, sequenceStart);
    if (prefix.trim() !== "") break;
  }
  return collected;
}

export function parseTrailingMomentTags(html: string): string[] {
  if (!html) return [];
  const tokens = tokenizeHtml(html);
  const occurrences = findTrailingTagOccurrences(tokens);
  if (occurrences.length === 0) return [];
  const ordered = [...occurrences].sort(
    (left, right) => left.tokenIndex - right.tokenIndex || left.start - right.start,
  );
  const seen = new Set<string>();
  const names: string[] = [];
  for (const occurrence of ordered) {
    const key = normalizeMomentTagKey(occurrence.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    names.push(occurrence.name);
  }
  return names;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function applyOccurrences(
  html: string,
  tokens: HtmlToken[],
  occurrences: TagOccurrence[],
  termByKey: Map<string, MomentTagTerm>,
): string {
  if (occurrences.length === 0) return html;
  const byToken = new Map<number, TagOccurrence[]>();
  for (const occurrence of occurrences) {
    const term = termByKey.get(normalizeMomentTagKey(occurrence.name));
    if (!term) continue; // keep the raw text when no taxonomy term matches
    const list = byToken.get(occurrence.tokenIndex) || [];
    list.push(occurrence);
    byToken.set(occurrence.tokenIndex, list);
  }
  if (byToken.size === 0) return html;
  let out = "";
  tokens.forEach((token, index) => {
    if (token.type !== "text") {
      out += token.raw;
      return;
    }
    const list = byToken.get(index);
    if (!list || list.length === 0) {
      out += token.raw;
      return;
    }
    let cursor = 0;
    for (const occurrence of [...list].sort((a, b) => a.start - b.start)) {
      const term = termByKey.get(normalizeMomentTagKey(occurrence.name));
      if (!term) continue;
      out += token.raw.slice(cursor, occurrence.start);
      out += `<a class="moment-tag-link" href="${escapeHtml(momentTagHref(term.slug))}">${escapeHtml(occurrence.raw)}</a>`;
      cursor = occurrence.end;
    }
    out += token.raw.slice(cursor);
  });
  return out;
}

function termLookup(terms: MomentTagTerm[]): Map<string, MomentTagTerm> {
  const map = new Map<string, MomentTagTerm>();
  for (const term of terms) {
    if (!term?.name || !term?.slug) continue;
    map.set(normalizeMomentTagKey(term.name), term);
  }
  return map;
}

/**
 * Wrap trailing `#tag` text in links to `/moments/tag/<slug>` without
 * touching code blocks, links, or hashtags in the middle of the content.
 */
export function linkMomentHashtags(
  html: string,
  terms: MomentTagTerm[],
): string {
  if (!html || terms.length === 0) return html;
  const tokens = tokenizeHtml(html);
  const occurrences = findTrailingTagOccurrences(tokens);
  return applyOccurrences(html, tokens, occurrences, termLookup(terms));
}

export function momentTagsNotInContent(
  contentHtml: string,
  terms: MomentTagTerm[],
): MomentTagTerm[] {
  const contentKeys = new Set(
    parseTrailingMomentTags(contentHtml).map((name) => normalizeMomentTagKey(name)),
  );
  const seen = new Set<string>();
  return terms.filter((term) => {
    if (!term?.name || !term?.slug) return false;
    const key = normalizeMomentTagKey(term.name);
    if (!key || contentKeys.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

interface BlockPayload {
  block: Record<string, any>;
  field: "content" | "rendered";
  html: string;
  tokens: HtmlToken[];
  tokenOffset: number;
}

function collectBlockPayloads(
  blocks: SupportedBlock[],
  payloads: BlockPayload[],
): void {
  for (const block of blocks || []) {
    const inner = (block as any)?.innerBlocks;
    if (Array.isArray(inner) && inner.length > 0) {
      collectBlockPayloads(inner, payloads);
      continue;
    }
    const raw = block as any;
    const attributes = raw?.attributes && typeof raw.attributes === "object" ? raw.attributes : null;
    if (attributes && typeof attributes.content === "string" && attributes.content !== "") {
      const html = attributes.content;
      payloads.push({
        block: raw,
        field: "content",
        html,
        tokens: tokenizeHtml(html),
        tokenOffset: 0,
      });
      continue;
    }
    if (typeof raw?.renderedHtml === "string" && raw.renderedHtml !== "") {
      const html = raw.renderedHtml;
      payloads.push({
        block: raw,
        field: "rendered",
        html,
        tokens: tokenizeHtml(html),
        tokenOffset: 0,
      });
    }
  }
}

export function linkMomentTagsInBlocks<T extends SupportedBlock>(
  blocks: T[],
  terms: MomentTagTerm[],
): T[] {
  if (!Array.isArray(blocks) || blocks.length === 0 || terms.length === 0) {
    return blocks;
  }
  const payloads: BlockPayload[] = [];
  collectBlockPayloads(blocks, payloads);
  if (payloads.length === 0) return blocks;

  const combinedTokens: HtmlToken[] = [];
  const owners: Array<{ payloadIndex: number; tokenIndex: number }> = [];
  payloads.forEach((payload, payloadIndex) => {
    payload.tokenOffset = combinedTokens.length;
    for (let tokenIndex = 0; tokenIndex < payload.tokens.length; tokenIndex++) {
      combinedTokens.push(payload.tokens[tokenIndex]);
      owners.push({ payloadIndex, tokenIndex });
    }
  });
  const occurrences = findTrailingTagOccurrences(combinedTokens);
  if (occurrences.length === 0) return blocks;

  const termByKey = termLookup(terms);
  const updates = new Map<string, { block: Record<string, any>; field: "content" | "rendered"; html: string; occurrences: TagOccurrence[] }>();
  for (const occurrence of occurrences) {
    if (!termByKey.has(normalizeMomentTagKey(occurrence.name))) continue;
    const owner = owners[occurrence.tokenIndex];
    if (!owner) continue;
    const payload = payloads[owner.payloadIndex];
    const key = `${owner.payloadIndex}`;
    const entry = updates.get(key) || {
      block: payload.block,
      field: payload.field,
      html: payload.html,
      occurrences: [],
    };
    entry.occurrences.push({
      ...occurrence,
      tokenIndex: owner.tokenIndex,
    });
    updates.set(key, entry);
  }
  if (updates.size === 0) return blocks;

  const clonedCache = new Map<Record<string, any>, Record<string, any>>();
  const cloneBlock = (block: Record<string, any>): Record<string, any> => {
    if (clonedCache.has(block)) return clonedCache.get(block)!;
    const cloned: Record<string, any> = { ...block };
    if (block.attributes && typeof block.attributes === "object") {
      cloned.attributes = { ...block.attributes };
    }
    if (Array.isArray(block.innerBlocks)) {
      cloned.innerBlocks = block.innerBlocks.map((child: any) => cloneBlock(child));
    }
    clonedCache.set(block, cloned);
    return cloned;
  };

  for (const update of updates.values()) {
    const payload = payloads.find((item) => item.block === update.block);
    if (!payload) continue;
    const tokens = payload.tokens;
    const linked = applyOccurrences(update.html, tokens, update.occurrences, termByKey);
    const cloned = cloneBlock(update.block);
    if (update.field === "content") {
      if (cloned.attributes && typeof cloned.attributes === "object") {
        cloned.attributes.content = linked;
      }
    } else {
      cloned.renderedHtml = linked;
    }
  }

  return blocks.map((block) => cloneBlock(block as any) as T);
}
