"use client";

import * as React from "react";
import MarkdownEditor from "@/components/MarkdownEditor";
import type { MarkdownEditorHandle } from "@/components/MarkdownEditor";
import { MessageSquare } from "lucide-react";
import { t } from "@/lib/i18n/discussion";
import { createComment } from "@/api/web/comments";

/* ─── Comment Composer (shared) ───
 * Unified "new/reply comment" interaction for both the footer CommentSection
 * and the paragraph comment popup (ADR-0036 P3): a Cherry markdown editor +
 * submit button + reply-state banner + inline error display.
 *
 * Group-chat (群聊) copy: pass `firstComment` (是否本篇首次发言) plus
 * `showIdentity` / `identityName` / `identityAvatarUrl` to switch the submit
 * label ("加入群聊" / "发送" / "回复"), placeholder and identity row. The
 * paragraph panel (`variant="panel"`) keeps its own compact copy.
 */
export interface CommentComposerProps {
  postDatabaseId: number;
  /** Reply target parentId; when set the submit button reads "提交回复". */
  parent?: number | null;
  /** When set, shows the "回复 @name" banner above the editor. */
  replyTargetName?: string | null;
  /** Clears the parent/reply state (called when the banner's cancel is hit). */
  onCancelReply?: () => void;
  /** Paragraph anchor (popup only). */
  blockReference?: { clientId: string; snippet: string } | null;
  /** Called after a successful submit (after the editor is cleared). */
  onPosted?: () => void;
  placeholder?: string;
  minHeight?: number;
  /** Optional leading action rendered in the action row (e.g. return to reading). */
  leadingAction?: React.ReactNode;
  /** "panel" tweaks the spacing for the floating paragraph panel. */
  variant?: "inline" | "panel";
  /** 身份行：显示「以 {name} 的身份发言」（群聊底部用，panel 隐藏）。 */
  identityName?: string;
  identityAvatarUrl?: string;
  showIdentity?: boolean;
  /** 本篇是否首次发言（未评论）：占位「不进来吐槽两句？」、按钮「加入群聊」。 */
  firstComment?: boolean;
}

