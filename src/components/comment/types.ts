import { parseUa } from "@lib/ua";
import type { UaInfo } from "@lib/ua";
import { commentLocalDayKey, formatCommentDayLabel } from "@lib/time";

/* ─── Types ─── */
export interface CommentAuthor {
  name: string;
  databaseId?: number;
  email?: string;
  url?: string;
  avatar: { url: string; size: number };
}

export interface FlatComment {
  id: string;
  databaseId: number;
  parentId: number | null;
  content: string;
  rawContent?: string;
  ua?: UaInfo | null;
  commentGeo?: { country?: string | null; province?: string | null } | null;
  blockReference?: { clientId?: string | null; snippet?: string | null } | null;
  author: { node: CommentAuthor };
  date: string;
  dateGmt?: string | null;
  /** ISO timestamp of the latest edit (null/undefined when never edited). */
  editedAt?: string | null;
  /** public / private / inherit (author-level override). */
  historyVisibility?: "public" | "private" | "inherit" | null;
  /** Effective visibility after the site default is applied. */
  historyPublic?: boolean | null;
  parentAuthorName?: string;
  parentDatabaseId?: number;
  /** Plain-text excerpt of the parent comment (for the quote chip). */
  parentContent?: string;
  /** Sanitized rendered HTML of the parent comment (for the quote chip). */
  parentRenderedHtml?: string;
  children: FlatComment[];
}

/* ─── Helpers ─── */
// Comment raw content can be either markdown (from our editor) or plain HTML
// (legacy/WP-authored comments). Reduce either to readable plain text for the
// parent-quote chip: strip HTML tags first, then markdown symbols.
export function toPlainText(src: string): string {
  return src
    .replace(/<[^>]*>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/[#>*`~\-\[\]()!]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildCommentMap(flat: any[]): Map<number, FlatComment> {
  const map = new Map<number, FlatComment>();
  const nameMap = new Map<number, string>();
  const contentMap = new Map<number, string>();
  const htmlMap = new Map<number, string>();
  for (const c of flat) {
    nameMap.set(c.databaseId, c.author?.node?.name || "Anonymous");
    // toPlainText: rawContent may be markdown or HTML; strip both for the
    // plain-text tooltip. The quote chip's HTML reuses the parent's `content`
    // (already server-rendered + sanitized by renderCommentMd) instead of
    // re-rendering client-side, which crashed in SSR with DOMPurify.
    contentMap.set(c.databaseId, toPlainText(c.rawContent || c.content || ""));
    htmlMap.set(c.databaseId, c.content || "");
  }
  for (const c of flat) {
    const p = c.parentDatabaseId ?? c.parentId ?? null;
    map.set(c.databaseId, {
      id: c.id,
      databaseId: c.databaseId,
      parentId: p,
      content: c.content,
      rawContent: c.rawContent,
      ua: parseUa(c.agentPublic || c.agent || ""),
      commentGeo: c.commentGeo ?? null,
      blockReference: c.blockReference ?? null,
      author: c.author,
      date: c.date,
      dateGmt: c.dateGmt ?? null,
      editedAt: c.editedAt ?? null,
      historyVisibility: c.historyVisibility ?? null,
      historyPublic: c.historyPublic ?? null,
      parentAuthorName: p ? nameMap.get(p) : undefined,
      parentDatabaseId: p,
      parentContent: p ? contentMap.get(p) : undefined,
      parentRenderedHtml: p ? htmlMap.get(p) : undefined,
      children: [],
    });
  }
  for (const n of map.values()) {
    if (n.parentId && map.has(n.parentId))
      map.get(n.parentId)!.children.push(n);
  }
  return map;
}

/* ─── Chat grouping ─── */
export interface ChatDaySection {
  dayKey: string;
  label: string;
  groups: FlatComment[][];
}

/**
 * Telegram-style sections: one per calendar day (sticky date pill), and inside
 * each day one group per consecutive author + identical UA/geo signature.
 * Group boundaries drive both the avatar and the header (name/badges/meta) so
 * redundant metadata is never repeated for echoes of the same device.
 */
export function buildChatSections(
  sorted: FlatComment[],
  now: Date = new Date(),
): ChatDaySection[] {
  const sections: ChatDaySection[] = [];

  const metaKey = (comment: FlatComment): string =>
    [
      comment.author.node.databaseId ?? comment.author.node.name,
      comment.ua?.browser ?? "",
      comment.ua?.os ?? "",
      comment.ua?.device ?? "",
      comment.commentGeo?.country ?? "",
      comment.commentGeo?.province ?? "",
    ].join("|");

  for (const comment of sorted) {
    const dayKey = commentLocalDayKey(comment);
    let section = sections[sections.length - 1];
    if (!section || section.dayKey !== dayKey) {
      section = {
        dayKey,
        label: formatCommentDayLabel(dayKey, now),
        groups: [],
      };
      sections.push(section);
    }
    const group = section.groups[section.groups.length - 1];
    const key = metaKey(comment);
    const lastKey = group?.length ? metaKey(group[group.length - 1]) : null;
    if (group && lastKey === key) {
      group.push(comment);
    } else {
      section.groups.push([comment]);
    }
  }

  return sections;
}
