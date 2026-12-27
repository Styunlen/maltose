"use client";

import * as React from "react";
import { t } from "@/lib/i18n/discussion";
import { MessageGroup } from "@/components/ui/message";
import { buildChatSections, type FlatComment } from "@maltose/core/comment";
import { commentDateValue } from "@maltose/core/time";
import { cn } from "@/lib/utils";
import type { EditScope } from "@/stores/comment-ui-store";
import { ChatMessage } from "./ChatMessage";

/**
 * Shared comment discussion shell (ADR-0046).
 *
 * Used by the reply popup and paragraph-comment panels. The main timeline is
 * virtualized separately (`VirtualCommentList`), but both render the same
 * `ChatMessage` rows and the same per-surface CommentUiProvider actions.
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
  label = t("allDiscussion"),
  className,
}: CommentDiscussionProps) {
  const sorted = React.useMemo(
    () =>
      [...comments].sort((a, b) => commentDateValue(a) - commentDateValue(b)),
    [comments],
  );
  const sections = React.useMemo(() => buildChatSections(sorted), [sorted]);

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
              {group.map((comment, messageIndex) => (
                <ChatMessage
                  key={comment.id}
                  comment={comment}
                  scope={scope}
                  showAvatar={messageIndex === 0}
                  showHeader={messageIndex === 0}
                />
              ))}
            </MessageGroup>
          ))}
        </section>
      ))}
    </div>
  );
}
