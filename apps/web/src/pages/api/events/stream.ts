import type { APIRoute } from "astro";
import { getRequestWpToken } from "@/lib/auth/request-token";
import { getViewerDatabaseId } from "@/lib/notifications";
import { channelForUser, subscribe } from "@/lib/event-bus";

export const prerender = false;

const encoder = new TextEncoder();
const MAX_CHANNELS = 20;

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
      const match = /^post:([1-9]\d*)$/.exec(part);
      if (!match) {
        return new Response("Bad Channel", { status: 400 });
      }
      const channel = `post:${Number(match[1])}`;
      if (!channels.includes(channel)) channels.push(channel);
    }
  }

  // Auth is optional: logged-in visitors also receive their user channel
  // (notifications); public post channels are readable without a session.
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

  let cleanup: (() => void) | null = null;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(": connected\n\n"));
      const unsubscribers = channels.map((channel) =>
        subscribe(channel, controller),
      );
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": ping\n\n"));
        } catch {
          // The client disappeared between checks; release the subscriptions.
          cleanup?.();
        }
      }, 25_000);
      cleanup = () => {
        clearInterval(heartbeat);
        for (const unsubscribe of unsubscribers) unsubscribe();
        try {
          controller.close();
        } catch {
          // already closed
        }
      };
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
