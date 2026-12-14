/**
 * Minimal per-process SSE fan-out for backend → front-end events.
 *
 * WordPress posts signed events to `/api/internal/events`; the route calls
 * `publishMany()` and each connected browser stream receives its own event.
 * With a single pm2 worker this is enough. If Astro is scaled to multiple
 * workers, replace the Map with Redis pub/sub (same interface).
 */

type Client = ReadableStreamDefaultController<Uint8Array>;

const encoder = new TextEncoder();
const clients = new Map<number, Set<Client>>();

export function subscribe(userId: number, controller: Client): () => void {
  const set = clients.get(userId) ?? new Set<Client>();
  set.add(controller);
  clients.set(userId, set);
  return () => {
    set.delete(controller);
    if (set.size === 0) clients.delete(userId);
  };
}

export function publish(userId: number, type: string, data: unknown): void {
  const set = clients.get(userId);
  if (!set) return;
  const payload = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const controller of [...set]) {
    try {
      controller.enqueue(encoder.encode(payload));
    } catch {
      set.delete(controller);
    }
  }
  if (set.size === 0) clients.delete(userId);
}

export function publishMany(
  recipients: Array<{ userId: number; data: unknown }>,
  type = "notification",
): void {
  for (const recipient of recipients) {
    if (recipient?.userId > 0) {
      publish(recipient.userId, type, recipient.data);
    }
  }
}

export function onlineUserCount(): number {
  return clients.size;
}
