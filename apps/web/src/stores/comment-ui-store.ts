import { atom } from "nanostores";
import { useStore } from "@nanostores/react";
import type { FlatComment } from "@/components/comment/types";

/**
 * Comment UI store (ADR-0046).
 *
 * One module, two independent slices:
 *  - editTargetStore: which comment is being edited and in which surface scope
 *    (mutual exclusion across the footer, reply popup and paragraph panel).
 *  - commentDiscussionStore: the reply-navigation stack shared by the two
 *    independent Astro islands (footer and paragraph panel).
 *
 * They are deliberately separate atoms: editing exists without a popup, and
 * popup navigation must not re-render every editing UI (or vice versa).
 */

export type EditScope = "main" | "popup" | "panel";

interface EditTarget {
  id: string;
  scope: EditScope;
}

// ── Editing slice ─────────────────────────────────────────────────────────

export const commentEditingStore = atom<EditTarget | null>(null);

export function startCommentEdit(id: string, scope: EditScope): void {
  commentEditingStore.set({ id, scope });
}

export function cancelCommentEdit(): void {
  commentEditingStore.set(null);
}

export function isCommentEditing(id: string, scope: EditScope): boolean {
  const target = commentEditingStore.get();
  return target !== null && target.id === id && target.scope === scope;
}

export function useCommentEditing(): {
  editingId: string | null;
  scope: EditScope | null;
  startEdit: (id: string, scope: EditScope) => void;
  cancelEdit: () => void;
  isEditing: (id: string, scope: EditScope) => boolean;
} {
  const target = useStore(commentEditingStore);
  return {
    editingId: target?.id ?? null,
    scope: target?.scope ?? null,
    startEdit: startCommentEdit,
    cancelEdit: cancelCommentEdit,
    isEditing: isCommentEditing,
  };
}

// ── Reply navigation slice ────────────────────────────────────────────────

export type CommentDiscussionSurface = "main" | "panel";

export interface CommentDiscussionLevel {
  parent: FlatComment;
  children: FlatComment[];
}

export interface CommentDiscussionState {
  /** Which surface opened the modal; only that surface renders it. */
  surface: CommentDiscussionSurface;
  stack: CommentDiscussionLevel[];
  /** Optional reply target restored after an OTP reload. */
  replyToId?: number | null;
  /** Latest comment map from the initiating surface (refresh/stack reads). */
  getCommentMap(): Map<number, FlatComment>;
}

export const commentDiscussionStore = atom<CommentDiscussionState | null>(
  null,
);

export function openCommentDiscussion(
  comment: FlatComment,
  surface: CommentDiscussionSurface,
  getCommentMap: () => Map<number, FlatComment>,
  options?: { replyToId?: number | null },
): void {
  const map = getCommentMap();
  const parent = map.get(comment.databaseId) ?? comment;
  commentDiscussionStore.set({
    surface,
    replyToId: options?.replyToId ?? null,
    stack: [
      {
        parent,
        children: parent.children ?? comment.children ?? [],
      },
    ],
    getCommentMap,
  });
}

export function enterCommentDiscussionLevel(comment: FlatComment): void {
  const state = commentDiscussionStore.get();
  if (!state) return;
  const parent =
    state.getCommentMap().get(comment.databaseId) ?? comment;
  commentDiscussionStore.set({
    ...state,
    stack: [
      ...state.stack,
      {
        parent,
        children: parent.children ?? comment.children ?? [],
      },
    ],
  });
}

export function truncateCommentDiscussionStack(depth: number): void {
  const state = commentDiscussionStore.get();
  if (!state) return;
  const nextLength = Math.min(
    Math.max(1, depth),
    state.stack.length,
  );
  commentDiscussionStore.set({
    ...state,
    stack: state.stack.slice(0, nextLength),
  });
}

export function closeCommentDiscussion(): void {
  commentDiscussionStore.set(null);
}

/** Rebuild each stack level from the surface's latest comment map. */
export function refreshCommentDiscussion(): void {
  const state = commentDiscussionStore.get();
  if (!state) return;
  const map = state.getCommentMap();
  commentDiscussionStore.set({
    ...state,
    stack: state.stack.map((level) => {
      const parent = map.get(level.parent.databaseId) ?? level.parent;
      return {
        parent,
        children: parent.children ?? level.children,
      };
    }),
  });
}
