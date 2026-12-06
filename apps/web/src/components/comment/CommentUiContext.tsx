"use client";

import * as React from "react";
import type { FlatComment } from "@maltose/core/comment";
import type { EditScope } from "@/stores/comment-ui-store";
import type { CommentViewer } from "./MemberPanel";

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
  /** Logged-in viewer identity for the shared composer/auth gate. */
  viewer?: CommentViewer | null;
  /** Composer context used by the reply popup (it is rendered by a surface). */
  postDatabaseId?: number;
  commentsOpen?: boolean;
  groupTitle?: string;
  groupJoinCopy?: string;
  groupJoinLabel?: string;
  /** Anchor block of the discussion, for popup login restore. */
  blockClientId?: string;
  /** Popup-local reply target (set by the bubble reply action). */
  startPopupReply?: (comment: FlatComment) => void;
  historyPublicDefault?: boolean;
  /**
   * Open this comment's reply list. Main/panel fetch the first page of direct
   * replies then open the popup; the popup pushes the next discussion level.
   */
  openReplies: (comment: FlatComment) => void;
  /** Fetch this comment's direct replies (one page; cached by the surface). */
  loadReplies?: (commentId: number) => Promise<void>;
  /** Continue with the next direct-reply page (popup "加载更多回复"). */
  loadMoreReplies?: (commentId: number) => Promise<void>;
  /** Load a whole discussion subtree (popup "展开全部讨论"). */
  loadSubtree?: (
    rootId: number,
    cap: number,
  ) => Promise<{ complete: boolean; loaded: number }>;
  /** Whether the surface still has another direct-reply page for this parent. */
  hasMoreReplies?: (commentId: number) => boolean;
  /** Focus this surface's composer and start a reply. */
  startReply: (comment: FlatComment) => void;
  onMention: (targetId: string) => void;
  /** Group-chat message menu (ADR-0050/0051): jump/scroll to this comment. */
  onJumpToComment?: (databaseId: number) => void;
  /**
   * Group-chat message menu: receives the current comment id; the surface
   * resolves that comment's parent and opens the parent as the popup root.
   */
  onOpenParent?: (databaseId: number) => void;
  /** Receives the current comment id; opens the root of its thread. */
  onOpenRoot?: (databaseId: number) => void;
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