export function CommentComposer({
  postDatabaseId,
  parent,
  replyTargetName,
  onCancelReply,
  blockReference,
  onPosted,
  placeholder,
  minHeight,
  leadingAction,
  variant = "inline",
  identityName,
  identityAvatarUrl,
  showIdentity,
  firstComment,
}: CommentComposerProps) {
  const editorRef = React.useRef<MarkdownEditorHandle>(null);
  const editorWrapRef = React.useRef<HTMLDivElement>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState("");
  const [editorEmpty, setEditorEmpty] = React.useState(true);
  const [phTop, setPhTop] = React.useState(44);
  const [phLeft, setPhLeft] = React.useState(14);

  const isPanel = variant === "panel";
  const groupChat = firstComment !== undefined;
  const showIdentityRow =
    !isPanel && showIdentity === true && !!identityName;

  const effectivePlaceholder =
    placeholder ??
    (isPanel
      ? undefined
      : firstComment === true
        ? t("joinPrompt")
        : firstComment === false
          ? t("continueChat")
          : undefined);

  const submitLabel = submitting
    ? groupChat
      ? t("sending")
      : t("submitting")
    : parent
      ? groupChat
        ? t("replies")
        : t("submitReply")
      : groupChat
        ? firstComment
          ? t("joinGroup")
          : t("send")
        : t("submitComment");

  // 跟踪 Cherry 编辑器是否为空（用于显示占位）；Cherry 的 CodeMirror 会冒泡
  // `input` 事件，据此读 getMarkdown 判断。
  React.useEffect(() => {
    const el = editorWrapRef.current;
    if (!el) return;
    const onInput = () => {
      setEditorEmpty(!(editorRef.current?.getMarkdown?.()?.trim()));
    };
    el.addEventListener("input", onInput);
    return () => el.removeEventListener("input", onInput);
  }, []);

  // 占位 overlay 对齐到 CodeMirror 内容区（在工具栏下方），Cherry 异步挂载后
  // 用 MutationObserver 重新测量，避免硬编码工具栏高度。
  React.useLayoutEffect(() => {
    const el = editorWrapRef.current;
    if (!el) return;
    const measure = () => {
      const cm = el.querySelector<HTMLElement>(".cm-content");
      if (!cm) return;
      const er = el.getBoundingClientRect();
      const cr = cm.getBoundingClientRect();
      setPhTop(cr.top - er.top + 10);
      setPhLeft(cr.left - er.left + 14);
    };
    measure();
    const mo = new MutationObserver(measure);
    mo.observe(el, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = editorRef.current?.getMarkdown?.()?.trim() || "";
    if (!content || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const data = await createComment({
        postDatabaseId,
        content,
        parent: parent || undefined,
        blockReference: blockReference || undefined,
        userAgent: navigator.userAgent,
      });
      if (data?.error) {
        setError(data.error || t("submitFailed"));
        return;
      }
      editorRef.current?.setMarkdown("");
      setEditorEmpty(true);
      // Both CommentSection and ParagraphComments listen for this to refresh.
      // The detail lets comments SSE dedupe the author's own comment event.
      const createdId = Number(data?.comment?.databaseId ?? 0);
      window.dispatchEvent(
        new CustomEvent("maltose:comment-posted", {
          detail: createdId > 0 ? { commentId: createdId } : undefined,
        }),
      );
      onPosted?.();
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : t("submitFailed"),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      className={
        variant === "panel"
          ? "comment-composer comment-composer--panel"
          : "comment-composer"
      }
      onSubmit={submit}
    >
      {replyTargetName && (
        <div className="comment-composer__replybar">
          <MessageSquare className="comment-composer__replybar-icon" />
          <span className="comment-composer__replybar-text">
            {t("replyTo", { name: `@${replyTargetName}` })}
          </span>
          <button
            type="button"
            className="comment-composer__replybar-cancel"
            onClick={onCancelReply}
          >
            {t("cancelReply")}
          </button>
        </div>
      )}

      {showIdentityRow && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "0.45rem",
            fontSize: "0.78rem",
            color: "var(--muted-foreground)",
          }}
        >
          {identityAvatarUrl ? (
            <img
              src={identityAvatarUrl}
              alt=""
              aria-hidden="true"
              style={{
                width: 24,
                height: 24,
                borderRadius: 9999,
                objectFit: "cover",
                flexShrink: 0,
                background: "var(--muted)",
              }}
            />
          ) : (
            <span
              aria-hidden="true"
              style={{
                width: 24,
                height: 24,
                borderRadius: 9999,
                flexShrink: 0,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                background:
                  "color-mix(in oklch, var(--primary) 30%, var(--muted))",
                color: "var(--foreground)",
                fontSize: "0.7rem",
                fontWeight: 700,
              }}
            >
              {identityName?.charAt(0)}
            </span>
          )}
          <span>
            <b style={{ color: "var(--foreground)", fontWeight: 700 }}>
              {t("identity", { name: identityName ?? "" })}
            </b>
          </span>
          <a
            href="/user/profile"
            style={{
              marginLeft: "auto",
              color: "var(--muted-foreground)",
              textDecoration: "underline",
              fontSize: "0.72rem",
              flexShrink: 0,
            }}
          >
            {t("change")}
          </a>
        </div>
      )}

      <div ref={editorWrapRef} style={{ position: "relative" }}>
        <MarkdownEditor
          ref={editorRef}
          disabled={submitting}
          minHeight={minHeight ?? (variant === "panel" ? 120 : 160)}
        />
        {effectivePlaceholder && editorEmpty && !submitting && (
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              top: phTop,
              left: phLeft,
              pointerEvents: "none",
              userSelect: "none",
              color: "var(--muted-foreground)",
              fontSize: "0.85rem",
              opacity: 0.8,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              maxWidth: "calc(100% - 28px)",
            }}
          >
            {effectivePlaceholder}
          </span>
        )}
      </div>

      {error && <p className="comment-composer-error">{error}</p>}
      <div className="comment-composer__actions">
        <span className="comment-composer__actions-left">
          {leadingAction}
          <span className="comment-composer__hint">{t("markdownSupported")}</span>
        </span>
        <button
          type="submit"
          className="comment-composer__submit"
          disabled={submitting}
        >
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
