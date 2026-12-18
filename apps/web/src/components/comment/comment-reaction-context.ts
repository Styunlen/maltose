"use client";

import * as React from "react";
import type { ReactionSummary } from "@/api/shared/reactions";

export type CommentReactionSummaryMap = Record<number, ReactionSummary>;

const CommentReactionSummaryContext =
  React.createContext<CommentReactionSummaryMap | null>(null);

/**
 * Provides SSR public reaction summaries for the initially rendered comments.
 * Viewer `reacted` state is still fetched after hydration by ReactionBar.
 */
export const CommentReactionSummaryProvider =
  CommentReactionSummaryContext.Provider;

export function useCommentReactionSummary(
  commentId: number,
): ReactionSummary | null {
  const map = React.useContext(CommentReactionSummaryContext);
  if (!map || !Number.isFinite(commentId)) return null;
  return map[commentId] ?? null;
}
