"use client";

import * as React from "react";
import type { FlatComment } from "./types";
import type { EditScope } from "@/stores/comment-ui-store";

/**
 * Per-surface comment UI context (not a global store). The footer section and
 * the paragraph panel each provide their own viewer data and action handlers;
 * portals (reply modal) keep the context. The cross-island reply stack lives in
 * `comment-ui-store` instead.
 */
export interface CommentUiValue {
  currentUserId?: number | null;
  currentUserEmail?: string;
  siteOwnerUserIds?: number[];
  blockClientIds?: string[];
  historyPublicDefault?: boolean;
  /** Main/panel: open this comment's reply list (root level). */
  openReplies: (comment: FlatComment) => void;
  /** Focus this surface's composer and start a reply. */
  startReply: (comment: FlatComment) => void;
  onMention: (targetId: string) => void;
  onEditRequest: (id: string, scope: EditScope) => void;
  onEditSave: (id: string, md: string) => void;
  onEditCancel: () => void;
  onDelete: (commentId: string) => void;
  onRebind: (comment: FlatComment) => void;
  onBlockRefClick: (clientId: string) => void;
}

const CommentUiContext = React.createContext<CommentUiValue | null>(null);

export function CommentUiProvider({
  value,
  children,
}: {
  value: CommentUiValue;
  children: React.ReactNode;
}) {
  return (
    <CommentUiContext.Provider value={value}>
      {children}
    </CommentUiContext.Provider>
  );
}

export function useCommentUi(): CommentUiValue {
  const value = React.useContext(CommentUiContext);
  if (!value) {
    throw new Error("useCommentUi must be used within CommentUiProvider");
  }
  return value;
}
