"use client";

import * as React from "react";
import { commentDateValue } from "@lib/time";
import { CommentComposer } from "@/components/comment/Composer";
import ConfirmDialog from "@/components/ConfirmDialog";
import ErrorBoundary from "@/components/ErrorBoundary";
import { CommentTooltipProvider } from "@/components/comment/CommentTooltipProvider";
import {
  useCommentEditing,
  startCommentEdit,
  cancelCommentEdit,
  type EditScope,
} from "@/stores/comment-ui-store";
import {
  buildCommentMap,
  type FlatComment,
} from "@/components/comment/types";
import CommentDiscussion from "@/components/comment/CommentDiscussion";
import { CommentUiProvider } from "@/components/comment/CommentUiContext";
import { ReplyPopupModal } from "@/components/comment/ReplyPopupModal";
import {
  closeCommentDiscussion,
  commentDiscussionStore,
  openCommentDiscussion,
  refreshCommentDiscussion,
} from "@/stores/comment-ui-store";
// Client-side markdown rendering for dynamic comment refresh
import { marked } from "marked";
import DOMPurify from "dompurify";
import { scrollToElement } from "@/lib/scroll";

interface Props {
  comments: any[];
  commentCount: number;
  commentStatus: string;
  postUri?: string;
  postDatabaseId?: number;
  user?: {
    sub: string;
    email?: string;
    name?: string;
    preferred_username?: string;
  } | null;
  currentUserId?: number | null;
  /** Blogger WP user ids (comma-separated env); any match gets the 博主 badge. */
  siteOwnerUserIds?: number[];
  /** All block clientIds in the article (ADR-0036 P3 orphan detection). */
  blockClientIds?: string[];
  /** Site-level default for comment edit-history visibility. */
  historyPublicDefault?: boolean;
}

