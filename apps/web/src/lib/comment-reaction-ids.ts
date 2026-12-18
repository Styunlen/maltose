/**
 * Collect comment databaseIds from SSR comment payloads (top-level + nested
 * `children` / `replies`) for batched public reaction summary SSR.
 */
export function collectCommentReactionIds(comments: unknown): number[] {
  const ids = new Set<number>();

  const visitList = (list: unknown) => {
    if (!Array.isArray(list)) return;
    for (const item of list) visitComment(item);
  };

  const visitComment = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const record = node as Record<string, unknown>;
    const id = Number(record.databaseId);
    if (Number.isInteger(id) && id > 0) ids.add(id);
    visitList(record.children);
    visitList(record.replies);
  };

  visitList(comments);
  return [...ids];
}
