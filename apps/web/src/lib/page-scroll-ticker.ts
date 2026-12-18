/**
 * Shared page-level scroll scheduler.
 *
 * One passive window scroll listener + one rAF loop fan out the current
 * window.scrollY to all React scroll consumers (progress bars, header/rail
 * chrome). State lives on `window` so islands created from separate bundles
 * still share the single listener.
 */

type ScrollCallback = (scrollY: number) => void;

interface ScrollSubscriber {
  callback: ScrollCallback;
  minInterval: number;
  lastRun: number;
  pending: boolean;
}

interface ScrollTickerState {
  subscribers: Set<ScrollSubscriber>;
  rafId: number;
  listening: boolean;
}

const STATE_KEY = "__maltosePageScrollTicker";

function getState(): ScrollTickerState | null {
  if (typeof window === "undefined") return null;
  const holder = window as unknown as Record<string, ScrollTickerState | undefined>;
  if (!holder[STATE_KEY]) {
    holder[STATE_KEY] = {
      subscribers: new Set(),
      rafId: 0,
      listening: false,
    };
  }
  return holder[STATE_KEY]!;
}

function frame(state: ScrollTickerState, now: number): void {
  state.rafId = 0;
  if (state.subscribers.size === 0) return;
  const y = window.scrollY;
  let hasPending = false;
  for (const subscriber of [...state.subscribers]) {
    if (!state.subscribers.has(subscriber)) continue;
    if (now - subscriber.lastRun >= subscriber.minInterval - 1) {
      subscriber.lastRun = now;
      subscriber.pending = false;
      try {
        subscriber.callback(y);
      } catch {
        // One failing scroll subscriber must not stall the others.
      }
    } else {
      subscriber.pending = true;
      hasPending = true;
    }
  }
  if (hasPending) {
    state.rafId = window.requestAnimationFrame((next) => frame(state, next));
  }
}

function schedule(state: ScrollTickerState): void {
  if (state.rafId) return;
  state.rafId = window.requestAnimationFrame((now) => frame(state, now));
}

function onScroll(): void {
  const state = getState();
  if (!state || state.subscribers.size === 0) return;
  schedule(state);
}

export function subscribePageScroll(
  callback: ScrollCallback,
  options: { minIntervalMs?: number } = {},
): () => void {
  const state = getState();
  if (!state) return () => undefined;
  const subscriber: ScrollSubscriber = {
    callback,
    minInterval: Math.max(0, options.minIntervalMs ?? 0),
    lastRun: 0,
    pending: false,
  };
  state.subscribers.add(subscriber);
  if (!state.listening) {
    state.listening = true;
    window.addEventListener("scroll", onScroll, { passive: true });
  }
  return () => {
    state.subscribers.delete(subscriber);
    if (state.subscribers.size === 0) {
      if (state.listening) {
        window.removeEventListener("scroll", onScroll);
        state.listening = false;
      }
      if (state.rafId) {
        window.cancelAnimationFrame(state.rafId);
        state.rafId = 0;
      }
    }
  };
}
