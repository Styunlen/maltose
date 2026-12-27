import Lenis from "lenis";
import "lenis/dist/lenis.css";
import type { VirtualScrollData } from "lenis";
import { registerLenisKicker } from "../lib/scroll";
import { eventHitsNestedScroll } from "../lib/nested-scroll";
import {
  normalizeReadingScrollFps,
  readReadingScrollFps,
  SCROLL_FPS_EVENT,
  type ReadingScrollFps,
} from "../lib/reading-scroll-fps";
import {
  initScrollActivity,
  markScrollActivity,
} from "../lib/scroll-activity";

let instance: Lenis | null = null;
let motionPreference: MediaQueryList | null = null;
let desktopPreference: MediaQueryList | null = null;
let rafId = 0;
// Reader-configurable frame cap (Reading settings → 滚动帧率). Default "auto"
// follows the display refresh rate; 60/30 keep 120Hz displays from running
// Lenis + scroll-linked listeners twice as often.
let frameMinIntervalMs = 0;
let appliedScrollFps: ReadingScrollFps | null = null;
let lastFrameTime = 0;

const BASE_DURATION = 1.2;
/** Damped handoff glides for at most this long after an inner scroll takes over. */
const DAMP_DURATION_MS = 150;
/** Cap the outer page's residual drift during a damped handoff. */
const DAMP_CAP = 80;

let settleUntil = 0;
let pointerX = Number.NaN;
let pointerY = Number.NaN;
let pointerTracking = false;

function attachPointerTracking(): void {
  if (pointerTracking) return;
  pointerTracking = true;
  window.addEventListener("pointermove", recordPointer, {
    capture: true,
    passive: true,
  });
}

