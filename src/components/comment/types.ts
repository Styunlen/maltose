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
  /** Approved direct reply count (server field; fallback to loaded children). */
  replyCount?: number;
  /** Approved descendant count for the whole subtree (excluding self). */
  subtreeCount?: number;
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

/* ─── Comment counts (B + C-lite) ─── */

export interface CommentCountMaps {
  /** comment_id => approved direct child count */
  direct: Map<number, number>;
  /** comment_id => approved descendant count (excluding self) */
  subtree: Map<number, number>;
}

export function countMapsFromRows(
  rows: any[] | null | undefined,
): CommentCountMaps {
  const direct = new Map<number, number>();
  const subtree = new Map<number, number>();
  for (const row of rows ?? []) {
    const id = Number(row?.commentId);
    if (!Number.isFinite(id)) continue;
    direct.set(id, Number(row?.count) || 0);
    subtree.set(id, Number(row?.subtreeCount) || 0);
  }
  return { direct, subtree };
}

type CountNode = {
  databaseId: number;
  replyCount?: number;
  subtreeCount?: number;
};

/**
 * Freshly fetched nodes: keep the live per-comment field when present (B),
 * otherwise fall back to the snapshot maps.
 */
export function applyFetchedCounts<T extends CountNode>(
  nodes: T[],
  maps: CommentCountMaps,
): T[] {
  return nodes.map((node) => ({
    ...node,
    replyCount:
      node.replyCount ?? maps.direct.get(node.databaseId) ?? 0,
    subtreeCount:
      node.subtreeCount ?? maps.subtree.get(node.databaseId) ?? 0,
  }));
}

/**
 * After an explicit count refresh, the aggregate is authoritative for the
 * whole post: a comment missing from the list has 0 direct children /
 * descendants (e.g. its last reply was deleted).
 */
export function applyAuthoritativeCounts<T extends CountNode>(
  nodes: T[],
  maps: CommentCountMaps,
): T[] {
  return nodes.map((node) => ({
    ...node,
    replyCount: maps.direct.get(node.databaseId) ?? 0,
    subtreeCount: maps.subtree.get(node.databaseId) ?? 0,
  }));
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
    const embeddedParent = c.parent?.node;
    const embeddedParentName = embeddedParent?.author?.node?.name;
    const embeddedParentHtml = embeddedParent?.content;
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
      parentAuthorName: p
        ? nameMap.get(p) ?? embeddedParentName
        : undefined,
      parentDatabaseId: p,
      parentContent: p
        ? contentMap.get(p) ??
          (embeddedParentHtml ? toPlainText(embeddedParentHtml) : undefined)
        : undefined,
      parentRenderedHtml: p
        ? htmlMap.get(p) ?? embeddedParentHtml
        : undefined,
      replyCount: Number(c.replyCount) || 0,
      subtreeCount: Number(c.subtreeCount) || 0,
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

/* ─── Virtualized main timeline rows ─── */
export interface CommentChatDayRow {
  kind: "day";
  key: string;
  label: string;
  dayKey: string;
}

export interface CommentChatCommentRow {
  kind: "comment";
  key: string;
  comment: FlatComment;
  showAvatar: boolean;
  showHeader: boolean;
  dayKey: string;
  dayLabel: string;
}

export interface CommentChatSystemRow {
  kind: "system";
  key: string;
  text: string;
}

export type CommentChatRow =
  | CommentChatDayRow
  | CommentChatCommentRow
  | CommentChatSystemRow;

/**
 * Flatten `buildChatSections` into rows for the virtualizer: one day separator
 * row + one row per message. `showAvatar/showHeader` follow the existing
 * group-first rule, so virtualization does not change the chat grouping.
 */
export function buildCommentChatRows(
  sections: ChatDaySection[],
): CommentChatRow[] {
  const rows: CommentChatRow[] = [];
  for (const section of sections) {
    rows.push({
      kind: "day",
      key: `day-${section.dayKey}`,
      label: section.label,
      dayKey: section.dayKey,
    });
    for (const group of section.groups) {
      group.forEach((comment, messageIndex) => {
        rows.push({
          kind: "comment",
          key: comment.id,
          comment,
          showAvatar: messageIndex === 0,
          showHeader: messageIndex === 0,
          dayKey: section.dayKey,
          dayLabel: section.label,
        });
      });
    }
  }
  return rows;
}
