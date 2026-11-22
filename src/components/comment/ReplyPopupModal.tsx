"use client";

import * as React from "react";
import { useStore } from "@nanostores/react";
import {
  useCommentEditing,
  cancelCommentEdit,
} from "@/stores/comment-ui-store";
import {
  commentDiscussionStore,
  closeCommentDiscussion,
  truncateCommentDiscussionStack,
  type CommentDiscussionSurface,
} from "@/stores/comment-ui-store";
import ConfirmDialog from "@/components/ConfirmDialog";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import CommentDiscussion from "./CommentDiscussion";
import { useCommentUi } from "./CommentUiContext";

/* ─── Reply Popup Modal (store-driven) ─── */
export function ReplyPopupModal({
  surface,
}: {
  surface: CommentDiscussionSurface;
}) {
  const state = useStore(commentDiscussionStore);
  const ui = useCommentUi();
  const { editingId, scope, isEditing } = useCommentEditing();
  const [pendingClose, setPendingClose] = React.useState(false);

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const current = commentDiscussionStore.get();
      if (!current || current.surface !== surface) return;
      if (scope === "popup" && editingId) {
        setPendingClose(true);
        return;
      }
      closeCommentDiscussion();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [surface, scope, editingId]);

  if (!state || state.surface !== surface) return null;

  const { stack } = state;
  const current = stack[stack.length - 1];

  const requestClose = () => {
    if (scope === "popup" && editingId) {
      setPendingClose(true);
      return;
    }
    closeCommentDiscussion();
  };

  const discardAndClose = () => {
    setPendingClose(false);
    cancelCommentEdit();
    closeCommentDiscussion();
  };

  return (
    <>
      <div
        className="reply-popup"
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 9999,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          pointerEvents: "auto",
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "rgba(0,0,0,0.4)",
            backdropFilter: "blur(4px)",
          }}
          onClick={requestClose}
        />
        <div
          style={{
            position: "relative",
            width: "90%",
            maxWidth: 520,
            maxHeight: "70vh",
            background: "var(--card)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
            boxShadow: "0 20px 60px rgba(0,0,0,0.15)",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "0.75rem 1rem",
              borderBottom: "1px solid var(--border)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.4rem",
                flexWrap: "wrap",
              }}
            >
              <span style={{ fontSize: "0.95rem", fontWeight: 700 }}>
                回复
              </span>
              {stack.map((level, index) => (
                <span
                  key={`${level.parent.databaseId}-${index}`}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.3rem",
                  }}
                >
                  <span style={{ color: "var(--muted-foreground)" }}>/</span>
                  {index < stack.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => truncateCommentDiscussionStack(index + 1)}
                      style={{
                        border: "none",
                        background: "transparent",
                        cursor: "pointer",
                        fontSize: "0.8rem",
                        fontWeight: 600,
                        color: "var(--primary)",
                        padding: 0,
                      }}
                    >
                      {level.parent?.author?.node?.name || "回复"}
                    </button>
                  ) : (
                    <span
                      style={{
                        fontSize: "0.8rem",
                        fontWeight: 600,
                        color: "var(--muted-foreground)",
                      }}
                    >
                      {level.parent?.author?.node?.name || "回复"}
                    </span>
                  )}
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={requestClose}
              aria-label="关闭"
              style={{
                width: 28,
                height: 28,
                border: "none",
                background: "var(--muted)",
                borderRadius: "50%",
                fontSize: "0.85rem",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--muted-foreground)",
              }}
            >
              ✕
            </button>
          </div>
          <div
            data-lenis-prevent
            style={{ flex: 1, overflowY: "auto", padding: "0.75rem 1rem" }}
          >
            {current.parent?.databaseId && (
              <div
                className="reply-popup-context"
                style={{
                  display: "flex",
                  gap: "0.6rem",
                  padding: "0.6rem 0.75rem",
                  marginBottom: "0.75rem",
                  background: "var(--muted)",
                  borderLeft: "3px solid var(--primary)",
                  borderRadius: "calc(var(--radius) - 2px)",
                }}
              >
                <Avatar style={{ width: 24, height: 24, flexShrink: 0 }}>
                  {current.parent.author?.node?.avatar?.url && (
                    <AvatarImage
                      src={current.parent.author.node.avatar.url}
                      alt={current.parent.author.node.name}
                    />
                  )}
                  <AvatarFallback>
                    {current.parent.author?.node?.name
                      ?.charAt(0)
                      ?.toUpperCase() || "?"}
                  </AvatarFallback>
                </Avatar>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontSize: "0.75rem",
                      fontWeight: 700,
                      color: "var(--muted-foreground)",
                      marginBottom: "0.2rem",
                    }}
                  >
                    回复 {current.parent.author?.node?.name || "匿名"}
                  </div>
                  <div
                    className="chat-content cherry-markdown"
                    style={{
                      fontSize: "0.82rem",
                      lineHeight: 1.5,
                      color: "var(--muted-foreground)",
                      wordBreak: "break-word",
                      display: "-webkit-box",
                      WebkitLineClamp: 3,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                    }}
                  >
                    {current.parent.parentAuthorName &&
                      current.parent.parentDatabaseId && (
                        <span className="chat-parent-mention">
                          @{current.parent.parentAuthorName}
                        </span>
                      )}
                    <span
                      dangerouslySetInnerHTML={{
                        __html: current.parent.content,
                      }}
                    />
                  </div>
                </div>
              </div>
            )}
            {current.children.length === 0 ? (
              <p
                style={{
                  textAlign: "center",
                  color: "var(--muted-foreground)",
                  padding: "1rem",
                }}
              >
                暂无回复
              </p>
            ) : (
              <CommentDiscussion
                comments={current.children}
                scope="popup"
                label="子回复"
              />
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={pendingClose}
        onOpenChange={(open) => {
          if (!open) setPendingClose(false);
        }}
        title="关闭弹窗？"
        description="当前有正在编辑的回复，关闭弹窗将丢弃未保存的内容。"
        confirmLabel="关闭并丢弃"
        cancelLabel="取消"
        onConfirm={discardAndClose}
      />
    </>
  );
}
