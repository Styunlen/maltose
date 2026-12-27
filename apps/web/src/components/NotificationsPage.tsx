"use client";

import * as React from "react";
import {
  ArrowLeft,
  CheckCheck,
  Check,
  CornerDownRight,
  Inbox,
  Loader2,
  MessageSquare,
  RotateCcw,
  Settings2,
  SmilePlus,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { refreshUnreadCount, setUnreadCount } from "@/lib/notification-state";
import { notificationActionLabel } from "@/lib/notification-copy";
import type { NotificationItem } from "@/lib/notifications";
import {
  emptyNotificationTrash,
  fetchNotifications,
  markNotifications,
  restoreNotifications,
  trashNotifications,
} from "@/api/web/notifications";
import { getLang, localizedHref } from "@/lib/i18n";
import { messages as t } from "@/lib/i18n/account";

type Status = "all" | "unread" | "trash";

function timeLabel(value: string): string {
  const date = new Date(
    value.includes("T") ? value : value.replace(" ", "T") + "Z",
  );
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(getLang() === "en" ? "en-US" : "zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function actionLabel(item: NotificationItem): string {
  return notificationActionLabel(item, "page");
}

export default function NotificationsPage() {
  const [status, setStatus] = React.useState<Status>("all");
  const [items, setItems] = React.useState<NotificationItem[]>([]);
  const [hasMore, setHasMore] = React.useState(false);
  const [unreadCount, setLocalUnread] = React.useState(0);
  const [trashCount, setTrashCount] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [error, setError] = React.useState("");
  const [busyId, setBusyId] = React.useState<number | null>(null);
  const [confirmEmpty, setConfirmEmpty] = React.useState(false);

  const syncUnread = React.useCallback((next: number) => {
    setLocalUnread(next);
    setUnreadCount(next);
  }, []);

  const load = React.useCallback(
    async (nextStatus: Status, after = 0, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError("");
      try {
        const data = await fetchNotifications({
          status: nextStatus,
          first: 20,
          after: after > 0 ? after : undefined,
        });
        const nodes: NotificationItem[] = Array.isArray(data?.nodes)
          ? data.nodes
          : [];
        setItems((prev) => (append ? [...prev, ...nodes] : nodes));
        setHasMore(Boolean(data?.hasMore));
        setLocalUnread(Number(data?.unreadCount || 0));
        setUnreadCount(Number(data?.unreadCount || 0));
        setTrashCount(Number(data?.trashCount || 0));
      } catch (err) {
        setError(
          err instanceof Error && err.message ? err.message : t("account.readNotificationsFailed"),
        );
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [],
  );

  React.useEffect(() => {
    setItems([]);
    setHasMore(false);
    void load(status);
  }, [status, load]);

  const toggleRead = async (item: NotificationItem) => {
    const read = !item.isRead;
    setBusyId(item.id);
    try {
      await markNotifications({ ids: [item.id], read });
      setItems((list) =>
        list.map((entry) =>
          entry.id === item.id ? { ...entry, isRead: read } : entry,
        ),
      );
      const delta = read ? -1 : 1;
      if (status !== "trash") syncUnread(Math.max(0, unreadCount + delta));
      if (status === "unread" && read) {
        setItems((list) => list.filter((entry) => entry.id !== item.id));
      }
    } catch {
      setError(t("account.operationFailed"));
    } finally {
      setBusyId(null);
    }
  };

  const moveToTrash = async (item: NotificationItem) => {
    setBusyId(item.id);
    try {
      await trashNotifications([item.id]);
      setItems((list) => list.filter((entry) => entry.id !== item.id));
      setTrashCount((count) => count + 1);
      if (!item.isRead) syncUnread(Math.max(0, unreadCount - 1));
    } catch {
      setError(t("account.operationFailed"));
    } finally {
      setBusyId(null);
    }
  };

  const restore = async (item: NotificationItem) => {
    setBusyId(item.id);
    try {
      await restoreNotifications([item.id]);
      setItems((list) => list.filter((entry) => entry.id !== item.id));
      setTrashCount((count) => Math.max(0, count - 1));
      if (!item.isRead) syncUnread(unreadCount + 1);
    } catch {
      setError(t("account.operationFailed"));
    } finally {
      setBusyId(null);
    }
  };

  const openItem = async (item: NotificationItem, event: React.MouseEvent) => {
    if (status === "trash" || item.isRead || !item.url) return;
    event.preventDefault();
    try {
      await markNotifications({ ids: [item.id], read: true });
      setItems((list) =>
        list.map((entry) =>
          entry.id === item.id ? { ...entry, isRead: true } : entry,
        ),
      );
      const next = Math.max(0, unreadCount - 1);
      syncUnread(next);
    } catch {
      // Navigate anyway; the badge reconciles on the next summary refresh.
    }
    window.location.href = localizedHref(item.url);
  };

  const markAllRead = async () => {
    try {
      await markNotifications({ all: true });
      setItems((list) => list.map((entry) => ({ ...entry, isRead: true })));
      if (status === "unread") setItems([]);
      syncUnread(0);
      void refreshUnreadCount();
    } catch {
      setError(t("account.operationFailed"));
    }
  };

  const emptyTrash = async () => {
    try {
      await emptyNotificationTrash();
      setItems([]);
      setHasMore(false);
      setTrashCount(0);
      setConfirmEmpty(false);
    } catch {
      setError(t("account.operationFailed"));
    }
  };

  const loadMore = () => {
    const last = items[items.length - 1];
    if (!last) return;
    void load(status, last.id, true);
  };

  return (
    <div className="mx-auto w-full max-w-2xl pb-16">
      <div className="mb-4 flex items-center gap-2">
        <a
          href={localizedHref("/me")}
          aria-label={t("account.backToMe")}
          className="hidden size-8 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:flex"
        >
          <ArrowLeft className="size-4" />
        </a>
        <h1 className="font-display text-xl font-bold">{t("account.notificationCenter")}</h1>
        <a
          href={localizedHref("/me/notification-settings")}
          className="ml-auto flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Settings2 className="size-3.5" />
          {t("account.notificationSettings")}
        </a>
      </div>

      <div className="mb-3 flex items-center gap-1 rounded-xl border border-border/50 bg-card/60 p-1">
        {([
          { id: "all", label: t("account.all") },
          { id: "unread", label: t("account.unread") },
          { id: "trash", label: t("account.trash") },
        ] as Array<{ id: Status; label: string }>).map((tab) => {
          const active = status === tab.id;
          const count =
            tab.id === "unread"
              ? unreadCount
              : tab.id === "trash"
                ? trashCount
                : 0;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatus(tab.id)}
              className={cn(
                "flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                active
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
              {count > 0 && (
                <span
                  className={cn(
                    "flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold leading-none",
                    active ? "bg-primary-foreground/20" : "bg-muted",
                  )}
                >
                  {count > 99 ? "99+" : count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="mb-3 rounded-xl border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-xs text-destructive">
          {error}
        </div>
      )}

      <div className="mb-3 flex items-center justify-between px-1">
        {status !== "trash" ? (
          <button
            type="button"
            onClick={() => void markAllRead()}
            disabled={unreadCount === 0}
            className="flex items-center gap-1 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
          >
            <CheckCheck className="size-3.5" />
            {t("account.markAllRead")}
          </button>
        ) : (
          <span />
        )}
        {status === "trash" && trashCount > 0 && (
          <>
            {confirmEmpty ? (
              <span className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => void emptyTrash()}
                  className="font-semibold text-destructive transition-opacity hover:opacity-80"
                >
                  {t("account.confirmEmpty")}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmEmpty(false)}
                  className="font-semibold text-muted-foreground transition-colors hover:text-foreground"
                >
                  {t("account.cancel")}
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmEmpty(true)}
                className="flex items-center gap-1 text-xs font-semibold text-destructive transition-opacity hover:opacity-80"
              >
                <Trash2 className="size-3.5" />
                {t("account.emptyTrash")}
              </button>
            )}
          </>
        )}
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/50 bg-card/60">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> {t("account.loading")}
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center text-xs text-muted-foreground">
            <Inbox className="size-6" />
            {status === "trash"
              ? t("account.emptyTrashEmpty")
              : status === "unread"
                ? t("account.noUnread")
                : t("account.noNotificationsReceived")}
            {status === "trash" && (
              <span className="mt-1 text-[0.65rem] text-muted-foreground/70">
                {t("account.trashAutoDelete")}
              </span>
            )}
          </div>
        ) : (
          <ul>
            {items.map((item) => {
              const Icon =
                item.type === "reply"
                  ? CornerDownRight
                  : item.type === "reaction"
                    ? SmilePlus
                    : MessageSquare;
              const busy = busyId === item.id;
              return (
                <li
                  key={item.id}
                  className={cn(
                    "relative border-b border-border/35 px-4 py-3.5 last:border-b-0",
                    !item.isRead && status !== "trash" && "bg-primary/[0.04]",
                  )}
                >
                  <div className="flex gap-3">
                    <span
                      className={cn(
                        "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg",
                        item.isRead || status === "trash"
                          ? "bg-muted text-muted-foreground"
                          : "bg-primary/12 text-primary",
                      )}
                    >
                      <Icon className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold">
                            {item.actorName || t("account.someone")}{" "}
                            <span className="font-normal text-muted-foreground">
                              {actionLabel(item)}
                            </span>
                          </div>
                          <a
                            href={item.url ? localizedHref(item.url) : undefined}
                            onClick={(event) => void openItem(item, event)}
                            className="mt-1 line-clamp-2 block text-xs leading-5 text-muted-foreground transition-colors hover:text-foreground"
                          >
                            {item.excerpt || item.title}
                          </a>
                          <div className="mt-1 flex items-center gap-1.5 text-[0.65rem] text-muted-foreground/80">
                            <span className="truncate">{item.title}</span>
                            <span>·</span>
                            <span className="shrink-0">
                              {timeLabel(item.createdAt)}
                            </span>
                            {status === "trash" && (
                              <span className="shrink-0 rounded bg-muted px-1 py-0.5">
                                {t("account.trash")}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {busy ? (
                            <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
                          ) : status === "trash" ? (
                            <button
                              type="button"
                              onClick={() => void restore(item)}
                              title={t("account.restore")}
                              className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                            >
                              <RotateCcw className="size-3.5" />
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => void toggleRead(item)}
                                title={item.isRead ? t("account.markUnread") : t("account.markRead")}
                                className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                              >
                                <Check className="size-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void moveToTrash(item)}
                                title={t("account.moveToTrash")}
                                className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {hasMore && !loading && (
        <button
          type="button"
          onClick={loadMore}
          disabled={loadingMore}
          className="mt-3 flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-border/60 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted disabled:opacity-50"
        >
          {loadingMore && <Loader2 className="size-3.5 animate-spin" />}
          {loadingMore ? t("account.loading") : t("account.loadMore")}
        </button>
      )}
    </div>
  );
}
