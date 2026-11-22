"use client";

import * as React from "react";
import { MessageGroup } from "@/components/ui/message";
import { ChatBubble } from "./ChatBubble";
import { buildChatSections, type FlatComment } from "./types";
import { commentDateValue } from "@lib/time";
import { cn } from "@/lib/utils";
import {
  closeCommentDiscussion,
  enterCommentDiscussionLevel,
  useCommentEditing,
  type EditScope,
} from "@/stores/comment-ui-store";
import { useCommentUi } from "./CommentUiContext";

/**
 * Shared comment discussion shell (ADR-0046).
 *
 * A "discussion" is one root comment plus its replies — not an OS thread.
 * Presentation is fully local; viewer data and surface actions come from the
 * per-surface CommentUiProvider. Only the reply-stack navigation is global.
 */
export interface CommentDiscussionProps {
  comments: FlatComment[];
  scope: EditScope;
  label?: string;
  className?: string;
}

export default function CommentDiscussion({
  comments,
  scope,
  label = "评论讨论",
  className,
}: CommentDiscussionProps) {
  const ui = useCommentUi();
  const { isEditing } = useCommentEditing();
  const sorted = React.useMemo(
    () =>
      [...comments].sort((a, b) => commentDateValue(a) - commentDateValue(b)),
    [comments],
  );
  const sections = React.useMemo(
    () => buildChatSections(sorted),
    [sorted],
  );
  const currentUserIsOwner =
    ui.currentUserId != null &&
    (ui.siteOwnerUserIds ?? []).includes(ui.currentUserId);

  return (
    <div
      className={cn("comment-discussion", className)}
      role="list"
      aria-label={label}
    >
      {sections.map((section) => (
        <section key={section.dayKey} className="chat-day">
          <div className="chat-date-pill">{section.label}</div>
          {section.groups.map((group, groupIndex) => (
            <MessageGroup
              key={`${section.dayKey}-${groupIndex}`}
              role="listitem"
            >
              {group.map((comment, messageIndex) => {
                const authorDbId = comment.author?.node?.databaseId;
                const isOwn =
                  (ui.currentUserId != null &&
                    authorDbId === ui.currentUserId) ||
                  (!!ui.currentUserEmail &&
                    comment.author?.node?.email === ui.currentUserEmail);
                const isOwner =
                  authorDbId != null &&
                  (ui.siteOwnerUserIds ?? []).includes(authorDbId);
                return (
                  <ChatBubble
                    key={comment.id}
                    comment={comment}
                    showAvatar={messageIndex === 0}
                    showHeader={messageIndex === 0}
                    historyPublicDefault={ui.historyPublicDefault}
                    onOpenReplies={() => {
                      if (scope === "popup") {
                        enterCommentDiscussionLevel(comment);
                      } else {
                        ui.openReplies(comment);
                      }
                    }}
                    onReply={() => {
                      if (scope === "popup") {
                        closeCommentDiscussion();
                        ui.startReply(comment);
                      } else {
                        ui.startReply(comment);
                      }
                    }}
                    onMention={ui.onMention}
                    isOwn={isOwn}
                    isOwner={isOwner}
                    isOrphan={
                      !!comment.blockReference?.clientId &&
                      !(ui.blockClientIds ?? []).includes(
                        comment.blockReference.clientId,
                      )
                    }
                    canRebind={
                      ui.currentUserId != null &&
                      authorDbId === ui.currentUserId
                    }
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
              })}
            </MessageGroup>
          ))}
        </section>
      ))}
    </div>
  );
}