function detachPointerTracking(): void {
  if (!pointerTracking) return;
  pointerTracking = false;
  window.removeEventListener("pointermove", recordPointer, true);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function applyScrollFrameRate(fps: ReadingScrollFps): void {
  if (fps === appliedScrollFps) return;
  appliedScrollFps = fps;
  frameMinIntervalMs = fps === "auto" ? 0 : 1000 / fps;
  // Let the next rAF establish a fresh interval under the new cap.
  lastFrameTime = 0;
  if (instance) kickLenisRaf();
}

function onScrollFpsChange(event: Event): void {
  const detail = (event as CustomEvent<{ scrollFps?: unknown }>).detail;
  applyScrollFrameRate(normalizeReadingScrollFps(detail?.scrollFps));
}

/** Pure touch devices keep native scrolling: no Lenis, no per-frame rAF. */
function isPureTouch(): boolean {
  return window.matchMedia("(hover: none) and (pointer: coarse)").matches;
}

/**
 * On-demand frame loop. Lenis runs with `autoRaf: false`, so this only ticks
 * while there is scroll work left and parks itself once everything settled.
 */
function frame(time: number): void {
  const lenis = instance;
  if (!lenis) {
    rafId = 0;
    return;
  }
  if (
    frameMinIntervalMs > 0 &&
    lastFrameTime &&
    time - lastFrameTime < frameMinIntervalMs - 1
  ) {
    rafId = window.requestAnimationFrame(frame);
    return;
  }
  lastFrameTime = time;
  if (isLenisAnimating(lenis)) {
    markScrollActivity();
    attachPointerTracking();
  }
  // Native scroll chaining (e.g. wheel over an iframe at its scroll edge) can
  // move the window outside Lenis while a smooth animation is still running.
  // Lenis ignores native scroll events in the "smooth" state and its next raf
  // would write the stale animatedScroll back, making the two drivers fight
  // (visible up/down twitching). Adopt the real position and drop the old
  // target/settle before Lenis writes anything.
  if (
    lenis.isScrolling === "smooth" &&
    Math.abs(window.scrollY - lenis.animatedScroll) > 2
  ) {
    lenis.scrollTo(window.scrollY, { immediate: true, force: true });
    settleUntil = 0;
    const hasMore = isLenisAnimating(lenis);
    if (hasMore) attachPointerTracking();
    else detachPointerTracking();
    rafId = hasMore ? window.requestAnimationFrame(frame) : 0;
    return;
  }
  // Lenis derives each frame's delta from its own last timestamp. After the
  // loop parks (or the tab was hidden) that timestamp is stale, so the first
  // frame back would advance the animation by the whole gap — duration-based
  // scrolls would jump straight to the end. Clamp the gap to one frame.
  if (lenis.time > 0 && time - lenis.time > 100) lenis.time = time - 16.7;
  lenis.raf(time);
  const moving = isLenisAnimating(lenis);
  if (moving) {
    markScrollActivity();
    attachPointerTracking();
  } else {
    detachPointerTracking();
  }
  rafId = moving ? window.requestAnimationFrame(frame) : 0;
}

/** Restart the frame loop after wheel/programmatic input; no-op while running. */
export function kickLenisRaf(): void {
  if (!instance || rafId) return;
  rafId = window.requestAnimationFrame(frame);
}

/**
 * True only while Lenis is actually animating (smooth/damped scroll). Native
 * scroll states ("native") leave no animation work for our rAF loop, even
 * though Lenis briefly keeps a velocity for listeners.
 */
function isLenisAnimating(lenis: Lenis): boolean {
  return (
    lenis.isScrolling === "smooth" ||
    lenis.targetScroll !== lenis.animatedScroll
  );
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/** Stop an in-flight Lenis smooth scroll at the current position. */
function stopLenisImmediately(lenis: Lenis): void {
  // Public immediate scrollTo stops the running animation and syncs
  // target/animated/actual scroll without disabling Lenis (stop() would block
  // the next page scroll).
  lenis.scrollTo(lenis.animatedScroll, { immediate: true, force: true });
}

/**
 * Damped handoff: preserve the current frame velocity for a short ease-out
 * glide to a capped stop point instead of cutting to zero velocity instantly.
 * The nested element still receives the wheel immediately; the outer page just
 * finishes with a short deceleration tail.
 */
function startDampedStop(lenis: Lenis): void {
  const durationSec = DAMP_DURATION_MS / 1000;
  // Lenis velocity is px per frame. For easeOutCubic the initial slope is 3/T,
  // so matching v0 yields D = v0(px/s) * T / 3 = v(px/frame) * 60 * T / 3.
  const drift = clamp(
    (lenis.velocity * 60 * durationSec) / 3,
    -DAMP_CAP,
    DAMP_CAP,
  );
  const current = lenis.animatedScroll;
  if (Math.abs(drift) < 1) {
    stopLenisImmediately(lenis);
    return;
  }
  const rest = clamp(current + drift, 0, lenis.limit);
  if (Math.abs(rest - current) < 0.5) {
    stopLenisImmediately(lenis);
    return;
  }
  // Abandon the old target first, then glide from the current scroll position.
  stopLenisImmediately(lenis);
  settleUntil = performance.now() + DAMP_DURATION_MS + 60;
  lenis.scrollTo(rest, {
    duration: durationSec,
    easing: easeOutCubic,
    force: true,
  });
  kickLenisRaf();
}

function handoffLenisToInner(): void {
  const lenis = instance;
  if (!lenis || !isLenisAnimating(lenis)) return;
  // Repeated nested wheel events while the short settle is already running
  // must not restart it; let the settle finish.
  if (performance.now() < settleUntil) return;
  startDampedStop(lenis);
}

function recordPointer(event: MouseEvent | PointerEvent): void {
  pointerX = event.clientX;
  pointerY = event.clientY;
}

function onWindowWheel(event: WheelEvent): void {
  recordPointer(event);
  kickLenisRaf();
}

/**
 * iframe wheels never reach the parent window, so Lenis's virtualScroll hook
 * cannot see them. Entering an iframe while the page is still gliding is our
 * signal to hand the parent animation off before the iframe slides out from
 * under the pointer. The check is constant-time and skips work while idle.
 *
 * Browsers also emit pointerover for an iframe scrolling under a stationary
 * pointer (e.g. while the page itself is gliding). Only a real pointer move
 * into the iframe should trigger a handoff; otherwise the page would stop the
 * moment it scrolls an iframe beneath the cursor.
 */
function onIframePointerOver(event: PointerEvent): void {
  if (!instance || !isLenisAnimating(instance)) return;
  if (!(event.target instanceof HTMLIFrameElement)) return;
  if (
    Number.isFinite(pointerX) &&
    Number.isFinite(pointerY) &&
    Math.hypot(event.clientX - pointerX, event.clientY - pointerY) < 0.5
  ) {
    return;
  }
  handoffLenisToInner();
}

function isHomeSnapPage(): boolean {
  return (
    document.documentElement.hasAttribute("data-home-snap") &&
    (desktopPreference?.matches ?? false)
  );
}

function shouldUseLenis(): boolean {
  return (
    !motionPreference?.matches && !isPureTouch() && !isHomeSnapPage()
  );
}

function createInstance(): void {
  if (instance) return;
  if (!shouldUseLenis()) {
    window.__lenis = null;
    return;
  }
  lastFrameTime = 0;
  instance = new Lenis({
    duration: BASE_DURATION,
    smoothWheel: true,
    syncTouch: false,
    autoRaf: false,
    stopInertiaOnNavigate: true,
    allowNestedScroll: true,
    virtualScroll: (data: VirtualScrollData) => {
      // A wheel aimed at an inner scrollable should take over: hand the page
      // momentum off (damped settle) and let Lenis's own nested-scroll check
      // pass the event through to native scrolling.
      if (instance && isLenisAnimating(instance)) {
        if (eventHitsNestedScroll(data.event, data.deltaX, data.deltaY)) {
          handoffLenisToInner();
        } else {
          // A new page-level wheel supersedes any damped settle in progress.
          settleUntil = 0;
        }
      }
      return true;
    },
  });
  window.__lenis = instance;
  instance.on("virtual-scroll", kickLenisRaf);
  window.addEventListener("wheel", onWindowWheel, { passive: true });
  document.addEventListener("pointerover", onIframePointerOver, {
    capture: true,
    passive: true,
  });
  registerLenisKicker(kickLenisRaf);
}

function destroyInstance(): void {
  if (rafId) {
    window.cancelAnimationFrame(rafId);
    rafId = 0;
  }
  window.removeEventListener("wheel", onWindowWheel);
  detachPointerTracking();
  document.removeEventListener("pointerover", onIframePointerOver, true);
  registerLenisKicker(null);
  window.__lenis = null;
  lastFrameTime = 0;
  if (!instance) return;
  instance.destroy();
  instance = null;
}

/**
 * Site-wide Lenis (ADR-0041): smoothed wheel on pointer devices, native
 * touch, skipped entirely under reduced motion; kept alive across
 * ClientRouter navigations via the astro lifecycle events.
 */
export function initSmoothScroll(): void {
  if (motionPreference) return;
  initScrollActivity();
  applyScrollFrameRate(readReadingScrollFps());
  window.addEventListener(SCROLL_FPS_EVENT, onScrollFpsChange);
  motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
  desktopPreference = window.matchMedia("(min-width: 768px)");

  const sync = (): void => {
    if (!shouldUseLenis()) destroyInstance();
    else createInstance();
  };

  sync();
  motionPreference.addEventListener("change", sync);
  desktopPreference.addEventListener("change", sync);

  document.addEventListener("astro:before-swap", () => instance?.stop());
  document.addEventListener("astro:after-swap", () => {
    sync();
    instance?.start();
    instance?.resize();
    kickLenisRaf();
  });
  document.addEventListener("astro:page-load", () => {
    sync();
    instance?.resize();
    kickLenisRaf();
  });
}
