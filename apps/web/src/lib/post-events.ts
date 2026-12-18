import { subscribeSSE } from "./sse-client";

export interface PostEvent {
  eventId?: string;
  event: string;
  postId?: number;
  data?: Record<string, unknown>;
}

export type PostEventHandler = (event: PostEvent) => void;

/**
 * Subscribe to one article's public post channel over the shared SSE stream.
 * Synthetic `stream.open` (reconnect after the first open) and `stream.error`
 * let callers refresh/catch up or enable their polling fallback.
 */
export function subscribePostEvents(
  postId: number,
  handler: PostEventHandler,
): () => void {
  let openedOnce = false;
  return subscribeSSE([`post:${postId}`], (name, data) => {
    if (name === "post-event") {
      const payload = data as PostEvent | null;
      if (!payload || typeof payload.event !== "string") return;
      if (payload.postId && Number(payload.postId) !== postId) return;
      handler(payload);
      return;
    }
    if (name === "open") {
      if (openedOnce) handler({ event: "stream.open", postId });
      openedOnce = true;
      return;
    }
    if (name === "error") {
      handler({ event: "stream.error", postId });
    }
  });
}
