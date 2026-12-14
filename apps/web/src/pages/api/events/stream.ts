import type { APIRoute } from "astro";
import { getRequestWpToken } from "@/lib/auth/request-token";
import { getViewerDatabaseId } from "@/lib/notifications";
import { subscribe } from "@/lib/event-bus";

export const prerender = false;

const encoder = new TextEncoder();

export const GET: APIRoute = async ({ request, cookies }) => {
  const token = getRequestWpToken(request, cookies);
  if (!token) {
    return new Response("Unauthorized", { status: 401 });
  }
  let userId = 0;
  try {
    userId = await getViewerDatabaseId(token);
  } catch {
    return new Response("Unauthorized", { status: 401 });
  }
  if (userId <= 0) {
    return new Response("Unauthorized", { status: 401 });
  }

  let cleanup: (() => void) | null = null;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(": connected\n\n"));
      const unsubscribe = subscribe(userId, controller);
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": ping\n\n"));
        } catch {
          // The client disappeared between checks.
        }
      }, 25_000);
      cleanup = () => {
        clearInterval(heartbeat);
        unsubscribe();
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
