import type { APIRoute } from "astro";
import { getRequestWpToken } from "@/lib/auth/request-token";
import { getViewerDatabaseId } from "@/lib/notifications";
import { channelForUser, subscribe } from "@/lib/event-bus";
import { getDecorationEnvironment } from "@/lib/decorations-env";
import {
  DECORATIONS_CHANNEL,
  retainDecorationPoller,
} from "@/lib/decorations-server";

export const prerender = false;

const encoder = new TextEncoder();
const MAX_CHANNELS = 20;
const HEARTBEAT_MS = 10_000;

export const GET: APIRoute = async ({ request, cookies, url, locals }) => {
  const rawChannels = (url.searchParams.get("channels") || "").trim();
  const channels: string[] = [];
  if (rawChannels) {
    const parts = rawChannels
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length > MAX_CHANNELS) {
      return new Response("Too Many Channels", { status: 400 });
    }
    for (const part of parts) {
      if (part === DECORATIONS_CHANNEL) {
        if (!channels.includes(DECORATIONS_CHANNEL)) channels.push(DECORATIONS_CHANNEL);
        continue;
      }
      const match = /^post:([1-9]\d*)$/.exec(part);
      if (!match) {
        return new Response("Bad Channel", { status: 400 });
      }
      const channel = `post:${Number(match[1])}`;
      if (!channels.includes(channel)) channels.push(channel);
    }
  }

  // Auth is optional: logged-in visitors also receive their user channel
  // (notifications); public post and decoration channels are readable without
  // a session. The public decoration channel is a fixed name with no data in
  // the subscription request.
  const token = locals.wpToken || getRequestWpToken(request, cookies);
  if (token) {
    try {
      const userId = await getViewerDatabaseId(token);
      if (userId > 0) channels.push(channelForUser(userId));
    } catch {
      // Invalid/expired token: still allow public channels below.
    }
  }
  if (channels.length === 0) {
    return new Response("Unauthorized", { status: 401 });
  }

  const isDevEnvironment = getDecorationEnvironment(url.hostname) === "dev";
  let cleanup: (() => void) | null = null;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const unsubscribers: Array<() => void> = [];
      let heartbeat: ReturnType<typeof setInterval> | null = null;
      let releasePoller: (() => void) | null = null;
      const onAbort = () => cleanup?.();
      cleanup = () => {
        if (closed) return;
        closed = true;
        if (heartbeat) clearInterval(heartbeat);
        heartbeat = null;
        if (releasePoller) releasePoller();
        releasePoller = null;
        for (const unsubscribe of unsubscribers) unsubscribe();
        unsubscribers.length = 0;
        request.signal.removeEventListener("abort", onAbort);
        try {
          controller.close();
        } catch {
          // already closed
        }
      };
      request.signal.addEventListener("abort", onAbort, { once: true });
      if (request.signal.aborted) {
        cleanup();
        return;
      }
      try {
        controller.enqueue(encoder.encode(": connected\n\n"));
      } catch {
        cleanup();
        return;
      }
      for (const channel of channels) {
        unsubscribers.push(subscribe(channel, controller));
      }
      if (channels.includes(DECORATIONS_CHANNEL) && isDevEnvironment) {
        releasePoller = retainDecorationPoller();
      }
      heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": ping\n\n"));
        } catch {
          // The client disappeared between checks; release the subscriptions.
          cleanup?.();
        }
      }, HEARTBEAT_MS);
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
};
