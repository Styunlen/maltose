import { messages as t } from "@/lib/i18n/account";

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

export function notificationActionLabel(
  item: NotificationCopyInput,
  variant: "page" | "inline" = "page",
): string {
  if (item.type === "reply") {
    return variant === "page"
      ? t("notification.replyPage")
      : t("notification.replyInline");
  }
  if (item.type === "reaction") {
    return (item.commentId ?? 0) > 0
      ? t("notification.reactionComment")
      : t("notification.reactionPost");
  }
  return variant === "page"
    ? t("notification.postPage")
    : t("notification.postInline");
}

export function notificationToastTitle(
  actorName: string | undefined,
  item: NotificationCopyInput,
): string {
  const actor = actorName || t("account.someone");
  return `${actor} ${notificationActionLabel(item, "inline")}`;
}
