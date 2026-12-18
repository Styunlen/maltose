import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { getProxyUrl } from "@lib/graphql-proxy";

export interface NotificationItem {
  id: number;
  type: "reply" | "post" | "reaction";
  postId: number;
  commentId: number;
  title: string;
  excerpt: string;
  url: string;
  actorName: string;
  isRead: boolean;
  readAt: string | null;
  deletedAt: string | null;
  createdAt: string;
}

export interface NotificationList {
  nodes: NotificationItem[];
  hasMore: boolean;
  unreadCount: number;
  trashCount: number;
}

export interface NotificationSubscription {
  postId: number;
  postTitle: string;
  postUrl: string;
  emailReply: boolean;
  emailPost: boolean;
  updatedAt: string;
}

export interface NotificationPreferences {
  reactionInSite: boolean;
  reactionEmail: boolean;
}

const NOTIFICATION_FIELDS = `
  id type postId commentId title excerpt url actorName
  isRead readAt deletedAt createdAt
`;

async function wpGraphQL<T>(
  token: string,
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  const res = await fetch(getProxyUrl(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ query, variables }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.errors?.length) {
    throw new Error(data?.errors?.[0]?.message || `GraphQL ${res.status}`);
  }
  return data?.data as T;
}

export async function getNotifications(
  token: string,
  options: {
    status?: "all" | "unread" | "trash";
    first?: number;
    after?: number;
  } = {},
): Promise<NotificationList> {
  const data = await wpGraphQL<{
    viewer: { maltoseNotifications: NotificationList };
  }>(
    token,
    `query ViewerNotifications($status: String, $first: Int, $after: Int) {
      viewer {
        maltoseNotifications(status: $status, first: $first, after: $after) {
          nodes { ${NOTIFICATION_FIELDS} }
          hasMore unreadCount trashCount
        }
      }
    }`,
    {
      status: options.status ?? "all",
      first: options.first ?? 20,
      after: options.after ?? 0,
    },
  );
  return (
    data?.viewer?.maltoseNotifications ?? {
      nodes: [],
      hasMore: false,
      unreadCount: 0,
      trashCount: 0,
    }
  );
}

export async function getNotificationSummary(
  token: string,
): Promise<{ unreadCount: number }> {
  const data = await wpGraphQL<{
    viewer: { maltoseNotificationUnreadCount: number };
  }>(
    token,
    `query ViewerNotificationSummary {
      viewer { maltoseNotificationUnreadCount }
    }`,
  );
  return {
    unreadCount: Number(data?.viewer?.maltoseNotificationUnreadCount ?? 0),
  };
}

export async function getViewerDatabaseId(token: string): Promise<number> {
  const data = await wpGraphQL<{ viewer: { databaseId: number } }>(
    token,
    `query ViewerDatabaseId { viewer { databaseId } }`,
  );
  return Number(data?.viewer?.databaseId ?? 0);
}

export async function getNotificationSubscriptions(
  token: string,
): Promise<NotificationSubscription[]> {
  const data = await wpGraphQL<{
    viewer: { maltoseNotificationSubscriptions: NotificationSubscription[] };
  }>(
    token,
    `query ViewerNotificationSubscriptions {
      viewer {
        maltoseNotificationSubscriptions {
          postId postTitle postUrl emailReply emailPost updatedAt
        }
      }
    }`,
  );
  return data?.viewer?.maltoseNotificationSubscriptions ?? [];
}

export async function markNotificationsRead(
  token: string,
  ids: number[],
  read = true,
): Promise<number> {
  const data = await wpGraphQL<{
    markMaltoseNotificationsRead: { updated: number; error: string | null };
  }>(
    token,
    `mutation MarkNotificationsRead($ids: [Int], $read: Boolean) {
      markMaltoseNotificationsRead(input: { ids: $ids, read: $read }) {
        updated error
      }
    }`,
    { ids, read },
  );
  return Number(data?.markMaltoseNotificationsRead?.updated ?? 0);
}

export async function markAllNotificationsRead(token: string): Promise<number> {
  const data = await wpGraphQL<{
    markAllMaltoseNotificationsRead: { updated: number; error: string | null };
  }>(
    token,
    `mutation MarkAllNotificationsRead {
      markAllMaltoseNotificationsRead(input: {}) { updated error }
    }`,
  );
  return Number(data?.markAllMaltoseNotificationsRead?.updated ?? 0);
}

export async function trashNotifications(
  token: string,
  ids: number[],
): Promise<number> {
  const data = await wpGraphQL<{
    trashMaltoseNotifications: { updated: number; error: string | null };
  }>(
    token,
    `mutation TrashNotifications($ids: [Int]) {
      trashMaltoseNotifications(input: { ids: $ids }) { updated error }
    }`,
    { ids },
  );
  return Number(data?.trashMaltoseNotifications?.updated ?? 0);
}

export async function restoreNotifications(
  token: string,
  ids: number[],
): Promise<number> {
  const data = await wpGraphQL<{
    restoreMaltoseNotifications: { updated: number; error: string | null };
  }>(
    token,
    `mutation RestoreNotifications($ids: [Int]) {
      restoreMaltoseNotifications(input: { ids: $ids }) { updated error }
    }`,
    { ids },
  );
  return Number(data?.restoreMaltoseNotifications?.updated ?? 0);
}

