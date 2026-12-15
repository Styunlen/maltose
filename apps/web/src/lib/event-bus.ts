/**
 * Minimal per-process SSE fan-out for backend → front-end events.
 *
 * One browser connection (`/api/events/stream`) can subscribe to several
 * channels: `user:<id>` for notifications (server-added when authenticated)
 * and `post:<id>` for public comment/reaction events. WordPress posts signed
 * events to `/api/internal/events`; the route publishes into the matching
 * channel. With a single pm2 worker this is enough; if Astro is scaled to
 * multiple workers, replace the Map with Redis pub/sub (same interface).
 */

type Client = ReadableStreamDefaultController<Uint8Array>;

const encoder = new TextEncoder();
const channels = new Map<string, Set<Client>>();

export function channelForUser(userId: number): string {
  return `user:${userId}`;
}

export function channelForPost(postId: number): string {
  return `post:${postId}`;
}

export function subscribe(channel: string, controller: Client): () => void {
  const set = channels.get(channel) ?? new Set<Client>();
  set.add(controller);
  channels.set(channel, set);
  return () => {
    set.delete(controller);
    if (set.size === 0) channels.delete(channel);
  };
}

export function publish(channel: string, event: string, data: unknown): void {
  const set = channels.get(channel);
  if (!set) return;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const controller of [...set]) {
    try {
      controller.enqueue(encoder.encode(payload));
    } catch {
      set.delete(controller);
    }
  }
  if (set.size === 0) channels.delete(channel);
}

export function publishUser(userId: number, event: string, data: unknown): void {
  if (userId > 0) publish(channelForUser(userId), event, data);
}

export function publishPostEvent(
  postId: number,
  payload: { eventId: string; event: string; data: unknown },
): void {
  if (postId <= 0) return;
  publish(channelForPost(postId), "post-event", {
    eventId: payload.eventId,
    event: payload.event,
    postId,
    data: payload.data,
  });
}

export function publishMany(
  recipients: Array<{ userId: number; data: unknown }>,
  type = "notification",
): void {
  for (const recipient of recipients) {
    if (recipient?.userId > 0) {
      publishUser(recipient.userId, type, recipient.data);
    }
  }
}

export function onlineUserCount(): number {
  return channels.size;
}
