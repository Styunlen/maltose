import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { handleSnapVirtualScroll, mountBannerSnap } from "./banner-snap";
import { registerLenisKicker } from "../lib/scroll";

let instance: Lenis | null = null;
let motionPreference: MediaQueryList | null = null;
let rafId = 0;
// Cap smooth-scroll updates at ~60fps. On 120Hz displays every other native
// frame would otherwise re-run Lenis + every scroll-linked listener twice as
// often as a normal site.
const FRAME_MS = 1000 / 60;
let lastFrameTime = 0;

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
  if (lastFrameTime && time - lastFrameTime < FRAME_MS - 1) {
    rafId = window.requestAnimationFrame(frame);
    return;
  }
  lastFrameTime = time;
  // Lenis derives each frame's delta from its own last timestamp. After the
  // loop parks (or the tab was hidden) that timestamp is stale, so the first
  // frame back would advance the animation by the whole gap — duration-based
  // scrolls would jump straight to the end. Clamp the gap to one frame.
  if (lenis.time > 0 && time - lenis.time > 100) lenis.time = time - 16.7;
  lenis.raf(time);
  const moving =
    Boolean(lenis.isScrolling) ||
    Math.abs(lenis.velocity) > 0.01 ||
    lenis.targetScroll !== lenis.animatedScroll;
  rafId = moving ? window.requestAnimationFrame(frame) : 0;
}

/** Restart the frame loop after wheel/programmatic input; no-op while running. */
export function kickLenisRaf(): void {
  if (!instance || rafId) return;
  rafId = window.requestAnimationFrame(frame);
}

function createInstance(): void {
  if (instance) return;
  if (motionPreference?.matches || isPureTouch()) {
    window.__lenis = null;
    return;
  }
  lastFrameTime = 0;
  instance = new Lenis({
    duration: 1.2,
    smoothWheel: true,
    syncTouch: false,
    autoRaf: false,
    stopInertiaOnNavigate: true,
    virtualScroll: handleSnapVirtualScroll,
  });
  window.__lenis = instance;
  instance.on("virtual-scroll", kickLenisRaf);
  window.addEventListener("wheel", kickLenisRaf, { passive: true });
  registerLenisKicker(kickLenisRaf);
}

function destroyInstance(): void {
  if (rafId) {
    window.cancelAnimationFrame(rafId);
    rafId = 0;
  }
  window.removeEventListener("wheel", kickLenisRaf);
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
  motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");

  const sync = (): void => {
    if (motionPreference?.matches || isPureTouch()) destroyInstance();
    else createInstance();
  };

  sync();
  motionPreference.addEventListener("change", sync);

  mountBannerSnap();

  document.addEventListener("astro:before-swap", () => instance?.stop());
  document.addEventListener("astro:after-swap", () => {
    instance?.start();
    instance?.resize();
    kickLenisRaf();
  });
  document.addEventListener("astro:page-load", () => {
    instance?.resize();
    kickLenisRaf();
  });
}
