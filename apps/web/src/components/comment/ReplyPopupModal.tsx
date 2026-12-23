"use client";

import * as React from "react";
import { t } from "@/lib/i18n/discussion";
import { useStore } from "@nanostores/react";
import {
  useCommentEditing,
  cancelCommentEdit,
} from "@/stores/comment-ui-store";
import {
  commentDiscussionStore,
  closeCommentDiscussion,
  enterCommentDiscussionLevel,
  refreshCommentDiscussion,
  truncateCommentDiscussionStack,
  type CommentDiscussionSurface,
} from "@/stores/comment-ui-store";
import ConfirmDialog from "@/components/ConfirmDialog";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import {
  VirtualCommentList,
} from "./VirtualCommentList";
import CommentComposerGate from "./CommentComposerGate";
import { CommentUiProvider, useCommentUi } from "./CommentUiContext";
import { commentDateValue } from "@maltose/core/time";
import type { FlatComment } from "@maltose/core/comment";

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
  const [replyTarget, setReplyTarget] = React.useState<FlatComment | null>(null);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [flat, setFlat] = React.useState(false);
  const [flatCap, setFlatCap] = React.useState(300);
  const [flatVersion, setFlatVersion] = React.useState(0);
  const [truncated, setTruncated] = React.useState(false);
  const [expanding, setExpanding] = React.useState(false);
  const [expandError, setExpandError] = React.useState<string | null>(null);
  const [flatFocus, setFlatFocus] = React.useState<{
    databaseId: number;
    token: number;
  } | null>(null);
  const restoredReplyRef = React.useRef<number | null>(null);
  const [scrollElement, setScrollElement] = React.useState<HTMLDivElement | null>(
    null,
  );
  const setScrollNode = React.useCallback((node: HTMLDivElement | null) => {
    setScrollElement(node);
  }, []);

  const current =
    state && state.surface === surface
      ? state.stack[state.stack.length - 1]
      : null;

  const threadRoot = state?.stack[0]?.parent ?? null;

  // Default view: exactly one level — the direct replies of the current parent.
  const levelReplies = React.useMemo(() => {
    if (!state || !current) return [] as FlatComment[];
    const map = state.getCommentMap();
    const parent = map.get(current.parent.databaseId) ?? current.parent;
    return [...(parent.children ?? [])].sort(
      (a, b) => commentDateValue(a) - commentDateValue(b),
    );
  }, [state, current]);

  // Expanded view: every loaded descendant of the thread root.
  const flatReplies = React.useMemo(() => {
    if (!state || !threadRoot) return [] as FlatComment[];
    const map = state.getCommentMap();
    const out: FlatComment[] = [];
    const seen = new Set<number>();
    const walk = (parentId: number) => {
      for (const child of map.get(parentId)?.children ?? []) {
        if (seen.has(child.databaseId)) continue;
        seen.add(child.databaseId);
        out.push(child);
        walk(child.databaseId);
      }
    };
    walk(threadRoot.databaseId);
    return out.sort((a, b) => commentDateValue(a) - commentDateValue(b));
  }, [state, threadRoot, flatVersion]);

  const replies = flat ? flatReplies : levelReplies;

  React.useEffect(() => {
    setReplyTarget(null);
    setFlat(false);
    setFlatCap(300);
    setTruncated(false);
    setExpanding(false);
    setExpandError(null);
    setFlatFocus(null);
  }, [current?.parent.databaseId]);

  const runExpand = React.useCallback(
    async (nextCap: number) => {
      if (!threadRoot || !ui.loadSubtree) return;
      setExpanding(true);
      setExpandError(null);
      try {
        const result = await ui.loadSubtree(threadRoot.databaseId, nextCap);
        setFlatCap(nextCap);
        setTruncated(!result.complete);
        setFlat(true);
        setFlatVersion((value) => value + 1);
        if (
          current &&
          current.parent.databaseId !== threadRoot.databaseId
        ) {
          setFlatFocus({
            databaseId: current.parent.databaseId,
            token: Date.now(),
          });
        }
      } catch (err) {
        console.error("Expand discussion failed:", err);
        setExpandError(t("expandFailed"));
      } finally {
        setExpanding(false);
      }
    },
    [threadRoot, ui, current],
  );

  const collapseFlat = React.useCallback(() => {
    setFlat(false);
    setTruncated(false);
    setFlatCap(300);
    setFlatFocus(null);
  }, []);

  React.useEffect(() => {
    const targetId = state?.replyToId;
    if (!state || targetId == null) return;
    if (restoredReplyRef.current === targetId) return;
    const comment = state.getCommentMap().get(targetId);
    if (comment) {
      restoredReplyRef.current = targetId;
      setReplyTarget(comment);
    }
  }, [state]);

  React.useEffect(() => {
    if (!state) restoredReplyRef.current = null;
  }, [state]);

  const popupUi = React.useMemo(
    () => ({
      ...ui,
      startPopupReply: (comment: FlatComment) => setReplyTarget(comment),
      // Deeper level: prefetch that comment's direct replies, then push the
      // level using the surface's latest map (never the stale render copy).
      openReplies: async (comment: FlatComment) => {
        setFlat(false);
        if (ui.loadReplies) await ui.loadReplies(comment.databaseId);
        const latest =
          commentDiscussionStore
            .get()
            ?.getCommentMap()
            .get(comment.databaseId) ?? comment;
        enterCommentDiscussionLevel(latest);
      },
    }),
    [ui],
  );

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

  if (!state || !current) return null;

  const { stack } = state;
  const rootSubtreeCount = threadRoot?.subtreeCount ?? 0;
  const rootDirectCount = threadRoot?.children?.length ?? 0;
  const canExpand = Boolean(
    ui.loadSubtree &&
      threadRoot &&
      (rootSubtreeCount > rootDirectCount ||
        (!rootSubtreeCount && rootDirectCount > 0)),
  );
  const expandLabel = flat
    ? t("collapseReplies")
    : expanding
      ? t("expanding")
      : rootSubtreeCount > 0
        ? t("expandDiscussionCount", { count: rootSubtreeCount })
        : t("expandDiscussion");
  const toggleExpand = () => {
    if (flat) {
      collapseFlat();
      return;
    }
    void runExpand(300);
  };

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
                {t("replies")}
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
                      {level.parent?.author?.node?.name || t("replies")}
                    </button>
                  ) : (
                    <span
                      style={{
                        fontSize: "0.8rem",
                        fontWeight: 600,
                        color: "var(--muted-foreground)",
                      }}
                    >
                      {level.parent?.author?.node?.name || t("replies")}
                    </span>
                  )}
                </span>
              ))}
              {(canExpand || flat) && (
                <button
                  type="button"
                  onClick={toggleExpand}
                  disabled={expanding}
                  style={{
                    border: "1px solid var(--border)",
                    background: "var(--muted)",
                    borderRadius: 999,
                    padding: "0.15rem 0.55rem",
                    fontSize: "0.7rem",
                    fontWeight: 600,
                    cursor: expanding ? "wait" : "pointer",
                    color: "var(--primary)",
                  }}
                >
                  {expandLabel}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={requestClose}
              aria-label={t("close")}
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
          <div style={{ flexShrink: 0, padding: "0.75rem 1rem 0" }}>
            {current.parent?.databaseId && (
              <div
                className="reply-popup-context"
                style={{
                  display: "flex",
                  gap: "0.6rem",
                  padding: "0.6rem 0.75rem",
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
                    {t("replyTo", { name: current.parent.author?.node?.name || t("anonymous") })}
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
          </div>
          <div
            ref={setScrollNode}
            data-lenis-prevent
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: "auto",
              padding: "0.75rem 1rem",
            }}
          >
            {expandError && (
              <p
                style={{
                  textAlign: "center",
                  color: "var(--destructive)",
                  fontSize: "0.75rem",
                  padding: "0.25rem 0 0.5rem",
                }}
              >
                {expandError}
              </p>
            )}
            {replies.length === 0 ? (
              <p
                style={{
                  textAlign: "center",
                  color: "var(--muted-foreground)",
                  padding: "1rem",
                }}
              >
                {t("noReplies")}
              </p>
            ) : (
              scrollElement && (
                <CommentUiProvider value={popupUi}>
                  <VirtualCommentList
                    key={
                      flat
                        ? `flat-${threadRoot?.databaseId ?? 0}`
                        : current.parent.databaseId
                    }
                    variant="popup"
                    initialScroll={flat ? "top" : "bottom"}
                    comments={replies}
                    scrollElement={scrollElement}
                    focusRequest={flat ? flatFocus : undefined}
                    label={flat ? t("allDiscussion") : t("childReplies")}
                  />
                  {flat && truncated && (
                    <div style={{ padding: "0.75rem 0", textAlign: "center" }}>
                      <button
                        type="button"
                        disabled={expanding}
                        onClick={() => void runExpand(flatCap + 300)}
                        style={{
                          border: "1px solid var(--border)",
                          background: "var(--muted)",
                          borderRadius: 999,
                          padding: "0.35rem 0.9rem",
                          fontSize: "0.78rem",
                          fontWeight: 600,
                          cursor: expanding ? "wait" : "pointer",
                          color: "var(--muted-foreground)",
                        }}
                      >
                        {expanding ? t("expanding") : t("continueExpand")}
                      </button>
                    </div>
                  )}
                  {!flat && ui.hasMoreReplies?.(current.parent.databaseId) && (
                    <div style={{ padding: "0.75rem 0", textAlign: "center" }}>
                      <button
                        type="button"
                        disabled={loadingMore}
                        onClick={async () => {
                          if (loadingMore) return;
                          setLoadingMore(true);
                          try {
                            await ui.loadMoreReplies?.(
                              current.parent.databaseId,
                            );
                            refreshCommentDiscussion();
                          } finally {
                            setLoadingMore(false);
                          }
                        }}
                        style={{
                          border: "1px solid var(--border)",
                          background: "var(--muted)",
                          borderRadius: 999,
                          padding: "0.35rem 0.9rem",
                          fontSize: "0.78rem",
                          fontWeight: 600,
                          cursor: loadingMore ? "wait" : "pointer",
                          color: "var(--muted-foreground)",
                        }}
                      >
                        {loadingMore ? t("loading") : t("loadMoreReplies")}
                      </button>
                    </div>
                  )}
                </CommentUiProvider>
              )
            )}
          </div>
          <div
            style={{
              flexShrink: 0,
              borderTop: "1px solid var(--border)",
              padding: "0.75rem 1rem",
            }}
          >
            <CommentComposerGate
              surface="popup"
              viewer={ui.viewer}
              commentsOpen={ui.commentsOpen ?? true}
              postDatabaseId={ui.postDatabaseId}
              parent={replyTarget?.databaseId ?? current.parent.databaseId}
              replyTargetName={replyTarget?.author?.node?.name ?? null}
              onCancelReply={() => setReplyTarget(null)}
              blockReference={
                replyTarget?.blockReference ?? current.parent.blockReference
              }
              onPosted={() => {
                const target = replyTarget;
                setReplyTarget(null);
                if (target) {
                  void popupUi.openReplies(target);
                }
              }}
              showIdentity={false}
              minHeight={100}
              title={ui.groupTitle}
              joinCopy={ui.groupJoinCopy}
              joinLabel={ui.groupJoinLabel}
              closedLabel={t("commentsClosed")}
              restore={{
                surface: "popup",
                originSurface: state.surface,
                commentId: current.parent.databaseId,
                blockId:
                  state.surface === "panel" ? ui.blockClientId : undefined,
                parentId: replyTarget?.databaseId ?? null,
                replyTargetName: replyTarget?.author?.node?.name ?? null,
              }}
            />
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={pendingClose}
        onOpenChange={(open) => {
          if (!open) setPendingClose(false);
        }}
        title={t("closePopupTitle")}
        description={t("closePopupDescription")}
        confirmLabel={t("closeAndDiscard")}
        cancelLabel={t("cancel")}
        onConfirm={discardAndClose}
      />
    </>
  );
}
