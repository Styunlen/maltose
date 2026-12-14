/**
 * Shared client state for the notification bell + stream.
 *
 * The SSE stream component owns the connection and the 30s polling fallback;
 * both the header bell and the mobile bell read the unread count from here so
 * a single summary request feeds every surface.
 */

let unreadCount = 0;
const unreadListeners = new Set<() => void>();

export function getUnreadCount(): number {
  return unreadCount;
}

export function setUnreadCount(next: number): void {
  const value = Number.isFinite(next) ? Math.max(0, Math.floor(next)) : 0;
  if (value === unreadCount) return;
  unreadCount = value;
  for (const listener of unreadListeners) listener();
}

export function subscribeUnreadCount(listener: () => void): () => void {
  unreadListeners.add(listener);
  return () => {
    unreadListeners.delete(listener);
  };
}

let inFlight: Promise<number> | null = null;

/** Fetch `/api/notifications/summary` once; concurrent callers share it. */
export function refreshUnreadCount(): Promise<number> {
  if (typeof window === "undefined") return Promise.resolve(0);
  if (inFlight) return inFlight;
  inFlight = fetch("/api/notifications/summary", { cache: "no-store" })
    .then(async (res) => {
      if (!res.ok) return unreadCount;
      const data = await res.json().catch(() => null);
      const next = Number(data?.unreadCount ?? 0);
      setUnreadCount(next);
      return next;
    })
    .catch(() => unreadCount)
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

// ── Toast suppression ─────────────────────────────────────────────────────
// Counting refs so overlapping reasons (bell popover open + center page) can
// each release their own flag without clearing the other.

let suppressDepth = 0;

export function setNotificationToastsSuppressed(active: boolean): void {
  suppressDepth = Math.max(0, suppressDepth + (active ? 1 : -1));
}

/**
 * Notifications are shown as toasts everywhere except the message center
 * itself and while the bell popover is open.
 */
export function notificationToastsSuppressed(): boolean {
  if (suppressDepth > 0) return true;
  if (typeof window === "undefined") return true;
  return window.location.pathname.replace(/\/+$/, "") === "/me/notifications";
}
