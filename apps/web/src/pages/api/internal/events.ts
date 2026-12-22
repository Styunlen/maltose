import type { APIRoute } from "astro";
import { createHash, timingSafeEqual } from "node:crypto";
import { getSafeClientAddress } from "@/lib/client-address";
import { publish, publishMany, publishPostEvent } from "@/lib/event-bus";
import {
  DECORATIONS_CHANNEL,
  DECORATIONS_EVENT,
  invalidateDecorationSource,
} from "@/lib/decorations-server";

export const prerender = false;

function verifySignature(timestamp: string, signature: string): boolean {
  const secret = process.env.WP_GRAPHQL_SECRET_KEY || "";
  if (!secret || !timestamp || !signature) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 60)
    return false;
  const expected = createHash("sha256")
    .update(secret + timestamp)
    .digest("hex");
  const given = signature.toLowerCase();
  if (expected.length !== given.length) return false;
  try {
    return timingSafeEqual(Buffer.from(expected), Buffer.from(given));
  } catch {
    return false;
  }
}

const POST_EVENTS = new Set([
  "comment.created",
  "comment.updated",
  "comment.deleted",
  "reaction.changed",
]);

export const POST: APIRoute = async (context) => {
  // WordPress calls the Astro process directly on loopback. Never expose this
  // ingress publicly, even with a valid signature.
  const ip = getSafeClientAddress(context);
  if (ip && !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(ip)) {
    return new Response(JSON.stringify({ error: "forbidden" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }
  const timestamp = context.request.headers.get("x-maltose-timestamp") || "";
  const signature = context.request.headers.get("x-maltose-signature") || "";
  if (!verifySignature(timestamp, signature)) {
    return new Response(JSON.stringify({ error: "invalid signature" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }
  try {
    interface RawRecipient {
      userId?: unknown;
      data?: unknown;
    }
    interface EventBody {
      type?: unknown;
      recipients?: unknown;
      postId?: unknown;
      event?: unknown;
      eventId?: unknown;
      data?: unknown;
      env?: unknown;
      revision?: unknown;
      fingerprint?: unknown;
      at?: unknown;
    }
    const body = (await context.request.json().catch(() => null)) as
      | EventBody
      | null;

    if (body?.type === "decoration") {
      const env = body.env;
      const revision = Number(body.revision);
      const fingerprint = body.fingerprint;
      if (
        env !== "production" ||
        !Number.isInteger(revision) ||
        revision < 0 ||
        typeof fingerprint !== "string" ||
        !/^[a-f0-9]{16,64}$/.test(fingerprint)
      ) {
        return new Response(JSON.stringify({ error: "invalid decoration event" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }
      invalidateDecorationSource("production");
      publish(DECORATIONS_CHANNEL, DECORATIONS_EVENT, {
        env: "production",
        revision,
        fingerprint,
        at: typeof body.at === "number" && Number.isFinite(body.at) ? body.at : Date.now(),
      });
      return new Response(JSON.stringify({ ok: true, delivered: 1 }), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (body?.type === "post-event") {
      const postId = Number(body.postId);
      const event = typeof body.event === "string" ? body.event : "";
      if (!Number.isInteger(postId) || postId <= 0 || !POST_EVENTS.has(event)) {
        return new Response(JSON.stringify({ error: "invalid post event" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }
      const eventId =
        typeof body.eventId === "string" && body.eventId
          ? body.eventId
          : `${event}:${postId}:${Date.now()}`;
      const data =
        body.data && typeof body.data === "object" && !Array.isArray(body.data)
          ? (body.data as Record<string, unknown>)
          : {};
      publishPostEvent(postId, { eventId, event, data });
      return new Response(JSON.stringify({ ok: true, delivered: 1 }), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      });
    }

    const type =
      typeof body?.type === "string" ? body.type : "notification";
    const raw: RawRecipient[] = Array.isArray(body?.recipients)
      ? (body.recipients as RawRecipient[])
      : [];
    const recipients = raw
      .filter((item) => item != null && Number(item.userId) > 0)
      .slice(0, 500)
      .map((item) => ({ userId: Number(item.userId), data: item.data }));
    if (recipients.length === 0) {
      return new Response(JSON.stringify({ ok: true, delivered: 0 }), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      });
    }
    publishMany(recipients, type);
    return new Response(
      JSON.stringify({ ok: true, delivered: recipients.length }),
      { status: 202, headers: { "Content-Type": "application/json" } },
    );
  } catch {
    return new Response(JSON.stringify({ error: "invalid body" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }
};
