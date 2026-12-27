"use client";

import * as React from "react";
import { t } from "@/lib/i18n/discussion";
import CommentAuthCard from "./CommentAuthCard";
import { CommentComposer } from "./Composer";
import type { CommentViewer } from "./MemberPanel";
import {
  rememberCommentAuthReturn,
  type CommentAuthRestore,
} from "@/lib/comment-auth-return";

/**
 * Shared composer/auth gate for every surface that accepts a comment.
 *
 * The message surface (main timeline / paragraph panel / reply popup) owns
 * pagination, layout and data; this gate owns the one state machine that must
 * stay identical everywhere:
 *
 *   comments closed -> closed notice
 *   guest           -> inline OTP join card
 *   logged in       -> CommentComposer
 *
 * Layout variants only adjust spacing / identity row; they never duplicate the
 * auth or submit behaviour.
 */
export interface CommentComposerGateProps {
  surface: "main" | "panel" | "popup";
  viewer?: CommentViewer | null;
  commentsOpen: boolean;
  postDatabaseId?: number;
  parent?: number | null;
  replyTargetName?: string | null;
  onCancelReply?: () => void;
  blockReference?: { clientId: string; snippet: string } | null;
  onPosted?: () => void;
  showIdentity?: boolean;
  identityName?: string;
  identityAvatarUrl?: string;
  firstComment?: boolean;
  leadingAction?: React.ReactNode;
  minHeight?: number;
  title?: string;
  joinCopy?: string;
  joinLabel?: string;
  closedLabel?: string;
  /** Surface-specific target restored after the OTP reload (Plan A). */
  restore: CommentAuthRestore;
}

export default function CommentComposerGate({
  surface,
  viewer,
  commentsOpen,
  postDatabaseId,
  parent,
  replyTargetName,
  onCancelReply,
  blockReference,
  onPosted,
  showIdentity = false,
  identityName,
  identityAvatarUrl,
  firstComment,
  leadingAction,
  minHeight,
  title,
  joinCopy,
  joinLabel,
  closedLabel,
  restore,
}: CommentComposerGateProps) {
  const isMain = surface === "main";
  const isLoggedIn = !!viewer;

  if (!commentsOpen) {
    return (
      <p
        className={`comment-composer-gate__closed comment-composer-gate__closed--${surface}`}
      >
        {closedLabel ||
          (isMain ? t("commentsClosed") : t("paragraphCommentsClosed"))}
      </p>
    );
  }

  if (!isLoggedIn) {
    const remember = () => rememberCommentAuthReturn(restore);
    return (
      <div
        className={`comment-composer-gate comment-composer-gate--${surface}${
          isMain ? " comments-composer-login" : ""
        }`}
      >
        {leadingAction}
        <CommentAuthCard
          title={title}
          joinCopy={joinCopy}
          joinLabel={joinLabel}
          compact={!isMain}
          onLogin={remember}
          onJoined={() => {
            remember();
            if (restore.surface === "main") {
              window.history.replaceState(null, "", "#comments-section");
            }
            window.location.reload();
          }}
        />
      </div>
    );
  }

  if (postDatabaseId == null) return null;

  return (
    <div className={`comment-composer-gate comment-composer-gate--${surface}`}>
      <CommentComposer
        postDatabaseId={postDatabaseId}
        parent={parent}
        replyTargetName={replyTargetName}
        onCancelReply={onCancelReply}
        blockReference={blockReference}
        onPosted={onPosted}
        variant={isMain ? "inline" : "panel"}
        minHeight={minHeight}
        leadingAction={leadingAction}
        showIdentity={showIdentity}
        identityName={identityName}
        identityAvatarUrl={identityAvatarUrl}
        firstComment={firstComment}
      />
    </div>
  );
}
