"use client";

import * as React from "react";
import { useAuth } from "@/components/AuthProvider";
import { toast } from "@/lib/toast";
import {
  refreshUnreadCount,
  setUnreadCount,
  notificationToastsSuppressed,
} from "@/lib/notification-state";

const POLL_INTERVAL = 30_000;

interface StreamPayload {
  id: number;
  type: "reply" | "post";
  title: string;
  excerpt: string;
  url: string;
  actorName: string;
}

/**
 * Site-wide realtime notification channel.
 *
 * Owns the single EventSource (`/api/events/stream`) plus the 30s summary
 * polling fallback. The stream is closed while the tab is hidden and reopened
 * on return; after every (re)connect the unread summary is fetched so events
 * missed while offline still land on the badge.
 */
export default function NotificationStream() {
  const { user } = useAuth();

  React.useEffect(() => {
    if (!user) {
      setUnreadCount(0);
      return;
    }

    let stopped = false;
    let source: EventSource | null = null;
    let pollTimer: number | null = null;

    const stopPolling = () => {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const startPolling = () => {
      if (stopped || pollTimer !== null) return;
      pollTimer = window.setInterval(() => {
        if (document.visibilityState === "visible") void refreshUnreadCount();
      }, POLL_INTERVAL);
    };

    const openToast = (payload: StreamPayload) => {
      if (notificationToastsSuppressed()) return;
      const actor = payload.actorName || "有人";
      toast({
        title:
          payload.type === "reply"
            ? `${actor} 回复了你`
            : `${actor} 评论了文章`,
        description: payload.excerpt || payload.title,
        type: "info",
        timeout: 8000,
        action: {
          label: "查看",
          onClick: () => {
            void fetch("/api/notifications/mark", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ids: [payload.id] }),
              keepalive: true,
            }).catch(() => undefined);
            if (payload.url) window.location.href = payload.url;
          },
        },
      });
    };

    const onNotification = (event: MessageEvent<string>) => {
      void refreshUnreadCount();
      try {
        const payload = JSON.parse(event.data) as StreamPayload;
        if (payload?.id) openToast(payload);
      } catch {
        // Malformed event: the badge refresh above is enough.
      }
    };

    const connect = () => {
      if (stopped || source) return;
      if (typeof EventSource === "undefined") {
        startPolling();
        return;
      }
      try {
        source = new EventSource("/api/events/stream");
      } catch {
        startPolling();
        return;
      }
      source.addEventListener("notification", onNotification as EventListener);
      source.onopen = () => {
        stopPolling();
        void refreshUnreadCount();
      };
      source.onerror = () => {
        // EventSource retries on its own; polling covers the gap meanwhile.
        startPolling();
        if (source?.readyState === EventSource.CLOSED) {
          source = null;
          startPolling();
        }
      };
    };

    const disconnect = () => {
      if (!source) return;
      source.close();
      source = null;
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        disconnect();
        stopPolling();
        return;
      }
      void refreshUnreadCount();
      connect();
    };

    void refreshUnreadCount();
    connect();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisibility);
      disconnect();
      stopPolling();
    };
  }, [user]);

  return null;
}
