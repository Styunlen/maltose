"use client";

import * as React from "react";
import { Bell, CheckCheck, Inbox, Loader2 } from "lucide-react";
import { Popover } from "@animate-ui/react/primitives/base-ui/popover";
import { useAuth } from "@/components/AuthProvider";
import { cn } from "@/lib/utils";
import {
  getUnreadCount,
  refreshUnreadCount,
  setNotificationToastsSuppressed,
  setUnreadCount,
  subscribeUnreadCount,
} from "@/lib/notification-state";
import type { NotificationItem } from "@/lib/notifications";
import { notificationActionLabel } from "@/lib/notification-copy";
import { fetchNotifications, markNotifications } from "@/api/web/notifications";
import { getLang, localizedHref } from "@/lib/i18n";
import { messages as t } from "@/lib/i18n/account";

function timeLabel(value: string): string {
  const date = new Date(
    value.includes("T") ? value : value.replace(" ", "T") + "Z",
  );
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(getLang() === "en" ? "en-US" : "zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function NotificationBell() {
  const { user } = useAuth();
  const unread = React.useSyncExternalStore(
    subscribeUnreadCount,
    getUnreadCount,
    () => 0,
  );
  const [open, setOpen] = React.useState(false);
  const [items, setItems] = React.useState<NotificationItem[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState("");

  const loadList = React.useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError("");
    try {
      const data = await fetchNotifications({ first: 5 });
      setItems(Array.isArray(data?.nodes) ? data.nodes : []);
      setUnreadCount(Number(data?.unreadCount || 0));
    } catch (err) {
      setError(
        err instanceof Error && err.message ? err.message : t("account.readNotificationsFailed"),
      );
    } finally {
      setLoading(false);
    }
  }, [user]);

  React.useEffect(() => {
    if (!user) {
      setItems([]);
      setUnreadCount(0);
    }
  }, [user]);

  React.useEffect(() => {
    if (!open) return;
    void loadList();
    setNotificationToastsSuppressed(true);
    return () => setNotificationToastsSuppressed(false);
  }, [open, loadList]);

  const markRead = async (ids: number[], read = true) => {
    if (!ids.length) return;
    try {
      await markNotifications({ ids, read });
      void refreshUnreadCount();
    } catch {
      // ignore; the next refresh reconciles
    }
  };

  const openItem = async (item: NotificationItem) => {
    if (!item.isRead) {
      await markRead([item.id], true);
      setItems((list) =>
        list.map((entry) =>
          entry.id === item.id ? { ...entry, isRead: true } : entry,
        ),
      );
    }
    setOpen(false);
    window.location.href = localizedHref(item.url || "/me/notifications");
  };

  const markAll = async () => {
    try {
      await markNotifications({ all: true });
    } catch {
      // ignore; reconcile below
    }
    setUnreadCount(0);
    setItems((list) => list.map((item) => ({ ...item, isRead: true })));
  };

  if (!user) return null;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={t("account.notification")}
        title={t("account.notification")}
        className="relative flex size-8 items-center justify-center rounded-xl text-foreground/70 transition-all duration-200 hover:bg-primary/20 hover:text-primary"
      >
        <Bell className="size-4" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none text-destructive-foreground">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          sideOffset={8}
          align="end"
          collisionPadding={12}
          className="z-[90]"
        >
          <Popover.Popup className="z-[80] w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-border/70 bg-background shadow-xl outline-none">
            <div className="flex items-center justify-between border-b border-border/50 px-4 py-3">
              <div className="text-sm font-bold">{t("account.notification")}</div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void markAll()}
                  disabled={unread === 0}
                  className="flex items-center gap-1 rounded-lg px-2 py-1 text-[0.7rem] font-semibold text-muted-foreground hover:bg-muted disabled:opacity-40"
                >
                  <CheckCheck className="size-3.5" />
                  {t("account.markAllRead")}
                </button>
              </div>
            </div>
            <div
              data-lenis-prevent
              className="max-h-[min(24rem,60vh)] overflow-y-auto overscroll-contain"
            >
              {loading ? (
                <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" /> {t("account.loading")}
                </div>
              ) : error ? (
                <div className="px-4 py-8 text-center text-xs text-destructive">
                  {error}
                </div>
              ) : items.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-xs text-muted-foreground">
                  <Inbox className="size-5" />
                  {t("account.noNotifications")}
                </div>
              ) : (
                <ul>
                  {items.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => void openItem(item)}
                        className={cn(
                          "flex w-full gap-3 border-b border-border/30 px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-muted/60",
                          !item.isRead && "bg-primary/[0.045]",
                        )}
                      >
                        <span
                          className={cn(
                            "mt-1.5 size-1.5 shrink-0 rounded-full",
                            item.isRead ? "bg-transparent" : "bg-primary",
                          )}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-semibold text-foreground">
                            {item.actorName || t("account.someone")}{" "}
                            {notificationActionLabel(item, "inline")}
                          </span>
                          <span className="mt-0.5 line-clamp-2 block text-xs leading-5 text-muted-foreground">
                            {item.excerpt || item.title}
                          </span>
                          <span className="mt-1 block text-[0.65rem] text-muted-foreground/80">
                            {item.title} · {timeLabel(item.createdAt)}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <a
              href={localizedHref("/me/notifications")}
              className="block border-t border-border/50 px-4 py-2.5 text-center text-xs font-bold text-primary hover:bg-primary/[0.06]"
            >
              {t("account.viewAllNotifications")}
            </a>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
