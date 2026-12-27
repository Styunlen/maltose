"use client";

import * as React from "react";
import { t } from "@/lib/i18n/discussion";
import {
  commentDateTime,
  formatCommentClock,
  formatCommentEdited,
} from "@maltose/core/time";
import { formatCommentTime } from "@/lib/relative-time";
import IconChrome from "virtual:icons/tabler/brand-chrome";
import IconFirefox from "virtual:icons/tabler/brand-firefox";
import IconSafari from "virtual:icons/tabler/brand-safari";
import IconEdge from "virtual:icons/tabler/brand-edge";
import IconOpera from "virtual:icons/tabler/brand-opera";
import IconWindows from "virtual:icons/tabler/brand-windows";
import IconApple from "virtual:icons/tabler/brand-apple";
import IconAndroid from "virtual:icons/tabler/brand-android";
import IconLinux from "virtual:icons/tabler/brand-ubuntu";
import {
  Edit2,
  Trash2,
  MessageSquare,
  Crown,
  MoreHorizontal,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@components/animate-ui/base-ui/dropdown-menu";
import ReactionBar from "@/components/ReactionBar";
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageHeader,
} from "@/components/ui/message";
import { Bubble, BubbleContent, BubbleReactions } from "@/components/ui/bubble";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import type { FlatComment } from "@maltose/core/comment";
import { cn } from "@/lib/utils";
import { InlineEditBox } from "./InlineEditBox";
import { CommentHistoryDialog } from "./CommentHistoryDialog";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@components/animate-ui/components/tooltip";

function UaBrowser({ name }: { name: string }) {
  if (name.startsWith("Chrome")) return <IconChrome className="size-3" />;
  if (name.startsWith("Firefox")) return <IconFirefox className="size-3" />;
  if (name.startsWith("Safari")) return <IconSafari className="size-3" />;
  if (name.startsWith("Edge")) return <IconEdge className="size-3" />;
  if (name.startsWith("Opera")) return <IconOpera className="size-3" />;
  return null;
}

function UaOs({ name }: { name: string }) {
  if (name.startsWith("Windows")) return <IconWindows className="size-3" />;
  if (name.startsWith("macOS") || name === "iOS")
    return <IconApple className="size-3" />;
  if (name.startsWith("Android")) return <IconAndroid className="size-3" />;
  if (name.startsWith("Linux")) return <IconLinux className="size-3" />;
  return null;
}

