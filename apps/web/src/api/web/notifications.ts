import { browserClient } from "@/api/web/client";
import { feedback } from "@/lib/i18n/feedback";
import type {
  NotificationList,
  NotificationPreferences,
  NotificationSubscription,
} from "@/lib/notifications";

const NOTIFICATIONS_BASE = "/api/notifications";

export interface FetchNotificationsParams {
  status?: "all" | "unread" | "trash";
  first?: number;
  after?: number;
}

export async function fetchNotifications(
  params: FetchNotificationsParams = {},
) {
  return browserClient.request<NotificationList>(NOTIFICATIONS_BASE, {
    query: {
      status: params.status,
      first: params.first,
      after: params.after && params.after > 0 ? params.after : undefined,
    },
    cache: "no-store",
    toastOnError: false,
  });
}

export async function markNotifications(
  input: { ids?: number[]; read?: boolean; all?: boolean },
  options: { keepalive?: boolean; silent?: boolean } = {},
) {
  return browserClient.request<{ updated?: number }>(
    `${NOTIFICATIONS_BASE}/mark`,
    {
      method: "POST",
      body: input,
      keepalive: options.keepalive,
      silent: options.silent,
      toastOnError: false,
    },
  );
}

export async function trashNotifications(ids: number[]) {
  return browserClient.request<{ updated?: number }>(
    `${NOTIFICATIONS_BASE}/trash`,
    {
      method: "POST",
      body: { ids },
      toastOnError: false,
    },
  );
}

export async function restoreNotifications(ids: number[]) {
  return browserClient.request<{ updated?: number }>(
    `${NOTIFICATIONS_BASE}/restore`,
    {
      method: "POST",
      body: { ids },
      toastOnError: false,
    },
  );
}

export async function emptyNotificationTrash() {
  return browserClient.request<{ deleted?: number }>(
    `${NOTIFICATIONS_BASE}/empty`,
    {
      method: "POST",
      body: {},
      toastOnError: false,
    },
  );
}

/** Background unread-count probe; expected 401 for guests stays silent. */
export async function fetchNotificationSummary(): Promise<number> {
  const data = await browserClient.request<{ unreadCount?: unknown }>(
    `${NOTIFICATIONS_BASE}/summary`,
    {
      cache: "no-store",
      silent: true,
    },
  );
  return Number(data?.unreadCount ?? 0);
}

export async function fetchNotificationSettings() {
  return browserClient.request<{
    subscriptions?: NotificationSubscription[];
    error?: string;
  }>(`${NOTIFICATIONS_BASE}/settings`, {
    cache: "no-store",
    toastOnError: false,
  });
}

export async function saveNotificationSubscription(input: {
  postId: number;
  emailReply?: boolean;
  emailPost?: boolean;
}) {
  return browserClient.request<{
    subscription?: NotificationSubscription;
    error?: string;
  }>(`${NOTIFICATIONS_BASE}/settings`, {
    method: "POST",
    body: input,
    toastOnError: { title: feedback("save") },
  });
}

export async function fetchNotificationPreferences() {
  return browserClient.request<{
    preferences?: NotificationPreferences;
    error?: string;
  }>(`${NOTIFICATIONS_BASE}/preferences`, {
    cache: "no-store",
    toastOnError: false,
  });
}

export async function saveNotificationPreferences(
  input: Partial<NotificationPreferences>,
) {
  return browserClient.request<{
    preferences?: NotificationPreferences;
    error?: string;
  }>(`${NOTIFICATIONS_BASE}/preferences`, {
    method: "POST",
    body: input,
    toastOnError: { title: feedback("save") },
  });
}
