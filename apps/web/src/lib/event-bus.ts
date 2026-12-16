/**
 * Per-process SSE fan-out with an optional shared cross-worker backend.
 *
 * One browser connection (`/api/events/stream`) can subscribe to several
 * channels: `user:<id>` for notifications (server-added when authenticated)
 * and `post:<id>` for public comment/reaction events. WordPress posts signed
 * events to `/api/internal/events`; the route publishes into the matching
 * channel.
 *
 * Backend selection mirrors the GraphQL cache setting (`GRAPHQL_CACHE_DRIVER`):
 *   - memory (default): in-process Map only — single worker;
 *   - lmdb: shared LMDB event log (`sse-bus` sub-db, same env as cache);
 *   - redis: Redis Pub/Sub (`maltose:sse:*`).
 * Shared backends relay events to peer workers; local delivery stays immediate
 * and synchronous, and failures fall back to in-memory delivery.
 */

import { randomUUID } from "node:crypto";
import {
  createSharedBackendFromEnv,
  type RemoteEvent,
  type SharedBackendOptions,
  type SharedEventBusBackend,
} from "./event-bus-shared";

type Client = ReadableStreamDefaultController<Uint8Array>;

export type { SharedEventBusBackend, SharedBackendOptions };

const encoder = new TextEncoder();

interface LocalSubscription {
  channel: string;
  controller: Client;
  active: boolean;
}

export interface EventBusOptions {
  /** Explicit backend (or null to force in-process). */
  backend?: SharedEventBusBackend | null;
  /** Custom lazy factory; wins over shared options. */
  backendFactory?: () => SharedEventBusBackend | null;
  /** Options forwarded to createSharedBackendFromEnv when no backend given. */
  shared?: SharedBackendOptions;
  /** Instance id used to ignore our own relayed events. */
  origin?: string;
}

export interface EventBus {
  subscribe(channel: string, controller: Client): () => void;
  publish(channel: string, event: string, data: unknown): void;
  publishUser(userId: number, event: string, data: unknown): void;
  publishPostEvent(
    postId: number,
    payload: { eventId: string; event: string; data: unknown },
  ): void;
  publishMany(
    recipients: Array<{ userId: number; data: unknown }>,
    type?: string,
  ): void;
  onlineUserCount(): number;
  close(): void;
}

export function channelForUser(userId: number): string {
  return `user:${userId}`;
}

export function channelForPost(postId: number): string {
  return `post:${postId}`;
}

class LocalEventBus implements EventBus {
  private readonly origin: string;
  private readonly channels = new Map<string, Set<LocalSubscription>>();
  private totalSubscribers = 0;
  private backend: SharedEventBusBackend | null | undefined;
  private backendFactory: (() => SharedEventBusBackend | null) | null;
  private backendListening = false;

  constructor(options: EventBusOptions = {}) {
    this.origin = options.origin ?? randomUUID();
    if ("backend" in options) {
      this.backend = options.backend ?? null;
      this.backendFactory = null;
    } else {
      this.backend = undefined;
      const factory =
        options.backendFactory ??
        (() => createSharedBackendFromEnv(options.shared));
      this.backendFactory = factory;
    }
  }

  private getBackend(): SharedEventBusBackend | null {
    if (this.backend === undefined) {
      try {
        this.backend = this.backendFactory?.() ?? null;
      } catch {
        this.backend = null;
      }
      this.backendFactory = null;
    }
    return this.backend;
  }

  private attachBackendListener(): void {
    if (this.backendListening) return;
    const backend = this.getBackend();
    if (!backend) return;
    try {
      backend.setListener((message: RemoteEvent) => {
        if (message.origin === this.origin) return;
        this.deliverLocal(message.channel, message.event, message.data);
      });
      this.backendListening = true;
    } catch {
      // Fail open: keep local delivery only.
    }
  }

  private detachBackendListener(): void {
    if (!this.backendListening) return;
    this.backendListening = false;
    try {
      this.getBackend()?.setListener(null);
    } catch {
      // ignore
    }
  }

  private removeSubscription(sub: LocalSubscription): void {
    const set = this.channels.get(sub.channel);
    if (set) {
      set.delete(sub);
      if (set.size === 0) this.channels.delete(sub.channel);
    }
    this.totalSubscribers = Math.max(0, this.totalSubscribers - 1);
    if (this.totalSubscribers === 0) this.detachBackendListener();
  }

  private deliverLocal(channel: string, event: string, data: unknown): void {
    const set = this.channels.get(channel);
    if (!set || set.size === 0) return;
    let payload: Uint8Array;
    try {
      payload = encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
      return;
    }
    for (const sub of [...set]) {
      try {
        sub.controller.enqueue(payload);
      } catch {
        if (sub.active) {
          sub.active = false;
          this.removeSubscription(sub);
        }
      }
    }
  }

  subscribe(channel: string, controller: Client): () => void {
    const sub: LocalSubscription = { channel, controller, active: true };
    const set = this.channels.get(channel) ?? new Set<LocalSubscription>();
    set.add(sub);
    this.channels.set(channel, set);
    const wasEmpty = this.totalSubscribers === 0;
    this.totalSubscribers++;
    if (wasEmpty) this.attachBackendListener();
    return () => {
      if (!sub.active) return;
      sub.active = false;
      this.removeSubscription(sub);
    };
  }

  publish(channel: string, event: string, data: unknown): void {
    this.deliverLocal(channel, event, data);
    const backend = this.getBackend();
    if (!backend) return;
    try {
      backend.publish(channel, event, data, this.origin);
    } catch {
      // Local delivery already happened; peer delivery is best-effort.
    }
  }

  publishUser(userId: number, event: string, data: unknown): void {
    if (userId > 0) this.publish(channelForUser(userId), event, data);
  }

  publishPostEvent(
    postId: number,
    payload: { eventId: string; event: string; data: unknown },
  ): void {
    if (postId <= 0) return;
    this.publish(channelForPost(postId), "post-event", {
      eventId: payload.eventId,
      event: payload.event,
      postId,
      data: payload.data,
    });
  }

  publishMany(
    recipients: Array<{ userId: number; data: unknown }>,
    type = "notification",
  ): void {
    for (const recipient of recipients) {
      if (recipient?.userId > 0) {
        this.publishUser(recipient.userId, type, recipient.data);
      }
    }
  }

  onlineUserCount(): number {
    return this.channels.size;
  }

  close(): void {
    this.detachBackendListener();
    try {
      this.getBackend()?.close?.();
    } catch {
      // ignore
    }
  }
}

export function createEventBus(options: EventBusOptions = {}): EventBus {
  return new LocalEventBus(options);
}

let defaultBus: EventBus | null = null;

function bus(): EventBus {
  if (!defaultBus) defaultBus = createEventBus();
  return defaultBus;
}

export function subscribe(channel: string, controller: Client): () => void {
  return bus().subscribe(channel, controller);
}

export function publish(channel: string, event: string, data: unknown): void {
  bus().publish(channel, event, data);
}

export function publishUser(
  userId: number,
  event: string,
  data: unknown,
): void {
  bus().publishUser(userId, event, data);
}

export function publishPostEvent(
  postId: number,
  payload: { eventId: string; event: string; data: unknown },
): void {
  bus().publishPostEvent(postId, payload);
}

export function publishMany(
  recipients: Array<{ userId: number; data: unknown }>,
  type = "notification",
): void {
  bus().publishMany(recipients, type);
}

export function onlineUserCount(): number {
  return bus().onlineUserCount();
}
