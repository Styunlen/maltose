/**
 * One EventSource per page, shared across Astro islands.
 *
 * The state lives on `window` (not module scope) because each Astro island
 * can evaluate this module in its own bundle. Notifications subscribe with no
 * explicit channel (the server adds `user:<id>` when the cookie is valid);
 * article comments subscribe to `post:<id>`. Changing the channel set
 * reconnects, and the stream closes while the tab is hidden.
 */

export type SSEListener = (event: string, data: unknown) => void;

interface Registration {
  channels: readonly string[];
  listener: SSEListener;
}

interface SSEState {
  registrations: Set<Registration>;
  source: EventSource | null;
  url: string;
  visibilityBound: boolean;
  authId?: string | null;
  onVisibility: () => void;
}

const STATE_KEY = "__maltoseSSEState";

function getState(): SSEState | null {
  if (typeof window === "undefined") return null;
  const holder = window as unknown as Record<string, SSEState | undefined>;
  if (!holder[STATE_KEY]) {
    holder[STATE_KEY] = {
      registrations: new Set(),
      source: null,
      url: "",
      visibilityBound: false,
      onVisibility: () => refresh(holder[STATE_KEY]!),
    };
  }
  return holder[STATE_KEY]!;
}

function closeSource(state: SSEState): void {
  if (state.source) {
    state.source.close();
    state.source = null;
    state.url = "";
  }
}

function computeUrl(state: SSEState): string {
  const channels = new Set<string>();
  for (const reg of state.registrations) {
    for (const channel of reg.channels) channels.add(channel);
  }
  if (channels.size === 0) return "/api/events/stream";
  const list = [...channels].sort();
  return `/api/events/stream?channels=${encodeURIComponent(list.join(","))}`;
}

function dispatch(state: SSEState, event: string, data: unknown): void {
  for (const reg of [...state.registrations]) {
    try {
      reg.listener(event, data);
    } catch {
      // One bad listener must not break the shared stream.
    }
  }
}

function handleMessage(state: SSEState, event: Event): void {
  const message = event as MessageEvent<string>;
  let data: unknown = null;
  try {
    data = JSON.parse(message.data);
  } catch {
    return;
  }
  dispatch(state, message.type, data);
}

function refresh(state: SSEState): void {
  if (state.registrations.size === 0) {
    closeSource(state);
    if (state.visibilityBound) {
      document.removeEventListener("visibilitychange", state.onVisibility);
      state.visibilityBound = false;
    }
    return;
  }
  if (!state.visibilityBound) {
    document.addEventListener("visibilitychange", state.onVisibility);
    state.visibilityBound = true;
  }
  if (document.visibilityState === "hidden") {
    closeSource(state);
    return;
  }
  const url = computeUrl(state);
  if (state.source && state.url === url && state.source.readyState !== EventSource.CLOSED) {
    return;
  }
  closeSource(state);
  if (typeof EventSource === "undefined") {
    dispatch(state, "error", null);
    return;
  }
  try {
    const source = new EventSource(url);
    state.source = source;
    state.url = url;
    source.onopen = () => dispatch(state, "open", null);
    source.onerror = () => dispatch(state, "error", null);
    source.addEventListener("notification", (event) => handleMessage(state, event));
    source.addEventListener("post-event", (event) => handleMessage(state, event));
    source.addEventListener("decoration", (event) => handleMessage(state, event));
  } catch {
    dispatch(state, "error", null);
  }
}

/**
 * Reconnect the shared stream when the signed-in user changes (or logs out).
 * The server resolves the user channel from the cookie at connect time, so an
 * existing connection keeps the previous user's channel until it is replaced.
 */
export function syncSSEAuth(authId: string | null): void {
  const state = getState();
  if (!state) return;
  if (state.authId === authId) return;
  const hadSource = state.source !== null;
  state.authId = authId;
  if (!hadSource) return;
  closeSource(state);
  refresh(state);
}

export function subscribeSSE(
  channels: readonly string[],
  listener: SSEListener,
): () => void {
  const state = getState();
  if (!state) return () => undefined;
  const registration: Registration = { channels: [...channels], listener };
  state.registrations.add(registration);
  refresh(state);
  return () => {
    state.registrations.delete(registration);
    refresh(state);
  };
}
