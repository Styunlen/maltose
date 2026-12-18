"use client";

import * as React from "react";
import {
  closeCommentDiscussion,
  useCommentEditing,
  type EditScope,
} from "@/stores/comment-ui-store";
import { ChatBubble } from "./ChatBubble";
import type { FlatComment } from "@maltose/core/comment";
import { useCommentUi } from "./CommentUiContext";

/**
 * One chat message row. Shared by the popup `CommentDiscussion` and the
 * virtualized main timeline; viewer/edit state comes from the per-surface
 * CommentUiProvider, so both surfaces behave identically.
 */
export function ChatMessage({
  comment,
  showAvatar = true,
  showHeader = true,
  scope,
  highlighted = false,
}: {
  comment: FlatComment;
  showAvatar?: boolean;
  showHeader?: boolean;
  scope: EditScope;
  highlighted?: boolean;
}) {
  const ui = useCommentUi();
  const { isEditing } = useCommentEditing();

  const authorDbId = comment.author?.node?.databaseId;
  const isOwn =
    (ui.currentUserId != null && authorDbId === ui.currentUserId) ||
    (!!ui.currentUserEmail &&
      comment.author?.node?.email === ui.currentUserEmail);
  const isOwner =
    authorDbId != null && (ui.siteOwnerUserIds ?? []).includes(authorDbId);
  const currentUserIsOwner =
    ui.currentUserId != null &&
    (ui.siteOwnerUserIds ?? []).includes(ui.currentUserId);

  return (
    <ChatBubble
      comment={comment}
      showAvatar={showAvatar}
      showHeader={showHeader}
      highlighted={highlighted}
      historyPublicDefault={ui.historyPublicDefault}
      onOpenReplies={() => {
        // Each surface owns the action: main/panel fetch this comment's direct
        // replies before opening; the popup pushes the next discussion level
        // (also prefetching that level's replies via its provider).
        ui.openReplies(comment);
      }}
      onReply={() => {
        if (scope === "popup") {
          if (ui.startPopupReply) {
            ui.startPopupReply(comment);
            return;
          }
          closeCommentDiscussion();
          ui.startReply(comment);
        } else {
          ui.startReply(comment);
        }
      }}
      onMention={ui.onMention}
      onJumpToComment={ui.onJumpToComment}
      onOpenParent={ui.onOpenParent}
      onOpenRoot={ui.onOpenRoot}
      isOwn={isOwn}
      isOwner={isOwner}
      loggedIn={ui.currentUserId != null}
      isOrphan={
        !!comment.blockReference?.clientId &&
        !(ui.blockClientIds ?? []).includes(comment.blockReference.clientId)
      }
      canRebind={ui.currentUserId != null && authorDbId === ui.currentUserId}
      currentUserIsOwner={currentUserIsOwner}
      onRebind={ui.onRebind}
      onBlockRefClick={ui.onBlockRefClick}
      editing={isEditing(comment.id, scope)}
      onEdit={(id) => ui.onEditRequest(id, scope)}
      onEditSave={ui.onEditSave}
      onEditCancel={ui.onEditCancel}
      onDelete={(id) => {
        if (scope === "popup") closeCommentDiscussion();
        ui.onDelete(id);
      }}
    />
  );
}
