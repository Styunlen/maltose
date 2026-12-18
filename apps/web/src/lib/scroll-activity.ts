/**
 * Shared page scroll activity signal.
 *
 * One passive window scroll listener (plus marks from the Lenis frame loop)
 * drives a single `html[data-maltose-scrolling]` attribute. Components and CSS
 * use it to park expensive scroll-time work (fixed glass blur, Live2D/hero
 * effects) without toggling DOM every frame. State lives on `window` so every
 * island bundle shares the same listeners and timers.
 */

const STATE_KEY = "__maltoseScrollActivity";
const IDLE_MS = 140;

type ActivityListener = (active: boolean) => void;

interface ScrollActivityState {
  active: boolean;
  lastMark: number;
  timeout: number | null;
  initialized: boolean;
  listeners: Set<ActivityListener>;
  onScroll: () => void;
}

function getState(): ScrollActivityState | null {
  if (typeof window === "undefined") return null;
  const holder = window as unknown as Record<string, ScrollActivityState | undefined>;
  if (!holder[STATE_KEY]) {
    const state: ScrollActivityState = {
      active: false,
      lastMark: 0,
      timeout: null,
      initialized: false,
      listeners: new Set(),
      onScroll: () => markScrollActivity(),
    };
    holder[STATE_KEY] = state;
  }
  return holder[STATE_KEY]!;
}

function emit(state: ScrollActivityState, active: boolean): void {
  if (state.active === active) return;
  state.active = active;
  const root = document.documentElement;
  if (active) root.dataset.maltoseScrolling = "true";
  else delete root.dataset.maltoseScrolling;
  for (const listener of [...state.listeners]) {
    try {
      listener(active);
    } catch {
      // One broken subscriber must not block others.
    }
  }
}

function scheduleIdle(state: ScrollActivityState): void {
  if (state.timeout !== null) return;
  const check = () => {
    const remaining = IDLE_MS - (Date.now() - state.lastMark);
    if (state.active && remaining > 0) {
      state.timeout = window.setTimeout(check, remaining);
      return;
    }
    state.timeout = null;
    emit(state, false);
  };
  state.timeout = window.setTimeout(check, IDLE_MS);
}

/** Mark scroll motion (called from window scroll listener / Lenis frame). */
export function markScrollActivity(): void {
  const state = getState();
  if (!state) return;
  state.lastMark = Date.now();
  if (!state.active) emit(state, true);
  scheduleIdle(state);
}

export function initScrollActivity(): void {
  const state = getState();
  if (!state || state.initialized) return;
  state.initialized = true;
  window.addEventListener("scroll", state.onScroll, { passive: true });
}

export function isScrollActivityActive(): boolean {
  return getState()?.active ?? false;
}

export function subscribeScrollActivity(
  listener: ActivityListener,
): () => void {
  const state = getState();
  if (!state) return () => undefined;
  initScrollActivity();
  state.listeners.add(listener);
  return () => {
    state.listeners.delete(listener);
  };
}

// Test-only reset.
export function resetScrollActivityForTests(): void {
  if (typeof window === "undefined") return;
  const holder = window as unknown as Record<string, ScrollActivityState | undefined>;
  const state = holder[STATE_KEY];
  if (state?.initialized) {
    window.removeEventListener("scroll", state.onScroll);
  }
  if (state?.timeout !== null && state?.timeout !== undefined) {
    window.clearTimeout(state.timeout);
  }
  delete holder[STATE_KEY];
  delete document.documentElement.dataset.maltoseScrolling;
}
