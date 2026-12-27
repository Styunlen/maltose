"use client";

import * as React from "react";
import { useAuth } from "@/components/AuthProvider";
import { toast } from "@/lib/toast";
import { subscribeSSE, syncSSEAuth } from "@/lib/sse-client";
import {
  refreshUnreadCount,
  setUnreadCount,
  notificationToastsSuppressed,
} from "@/lib/notification-state";
import { notificationToastTitle } from "@/lib/notification-copy";
import { markNotifications } from "@/api/web/notifications";
import { localizedHref } from "@/lib/i18n";
import { messages as t } from "@/lib/i18n/account";

const POLL_INTERVAL = 30_000;

interface StreamPayload {
  id: number;
  type: "reply" | "post" | "reaction";
  commentId?: number;
  title: string;
  excerpt: string;
  url: string;
  actorName: string;
}

/**
 * Site-wide realtime notification channel.
 *
 * Uses the shared SSE client (`/api/events/stream`, no explicit channel: the
 * server adds `user:<id>` for authenticated requests) plus the 30s summary
 * polling fallback while the stream is unavailable.
 */
export default function NotificationStream() {
  const { user } = useAuth();

  React.useEffect(() => {
    syncSSEAuth(user ? user.sub : null);
    if (!user) {
      setUnreadCount(0);
      return;
    }

    let stopped = false;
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
      toast({
        title: notificationToastTitle(payload.actorName, payload),
        description: payload.excerpt || payload.title,
        type: "info",
        timeout: 8000,
        action: {
          label: t("account.view"),
          onClick: () => {
            void markNotifications(
              { ids: [payload.id] },
              { keepalive: true, silent: true },
            ).catch(() => undefined);
            if (payload.url) window.location.href = localizedHref(payload.url);
          },
        },
      });
    };

    const unsubscribe = subscribeSSE([], (event, data) => {
      if (event === "notification") {
        void refreshUnreadCount();
        try {
          const payload = data as StreamPayload;
          if (payload?.id) openToast(payload);
        } catch {
          // Malformed event: the badge refresh above is enough.
        }
        return;
      }
      if (event === "open") {
        stopPolling();
        void refreshUnreadCount();
        return;
      }
      if (event === "error") {
        startPolling();
      }
    });

    void refreshUnreadCount();

    return () => {
      stopped = true;
      unsubscribe();
      stopPolling();
    };
  }, [user]);

  return null;
}