/* ─── Main Component ─── */
export default function CommentSection({
  comments: rawComments,
  commentCount,
  commentStatus,
  postUri,
  postDatabaseId,
  user,
  currentUserId,
  siteOwnerUserIds,
  blockClientIds,
  historyPublicDefault = false,
}: Props) {
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const sectionRef = React.useRef<HTMLElement>(null);
  const [composerDocked, setComposerDocked] = React.useState(false);
  const [parentId, setParentId] = React.useState<number | null>(null);
  const [replyingTo, setReplyingTo] = React.useState<string | null>(null);
  // 待确认的编辑切换目标（当前有编辑态时点其他评论的编辑按钮 → 弹确认）
  const [pendingEdit, setPendingEdit] = React.useState<{
    id: string;
    scope: EditScope;
  } | null>(null);
  const { editingId } = useCommentEditing();
  const [localComments, setLocalComments] = React.useState(rawComments);
  // Live comment count, adjusted on add/delete so the badge matches the list.
  const [liveCount, setLiveCount] = React.useState(commentCount);
  const [deleteTarget, setDeleteTarget] = React.useState<string | null>(null);
  // ADR-0036 P3: comment currently being re-bound to a new paragraph.
  const [rebinding, setRebinding] = React.useState<FlatComment | null>(null);

  // ADR-0036 P3: enter "pick a paragraph" mode — every commentable block gets
  // a temporary .block-rebind-target highlight; clicking one re-anchors the
  // orphan comment and clears the mode.
  const startRebind = React.useCallback((comment: FlatComment) => {
    setRebinding(comment);
    document.querySelectorAll("[data-block-id]").forEach((el) => {
      el.classList.add("block-rebind-target");
    });
  }, []);

  const cancelRebind = React.useCallback(() => {
    setRebinding(null);
    document.querySelectorAll(".block-rebind-target").forEach((el) => {
      el.classList.remove("block-rebind-target");
    });
  }, []);

  React.useEffect(() => {
    if (!rebinding) return;
    const onClick = (e: MouseEvent) => {
      const host = (e.target as HTMLElement).closest("[data-block-id]");
      if (!host) return;
      const clientId = (host as HTMLElement).dataset.blockId;
      if (!clientId) return;
      const snippet = (host.textContent ?? "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 80);
      e.preventDefault();
      fetch("/api/comments/rebind", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commentDatabaseId: rebinding.databaseId,
          clientId,
          snippet,
        }),
      })
        .then((r) => r.json())
        .then((d) => {
          if (d.success) {
            setRebinding(null);
            document.querySelectorAll(".block-rebind-target").forEach((el) => {
              el.classList.remove("block-rebind-target");
            });
            window.dispatchEvent(new CustomEvent("maltose:comment-posted"));
          } else {
            console.error("Rebind failed:", d.error);
          }
        })
        .catch((err) => console.error("Rebind error:", err));
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [rebinding]);

  // Client-side markdown renderer (mirrors server-side renderCommentMd)
  const renderMd = React.useCallback((md: string) => {
    const raw = md
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>\s*<p>/gi, "\n\n")
      .replace(/<\/?p>/gi, "")
      .replace(/&gt;/g, ">")
      .replace(/&lt;/g, "<")
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#0?39;/g, "'")
      .replace(/&nbsp;/g, " ")
      .trim();
    return DOMPurify.sanitize(marked.parse(raw, { async: false }) as string, {
      ALLOWED_TAGS: [
        "p",
        "br",
        "b",
        "i",
        "em",
        "strong",
        "u",
        "s",
        "del",
        "ins",
        "a",
        "img",
        "code",
        "pre",
        "blockquote",
        "hr",
        "ul",
        "ol",
        "li",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
        "table",
        "thead",
        "tbody",
        "tr",
        "th",
        "td",
        "span",
        "div",
        "figure",
        "figcaption",
      ],
      ALLOWED_ATTR: [
        "href",
        "src",
        "alt",
        "title",
        "target",
        "rel",
        "class",
        "align",
      ],
      ALLOW_DATA_ATTR: false,
      ADD_ATTR: ["target"],
    });
  }, []);

  const wpUrl =
    (typeof import.meta !== "undefined" &&
      (import.meta as any).env?.WORDPRESS_API_URL?.replace("/graphql", "")) ||
    "https://styunlen.cn";
  const isOpen = commentStatus === "open";
  const commentMap = React.useMemo(
    () => buildCommentMap(localComments),
    [localComments],
  );
  const sorted = React.useMemo(
    () =>
      [...localComments]
        .sort((a, b) => commentDateValue(a) - commentDateValue(b))
        .map((c) => commentMap.get(c.databaseId))
        .filter(Boolean) as FlatComment[],
    [localComments, commentMap],
  );


  React.useEffect(() => {
    if (scrollRef.current)
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [sorted.length]);

  // Reset the global edit store on unmount so an in-progress edit never
  // leaks into the next page's comment section (see review #9).
  React.useEffect(() => {
    return () => cancelCommentEdit();
  }, []);

  // Mobile dock (ADR-0046): while the comment section is on screen, keep the
  // composer pinned above the Tabbar so a reply is always one tap away.
  React.useEffect(() => {
    const section = sectionRef.current;
    if (!section || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => setComposerDocked(entry.isIntersecting),
      { rootMargin: "0px 0px -15% 0px", threshold: 0 },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  // Do not leave a store-driven popup behind when ClientRouter swaps pages.
  React.useEffect(() => {
    return () => {
      if (commentDiscussionStore.get()?.surface === "main") {
        closeCommentDiscussion();
      }
    };
  }, []);

  // Keep an open reply modal in sync with local edits/refetches.
  React.useEffect(() => {
    if (commentDiscussionStore.get()?.surface === "main") {
      refreshCommentDiscussion();
    }
  }, [localComments]);

  // Paragraph-comment sync (ADR-0036 P3): a comment posted from the inline
  // paragraph panel dispatches `maltose:comment-posted`. Reload the comment
  // list so the footer section reflects it (the LruLink GetNodeByURI cache was
  // already invalidated by the create route).
  React.useEffect(() => {
    if (!postUri) return;
    const onPosted = () => {
      fetch(`/api/graphql-proxy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `query RefreshComments($uri: String!) {
            nodeByUri(uri: $uri) {
              ... on Post { comments(first: 100, where: { order: ASC }) { nodes { id databaseId parentId parentDatabaseId content author { node { name databaseId email url avatar { url size } } } date dateGmt agentPublic agent commentGeo { country province } blockReference { clientId snippet } } } }
              ... on Page { comments(first: 100, where: { order: ASC }) { nodes { id databaseId parentId parentDatabaseId content author { node { name databaseId email url avatar { url size } } } date dateGmt agentPublic agent commentGeo { country province } blockReference { clientId snippet } } } }
            }
          }`,
          variables: { uri: postUri },
        }),
      })
        .then((r) => r.json())
        .then((d) => {
          const nodes = d?.data?.nodeByUri?.comments?.nodes;
          if (Array.isArray(nodes)) {
            // Merge refresh: full field set (author/date/dateGmt/geo) so brand-new
            // comments posted from the paragraph popup render correctly.
            // Existing entries are overwritten wholesale; nothing is stripped.
            setLocalComments((prev) => {
              const byId = new Map(prev.map((c: any) => [c.databaseId, c]));
              for (const n of nodes) {
                const existing = byId.get(n.databaseId);
                byId.set(n.databaseId, {
                  ...existing,
                  ...n,
                  content: renderMd(n.content || ""),
                });
              }
              return [...byId.values()];
            });
          }
        })
        .catch(() => {});
    };
    window.addEventListener("maltose:comment-posted", onPosted);
    return () => window.removeEventListener("maltose:comment-posted", onPosted);
  }, [postUri]);

  // 请求进入编辑态。若已有其他评论处于编辑态（不同 id/scope），先弹确认
  // 丢弃草稿再切换，避免未保存的编辑被静默丢弃。
  const onEditRequest = React.useCallback(
    (id: string, nextScope: EditScope) => {
      if (editingId && editingId !== id) {
        setPendingEdit({ id, scope: nextScope });
        return;
      }
      startCommentEdit(id, nextScope);
      // 编辑框渲染在气泡下方，若不在可视区则平滑滚动到编辑框
      setTimeout(() => {
        const c = scrollRef.current;
        if (!c) return;
        const box = document.querySelector(".inline-edit-box");
        if (!box) return;
        const containerRect = c.getBoundingClientRect();
        const boxRect = box.getBoundingClientRect();
        const visible =
          boxRect.top >= containerRect.top &&
          boxRect.bottom <= containerRect.bottom;
        if (!visible) {
          box.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 150);
    },
    [editingId],
  );

  const startReply = React.useCallback((id, n) => {
    setParentId(id);
    setReplyingTo(n);
    // Scroll to editor
    setTimeout(() => {
      const editor = document.querySelector(".markdown-editor-wrapper");
      if (editor) scrollToElement(editor, { block: "center" });
    }, 100);
  }, []);

  const scrollTo = React.useCallback((id: string) => {
    const c = scrollRef.current;
    if (!c) return;
    const t = document.getElementById(id);
    if (!t) return;

    const containerRect = c.getBoundingClientRect();
    const viewportHeight = window.innerHeight;

    // 判断容器是否在视口中可见
    const isContainerInViewport =
      containerRect.bottom < viewportHeight && containerRect.top > 140; // container margin + header height

    if (!isContainerInViewport) {
      // 容器不在视口中 → 滚动整个页面让目标居中
      scrollToElement(t, { block: "center" });
    } else {
      // 容器已在视口中 → 只滚动容器让目标居中
      const targetRect = t.getBoundingClientRect();
      const relativeTop = targetRect.top - containerRect.top;
      const centerOffset =
        c.scrollTop +
        relativeTop -
        containerRect.height / 2 +
        targetRect.height / 2;
      c.scrollTo({ top: centerOffset, behavior: "smooth" });
    }

    t.classList.add("chat-highlight");
    setTimeout(() => t.classList.remove("chat-highlight"), 2000);
  }, []);

  const scrollToBlock = React.useCallback((clientId: string) => {
    const el = document.querySelector<HTMLElement>(
      `[data-block-id="${clientId}"]`,
    );
    if (!el) return;
    scrollToElement(el, { block: "center" });
    el.classList.add("block-ref-highlight");
    setTimeout(() => el.classList.remove("block-ref-highlight"), 2000);
  }, []);

  const openReplies = React.useCallback(
    (comment: FlatComment) => {
      const target = document.getElementById(
        `chat-comment-${comment.databaseId}`,
      );
      target?.classList.add("chat-highlight");
      if (target) {
        setTimeout(() => target.classList.remove("chat-highlight"), 2000);
      }
      openCommentDiscussion(comment, "main", () => commentMap);
    },
    [commentMap],
  );

  const handleEditSave = React.useCallback(
    (commentId: string, md: string) => {
      setLocalComments((prev) =>
        prev.map((cc: any) =>
          cc.id === commentId
            ? {
                ...cc,
                content: renderMd(md),
                editedAt: new Date().toISOString(),
              }
            : cc,
        ),
      );
      cancelCommentEdit();
    },
    [renderMd],
  );

  const handleStartReply = React.useCallback(
    (comment: FlatComment) => {
      cancelCommentEdit();
      startReply(comment.databaseId, comment.author.node.name);
    },
    [startReply],
  );

  const uiValue = React.useMemo(
    () => ({
      currentUserId,
      currentUserEmail: user?.email,
      siteOwnerUserIds,
      blockClientIds,
      historyPublicDefault,
      openReplies,
      startReply: handleStartReply,
      onMention: scrollTo,
      onEditRequest,
      onEditSave: handleEditSave,
      onEditCancel: cancelCommentEdit,
      onDelete: (commentId: string) => setDeleteTarget(commentId),
      onRebind: startRebind,
      onBlockRefClick: scrollToBlock,
    }),
    [
      currentUserId,
      user?.email,
      siteOwnerUserIds,
      blockClientIds,
      historyPublicDefault,
      openReplies,
      handleStartReply,
      scrollTo,
      onEditRequest,
      handleEditSave,
      startRebind,
      scrollToBlock,
    ],
  );

  return (
    <CommentTooltipProvider>
      <ErrorBoundary>
        <CommentUiProvider value={uiValue}>
          <section
            ref={sectionRef}
            id="comments-section"
            className="comments-section-global"
          style={{
            width: "100%",
            ...(rebinding
              ? { outline: "2px dashed var(--primary)", outlineOffset: "4px" }
              : {}),
            maxWidth: 800,
            margin: "5rem auto 0",
            padding: "1.5rem 1.25rem",
            background: "var(--card)",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
          }}
        >
          {rebinding && (
            <div
              className="chat-rebind-banner"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "0.75rem",
                marginBottom: "1rem",
                padding: "0.6rem 0.9rem",
                borderRadius: "calc(var(--radius) - 4px)",
                background:
                  "color-mix(in oklch, var(--primary) 12%, transparent)",
                border:
                  "1px solid color-mix(in oklch, var(--primary) 35%, transparent)",
              }}
            >
              <span style={{ fontSize: "0.85rem" }}>
                请点击正文中要绑定到的段落（虚线高亮处）
              </span>
              <button
                type="button"
                onClick={cancelRebind}
                style={{
                  border: "none",
                  background: "transparent",
                  color: "var(--muted-foreground)",
                  cursor: "pointer",
                  fontSize: "0.8rem",
                  textDecoration: "underline",
                }}
              >
                取消
              </button>
            </div>
          )}
          {/* Header */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: "1.25rem",
              paddingBottom: "0.75rem",
              borderBottom: "1px solid var(--border)",
            }}
          >
            <span
              style={{
                fontSize: "1rem",
                fontWeight: 700,
                color: "var(--foreground)",
              }}
            >
              💬 评论 ({liveCount})
            </span>
            <span style={{ fontSize: "1rem", opacity: 0.5 }} aria-hidden>
              ✿
            </span>
          </div>

          {/* List */}
          {sorted.length > 0 ? (
            <div
              ref={scrollRef}
              id="chat-scroll"
              data-lenis-prevent
              style={{
                maxHeight: 600,
                overflowY: "auto",
                scrollBehavior: "smooth",
              }}
            >
              <CommentDiscussion
                comments={sorted}
                scope="main"
                label="文章评论"
              />
            </div>
          ) : (
            <div style={{ textAlign: "center", padding: "2rem 1rem" }}>
              <p
                style={{
                  fontSize: "1rem",
                  fontWeight: 600,
                  color: "var(--muted-foreground)",
                }}
              >
                还没有评论呢 ~ 快来抢沙发吧 🛋️
              </p>
            </div>
          )}

          {/* ─── Comment Form ─── */}
          {isOpen && composerDocked && (
            <div className="comments-composer-spacer" aria-hidden="true" />
          )}
          <div
            className={`comments-composer-dock${
              isOpen && composerDocked ? " is-docked" : ""
            }`}
          >
            {isOpen ? (
              user ? (
                postDatabaseId != null && (
                  <CommentComposer
                    postDatabaseId={postDatabaseId}
                    parent={parentId}
                    replyTargetName={replyingTo}
                    onCancelReply={() => {
                      setParentId(null);
                      setReplyingTo(null);
                    }}
                    onPosted={() => {
                      setLiveCount((c) => c + 1);
                      setParentId(null);
                      setReplyingTo(null);
                    }}
                  />
                )
              ) : (
                <div style={{ textAlign: "center" }}>
                  <button
                    type="button"
                    onClick={() => {
                      const loginHref = `/login?redirect=${encodeURIComponent(window.location.pathname)}`;
                      window.location.href = loginHref;
                    }}
                    style={{
                      padding: "0.45rem 1.2rem",
                      fontSize: "0.85rem",
                      fontWeight: 700,
                      color: "#000",
                      background: "var(--primary)",
                      border: "none",
                      borderRadius: 9999,
                      cursor: "pointer",
                    }}
                  >
                    登录后评论
                  </button>
                </div>
              )
            ) : (
              <p
                style={{
                  textAlign: "center",
                  fontSize: "0.9rem",
                  fontWeight: 600,
                  color: "var(--muted-foreground)",
                }}
              >
                📕 评论已关闭
              </p>
            )}
          </div>

          {/* Store-driven reply discussion modal; only this surface renders it. */}
          <ReplyPopupModal surface="main" />

          {/* 编辑切换确认（主区/弹窗跨作用域丢弃草稿） */}
          <ConfirmDialog
            open={pendingEdit !== null}
            onOpenChange={(o) => {
              if (!o) setPendingEdit(null);
            }}
            title="丢弃未保存的编辑？"
            description="当前有一条评论正在编辑中。切换编辑目标将丢弃其未保存的内容。"
            confirmLabel="丢弃并切换"
            cancelLabel="取消"
            onConfirm={() => {
              if (!pendingEdit) return;
              const { id, scope } = pendingEdit;
              setPendingEdit(null);
              startCommentEdit(id, scope);
            }}
          />

          <ConfirmDialog
            open={deleteTarget !== null}
            onOpenChange={(o) => {
              if (!o) setDeleteTarget(null);
            }}
            title="删除评论"
            description="确定要删除此评论吗？删除后不可恢复。"
            confirmLabel="删除"
            cancelLabel="取消"
            onConfirm={async () => {
              if (!deleteTarget) return;
              const res = await fetch("/api/comments/delete", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ commentId: deleteTarget }),
              });
              if (res.ok) {
                setLocalComments((prev) =>
                  prev.filter((cc: any) => cc.id !== deleteTarget),
                );
                setLiveCount((c) => Math.max(0, c - 1));
              }
              setDeleteTarget(null);
            }}
          />
        </section>
        </CommentUiProvider>
      </ErrorBoundary>
    </CommentTooltipProvider>
  );
}
