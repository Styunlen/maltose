/**
 * Shared copy for in-site notification rows/toasts.
 *
 * `page` is used by the message center (full sentence), `inline` by the bell
 * and toast (shorter after the actor name).
 */

export type NotificationCopyInput = {
  type: string;
  commentId?: number | null;
};

const LABELS = {
  page: {
    reply: "回复了你的评论",
    post: "评论了这篇文章",
  },
  inline: {
    reply: "回复了你",
    post: "评论了文章",
  },
} as const;

export function notificationActionLabel(
  item: NotificationCopyInput,
  variant: "page" | "inline" = "page",
): string {
  if (item.type === "reply") return LABELS[variant].reply;
  if (item.type === "reaction") {
    return (item.commentId ?? 0) > 0
      ? "给你的评论添加了反应"
      : "给文章添加了反应";
  }
  return LABELS[variant].post;
}

export function notificationToastTitle(
  actorName: string | undefined,
  item: NotificationCopyInput,
): string {
  const actor = actorName || "有人";
  return `${actor} ${notificationActionLabel(item, "inline")}`;
}