export async function emptyNotificationTrash(token: string): Promise<number> {
  const data = await wpGraphQL<{
    emptyMaltoseNotificationTrash: { deleted: number; error: string | null };
  }>(
    token,
    `mutation EmptyNotificationTrash {
      emptyMaltoseNotificationTrash(input: {}) { deleted error }
    }`,
  );
  return Number(data?.emptyMaltoseNotificationTrash?.deleted ?? 0);
}

export async function updateNotificationSubscription(
  token: string,
  postId: number,
  fields: { emailReply?: boolean; emailPost?: boolean },
): Promise<NotificationSubscription | null> {
  const data = await wpGraphQL<{
    updateMaltoseNotificationSubscription: {
      subscription: NotificationSubscription | null;
      error: string | null;
    };
  }>(
    token,
    `mutation UpdateNotificationSubscription($postId: Int!, $emailReply: Boolean, $emailPost: Boolean) {
      updateMaltoseNotificationSubscription(
        input: { postId: $postId, emailReply: $emailReply, emailPost: $emailPost }
      ) {
        subscription { postId postTitle postUrl emailReply emailPost updatedAt }
        error
      }
    }`,
    { postId, ...fields },
  );
  return data?.updateMaltoseNotificationSubscription?.subscription ?? null;
}

export async function getNotificationPreferences(
  token: string,
): Promise<NotificationPreferences> {
  const data = await wpGraphQL<{
    viewer: { maltoseNotificationPreferences: NotificationPreferences | null };
  }>(
    token,
    `query ViewerNotificationPreferences {
      viewer {
        maltoseNotificationPreferences { reactionInSite reactionEmail }
      }
    }`,
  );
  return (
    data?.viewer?.maltoseNotificationPreferences ?? {
      reactionInSite: true,
      reactionEmail: false,
    }
  );
}

export async function updateNotificationPreferences(
  token: string,
  fields: { reactionInSite?: boolean; reactionEmail?: boolean },
): Promise<NotificationPreferences> {
  const data = await wpGraphQL<{
    updateMaltoseNotificationPreferences: {
      preferences: NotificationPreferences | null;
      error: string | null;
    };
  }>(
    token,
    `mutation UpdateNotificationPreferences($reactionInSite: Boolean, $reactionEmail: Boolean) {
      updateMaltoseNotificationPreferences(
        input: { reactionInSite: $reactionInSite, reactionEmail: $reactionEmail }
      ) {
        preferences { reactionInSite reactionEmail }
        error
      }
    }`,
    fields,
  );
  const result = data?.updateMaltoseNotificationPreferences;
  if (result?.error || !result?.preferences) {
    throw new Error(result?.error || "保存失败");
  }
  return result.preferences;
}

// ── Unsubscribe token ─────────────────────────────────────────────────────

export interface UnsubscribePayload {
  v: number;
  sub: string;
  post: number;
  type: "reply" | "post" | "reaction";
  title?: string;
  exp: number;
}

function b64urlDecode(value: string): string {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const pad = normalized.length % 4;
  const padded = pad ? normalized + "=".repeat(4 - pad) : normalized;
  return Buffer.from(padded, "base64").toString("utf8");
}

function tokenSecret(): string {
  return process.env.WP_GRAPHQL_SECRET_KEY || "";
}

/** Verify the same HMAC format generated by MaltoseNotificationToken. */
export function verifyUnsubscribeToken(
  token: string,
): UnsubscribePayload | null {
  const secret = tokenSecret();
  if (!secret || !token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, signature] = parts;
  const expected = createHmac("sha256", secret).update(body).digest("hex");
  const given = signature.toLowerCase();
  if (
    expected.length !== given.length ||
    !timingSafeEqual(Buffer.from(expected), Buffer.from(given))
  ) {
    return null;
  }
  try {
    const payload = JSON.parse(b64urlDecode(body)) as UnsubscribePayload;
    if (payload?.v !== 1 || !payload.sub || !payload.post) return null;
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000))
      return null;
    if (
      payload.type !== "reply" &&
      payload.type !== "post" &&
      payload.type !== "reaction"
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function signInternalHeaders(): Record<string, string> | null {
  const secret = tokenSecret();
  if (!secret) return null;
  const timestamp = String(Math.floor(Date.now() / 1000));
  return {
    "X-Maltose-Timestamp": timestamp,
    "X-Maltose-Signature": createHash("sha256")
      .update(secret + timestamp)
      .digest("hex"),
  };
}

export function wpBaseUrl(): string {
  const url = process.env.WORDPRESS_API_URL || "https://styunlen.cn/graphql";
  return url.replace(/\/graphql\/?$/, "");
}

export async function unsubscribeViaWordPress(token: string): Promise<{
  ok: boolean;
  type?: string;
  postId?: number;
  title?: string;
  error?: string;
}> {
  const headers = signInternalHeaders();
  if (!headers) return { ok: false, error: "服务端密钥未配置" };
  try {
    const res = await fetch(
      `${wpBaseUrl()}/wp-json/maltose/v1/notifications/unsubscribe`,
      {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      },
    );
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || `退订失败 (${res.status})` };
    }
    return {
      ok: true,
      type: data.type,
      postId: Number(data.postId),
      title: data.title,
    };
  } catch {
    return { ok: false, error: "退订服务暂时不可用" };
  }
}