/* ─── Chat Bubble ─── */
export function ChatBubble({
  comment,
  onOpenReplies,
  onReply,
  onMention,
  isOwn = false,
  isOwner = false,
  loggedIn = false,
  onEdit,
  onDelete,
  showAvatar = true,
  showHeader = true,
  historyPublicDefault = false,
  editing = false,
  onEditSave,
  onEditCancel,
  isOrphan = false,
  onRebind,
  canRebind = false,
  currentUserIsOwner = false,
  onBlockRefClick,
  onJumpToComment,
  onOpenParent,
  onOpenRoot,
  highlighted = false,
}: {
  comment: FlatComment;
  /** Open the reply list (reply-count chip; in a popup: next level). */
  onOpenReplies: (id: number, name: string, ids: number[]) => void;
  /** Start composing a reply to this comment. */
  onReply?: (id: number, name: string) => void;
  onMention: (targetId: string) => void;
  isOwn?: boolean;
  isOwner?: boolean;
  loggedIn?: boolean;
  onEdit?: (commentId: string) => void;
  onDelete?: (commentId: string) => void;
  showAvatar?: boolean;
  /** False for grouped follow-up messages: no avatar/name/meta header. */
  showHeader?: boolean;
  /** Site-level default when the comment payload has no historyPublic. */
  historyPublicDefault?: boolean;
  editing?: boolean;
  onEditSave?: (commentId: string, md: string) => void;
  onEditCancel?: () => void;
  /** ADR-0036 P3: this comment's anchor block no longer exists. */
  isOrphan?: boolean;
  onRebind?: (comment: FlatComment) => void;
  /** Strict author check (databaseId only) — gates the rebind button. */
  canRebind?: boolean;
  /** Current logged-in user is a blog owner — also gates the rebind button. */
  currentUserIsOwner?: boolean;
  /** Click the paragraph-quote chip → scroll & flash the anchor block. */
  onBlockRefClick?: (clientId: string) => void;
  /** Group-chat menu: jump/scroll to this comment. */
  onJumpToComment?: (databaseId: number) => void;
  /** Group-chat menu: open this comment's parent. */
  onOpenParent?: (databaseId: number) => void;
  /** Group-chat menu: open the root of this comment's thread. */
  onOpenRoot?: (databaseId: number) => void;
  /** Virtual-list jump highlight: render the bubble with `chat-highlight`. */
  highlighted?: boolean;
}) {
  // The server count is authoritative for off-window children; loaded
  // children can only add to it (e.g. a reply posted just now).
  const replyCount = Math.max(
    typeof comment.replyCount === "number" ? comment.replyCount : 0,
    comment.children?.length ?? 0,
  );
  const clock = formatCommentClock(comment);
  const dateTime = commentDateTime(comment);
  const timeInfo = formatCommentTime(comment);
  const editedLabel = comment.editedAt
    ? formatCommentEdited(comment.editedAt, comment)
    : "";
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const [historyPublic, setHistoryPublic] = React.useState(
    comment.historyPublic ?? historyPublicDefault,
  );
  const [historyVisibility, setHistoryVisibility] = React.useState<
    "public" | "private" | "inherit"
  >(comment.historyVisibility ?? "inherit");
  const canOpenHistory =
    !!editedLabel && (historyPublic || isOwn || currentUserIsOwner);

  const handleReply = React.useCallback(() => {
    if (onReply) {
      onReply(comment.databaseId, comment.author.node.name);
    } else {
      onOpenReplies(
        comment.databaseId,
        comment.author.node.name,
        (comment.children || []).map((c: any) => c.databaseId),
      );
    }
  }, [onReply, onOpenReplies, comment.databaseId, comment.author.node.name, comment.children]);

  const renderMenu = (
    trigger: React.ReactElement,
    nativeButton = true,
    jumpTargetId: number = comment.databaseId,
  ) => {
    const hasParent = comment.parentDatabaseId != null;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger render={trigger} nativeButton={nativeButton} />
        <DropdownMenuContent align="start" sideOffset={4}>
          <DropdownMenuItem
            onClick={() => onJumpToComment?.(jumpTargetId)}
          >
            {t("jumpToComment")}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!hasParent}
            onClick={() => onOpenParent?.(comment.databaseId)}
          >
            {t("openParentComment")}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!hasParent}
            onClick={() => onOpenRoot?.(comment.databaseId)}
          >
            {t("openRootDiscussion")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={handleReply}>{t("replies")}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  return (
    <>
      <Message
      align={isOwn ? "end" : "start"}
      className={cn("chat-bubble", highlighted && "chat-highlight")}
      id={`chat-comment-${comment.databaseId}`}
    >
      <MessageAvatar>
        {showAvatar ? (
          <Avatar
            className="chat-avatar"
            style={{
              width: "var(--chat-avatar-size, 36px)",
              height: "var(--chat-avatar-size, 36px)",
            }}
          >
            {comment.author.node.avatar?.url && (
              <AvatarImage
                src={comment.author.node.avatar.url}
                alt={comment.author.node.name}
                loading="lazy"
                decoding="async"
              />
            )}
            <AvatarFallback>
              {comment.author.node.name.charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>
        ) : null}
      </MessageAvatar>
      <MessageContent>
        {showHeader && (
          <MessageHeader
            className={isOwn ? "self-end justify-end text-right" : undefined}
          >
          {comment.author.node.url ? (
            <a
              href={comment.author.node.url}
              target="_blank"
              rel="nofollow ugc noopener"
              data-author={comment.author.node.name}
              className="chat-author-name font-bold hover:underline"
            >
              {comment.author.node.name}
            </a>
          ) : (
            <span
              data-author={comment.author.node.name}
              className="chat-author-name font-bold"
            >
              {comment.author.node.name}
            </span>
          )}
          {isOwner && (
            <span className="chat-badge chat-badge--owner">
              <Crown className="chat-badge-icon" />
              {t("authorBlogOwner")}
            </span>
          )}
          {isOwn && <span className="chat-badge chat-badge--self">{t("me")}</span>}
          {(comment.ua || comment.commentGeo) && (
            <span
              className={`chat-meta-line inline-flex items-center gap-1 opacity-60${
                isOwn ? " justify-end" : ""
              }`}
              title={
                comment.ua
                  ? comment.ua.browser +
                    " / " +
                    comment.ua.os +
                    " / " +
                    comment.ua.device
                  : undefined
              }
            >
              {comment.ua && (
                <>
                  <UaBrowser name={comment.ua.browser} />
                  {comment.ua.browser} · <UaOs name={comment.ua.os} />{" "}
                  {comment.ua.os}
                  {comment.commentGeo && <span aria-hidden="true">·</span>}
                </>
              )}
              {comment.commentGeo && (
                <span className="chat-geo">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className="chat-geo-icon"
                  >
                    <path d="M12 21s-7-5.1-7-11a7 7 0 0 1 14 0c0 5.9-7 11-7 11Z" />
                    <circle cx="12" cy="10" r="2.5" />
                  </svg>
                  {comment.commentGeo.province || comment.commentGeo.country}
                </span>
              )}
            </span>
          )}
          </MessageHeader>
        )}

        {isOrphan && !editing && (
          <div className="chat-orphan-bar">
            <span>{t("deletedParagraph")}</span>
            {onRebind && (canRebind || currentUserIsOwner) && (
              <button
                type="button"
                className="chat-orphan-rebind"
                onClick={() => onRebind(comment)}
              >
                {t("rebindParagraph")}
              </button>
            )}
          </div>
        )}

        {!editing && comment.blockReference?.snippet && (
          <div
            className={[
              "chat-block-ref",
              isOwn ? "chat-block-ref--end" : "",
              isOrphan ? "chat-block-ref--orphan" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            title={comment.blockReference.snippet}
            role={onBlockRefClick && !isOrphan ? "button" : undefined}
            tabIndex={onBlockRefClick && !isOrphan ? 0 : undefined}
            onClick={
              onBlockRefClick && !isOrphan && comment.blockReference?.clientId
                ? () => onBlockRefClick(comment.blockReference!.clientId!)
                : undefined
            }
            onKeyDown={
              onBlockRefClick && !isOrphan && comment.blockReference?.clientId
                ? (e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onBlockRefClick(comment.blockReference!.clientId!);
                    }
                  }
                : undefined
            }
          >
            <span
              className="chat-block-ref__tag shrink-0 self-center rounded-md border border-border px-1 py-px text-[0.62rem] font-semibold leading-none text-muted-foreground"
              aria-hidden="true"
            >
              {t("aside")}
            </span>
            <svg
              className="chat-block-ref__icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M13 4v16" />
              <path d="M17 4v16" />
              <path d="M19 4H9.5a4.5 4.5 0 0 0 0 9H13" />
            </svg>
            <span className="chat-block-ref__text">
              {comment.blockReference.snippet}
            </span>
          </div>
        )}

        {!editing && (
          <Bubble
            variant={isOwn ? "default" : "secondary"}
            className={replyCount > 0 ? "mb-4" : ""}
          >
            <BubbleContent
              className="chat-content cherry-markdown"
              style={{
                fontSize: "0.9rem",
                lineHeight: 1.55,
                wordBreak: "break-word",
              }}
            >
              {/* 父评论引用块必须放在 .chat-body-inline 之外：inline 容器内
                  含 display:block 子元素会触发匿名块盒/盒分裂。移出后
                  body-inline 内只剩 mention + 正文（inline），盒模型干净。 */}
              {comment.parentRenderedHtml &&
                comment.parentAuthorName &&
                comment.parentDatabaseId &&
                renderMenu(
                  <span
                    className="chat-parent-quote cursor-pointer"
                    title={comment.parentContent}
                    onMouseEnter={() =>
                      document
                        .getElementById(
                          `chat-comment-${comment.parentDatabaseId}`,
                        )
                        ?.classList.add("chat-highlight-hover")
                    }
                    onMouseLeave={() =>
                      document
                        .getElementById(
                          `chat-comment-${comment.parentDatabaseId}`,
                        )
                        ?.classList.remove("chat-highlight-hover")
                    }
                  >
                    {/* Full markdown render (already sanitized) clipped by
                        CSS line-clamp; avoids mid-tag truncation. */}
                    <span
                      className="chat-parent-quote-content"
                      dangerouslySetInnerHTML={{
                        __html: comment.parentRenderedHtml,
                      }}
                    />
                  </span>,
                  false,
                  comment.parentDatabaseId ?? comment.databaseId,
                )}
              <span className="chat-body-inline">
                {comment.parentAuthorName && comment.parentDatabaseId && (
                  <span
                    className={
                      isOwn
                        ? "chat-parent-mention font-semibold cursor-pointer"
                        : "chat-parent-mention font-semibold cursor-pointer text-primary"
                    }
                    onClick={() =>
                      onMention(`chat-comment-${comment.parentDatabaseId}`)
                    }
                    onMouseEnter={() =>
                      document
                        .getElementById(
                          `chat-comment-${comment.parentDatabaseId}`,
                        )
                        ?.classList.add("chat-highlight-hover")
                    }
                    onMouseLeave={() =>
                      document
                        .getElementById(
                          `chat-comment-${comment.parentDatabaseId}`,
                        )
                        ?.classList.remove("chat-highlight-hover")
                    }
                  >
                    @{comment.parentAuthorName}
                  </span>
                )}
                <span dangerouslySetInnerHTML={{ __html: comment.content }} />
              </span>
              <span
                className={`chat-bubble-meta${
                  editedLabel ? " chat-bubble-meta--edited" : ""
                }`}
              >
                <span className="chat-bubble-actions">
                  <ReactionBar
                    objectType="comment"
                    objectId={comment.databaseId}
                    loggedIn={loggedIn}
                    size="sm"
                  />
                  <button
                    type="button"
                    className="chat-action-btn chat-reply-btn"
                    title={t("replies")}
                    onClick={() =>
                      onReply
                        ? onReply(
                            comment.databaseId,
                            comment.author.node.name,
                          )
                        : onOpenReplies(
                            comment.databaseId,
                            comment.author.node.name,
                            (comment.children || []).map(
                              (c: any) => c.databaseId,
                            ),
                          )
                    }
                    aria-label={t("replies")}
                  >
                    <MessageSquare className="size-3.5" />
                    <span>{t("replies")}</span>
                  </button>
                  {isOwn && (
                    <>
                      <button
                        type="button"
                        className="chat-action-btn chat-edit-btn"
                        title={t("edit")}
                        onClick={() => onEdit?.(comment.id)}
                        aria-label={t("edit")}
                      >
                        <Edit2 className="size-3.5" />
                        <span>{t("edit")}</span>
                      </button>
                      <button
                        type="button"
                        className="chat-action-btn chat-delete-btn"
                        title={t("delete")}
                        onClick={() => onDelete?.(comment.id)}
                        aria-label={t("delete")}
                      >
                        <Trash2 className="size-3.5" />
                        <span>{t("delete")}</span>
                      </button>
                    </>
                  )}
                  {renderMenu(
                    <button
                      type="button"
                      className="chat-action-btn chat-menu-btn"
                      title={t("moreActions")}
                      aria-label={t("moreActions")}
                    >
                      <MoreHorizontal className="size-3.5" />
                    </button>,
                  )}
                </span>
                <span className="chat-bubble-stamp">
                  <Tooltip>
                    <TooltipTrigger>
                      <time dateTime={dateTime}>{clock}</time>
                    </TooltipTrigger>
                    <TooltipContent>
                      <div className="flex flex-col items-center whitespace-nowrap leading-tight">
                        <span className="text-[0.8rem] font-semibold">
                          {timeInfo.title}
                        </span>
                        <span className="text-[0.68rem] opacity-70">
                          {timeInfo.relative}
                        </span>
                      </div>
                    </TooltipContent>
                  </Tooltip>
                  {editedLabel && (
                    <>
                      <span className="chat-time-sep" aria-hidden="true">
                        ·
                      </span>
                      {canOpenHistory ? (
                        <button
                          type="button"
                          className="chat-edited-link"
                          title={t("editHistoryView")}
                          onClick={() => setHistoryOpen(true)}
                        >
                          {editedLabel}
                        </button>
                      ) : (
                        <span className="chat-edited-static">
                          {editedLabel}
                        </span>
                      )}
                    </>
                  )}
                </span>
              </span>
            </BubbleContent>
            {replyCount > 0 && (
              <BubbleReactions
                side="bottom"
                align={isOwn ? "start" : "end"}
                className="reply-link-trigger"
                data-comment-id={comment.databaseId}
                data-parent-name={comment.author.node.name}
                data-children={comment.children
                  .map((c) => c.databaseId)
                  .join(",")}
                aria-label={t(replyCount === 1 ? "singularReplyCount" : "pluralReplyCount", { count: replyCount })}
                onClick={() =>
                  onOpenReplies(
                    comment.databaseId,
                    comment.author.node.name,
                    comment.children.map((c) => c.databaseId),
                  )
                }
              >
                <span>↳</span>
                <span>{replyCount}</span>
              </BubbleReactions>
            )}
          </Bubble>
        )}
        {editing && (
          <InlineEditBox
            comment={comment}
            onSave={(md) => onEditSave?.(comment.id, md)}
            onCancel={() => onEditCancel?.()}
          />
        )}
      </MessageContent>
      </Message>
      {historyOpen && (
        <CommentHistoryDialog
          comment={comment}
          canManage={isOwn || currentUserIsOwner}
          canSetVisibility={isOwn}
          visibility={historyVisibility}
          historyPublic={historyPublic}
          onVisibilityChange={(next, nextPublic) => {
            setHistoryVisibility(next);
            setHistoryPublic(nextPublic);
          }}
          onClose={() => setHistoryOpen(false)}
        />
      )}
    </>
  );
}
