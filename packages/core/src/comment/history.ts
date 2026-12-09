/**
 * Edit-history presentation model (web dialog + mini-program sheet).
 *
 * The API returns entries newest-first. The newest entry carries no stored
 * body: its content is the live comment (snapshots only retain past versions).
 * The oldest entry is the original version. Neither end can be deleted.
 */

export interface CommentHistoryEntryLike {
  id: string;
  time: number;
  initial: boolean;
  contentHtml: string | null;
}

export interface ResolvedHistoryEntry<T extends CommentHistoryEntryLike> {
  entry: T;
  /** Newest entry: renders the live comment body. */
  isCurrent: boolean;
  /** Oldest entry (the original snapshot). */
  isOriginal: boolean;
  /** Body to render; falls back to the live comment only for the newest. */
  html: string;
  /** Off-canvas snapshots are removable; the two ends are not. */
  deletable: boolean;
}

export function resolveHistoryEntries<T extends CommentHistoryEntryLike>(
  entries: T[],
  liveContent: string | null | undefined,
  canManage: boolean,
): ResolvedHistoryEntry<T>[] {
  const ordered = [...entries].sort(
    (a, b) => Number(b.time ?? 0) - Number(a.time ?? 0),
  );
  return ordered.map((entry, index) => {
    const isCurrent = index === 0;
    const isOriginal = index === ordered.length - 1;
    const html = isCurrent
      ? liveContent || entry.contentHtml || ""
      : entry.contentHtml || "";
    return {
      entry,
      isCurrent,
      isOriginal,
      html,
      deletable: canManage && !isCurrent && !isOriginal,
    };
  });
}
