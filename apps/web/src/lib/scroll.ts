import type Lenis from "lenis";

/**
 * Shared programmatic-scroll helpers (ADR-0041). They prefer the site-wide
 * Lenis instance so programmatic jumps match the smoothed scroll feel, and
 * fall back to native scrolling when Lenis is absent (reduced motion).
 */

/**
 * The smooth-scroll controller runs Lenis with `autoRaf: false` and only
 * animates while its own loop is awake, so programmatic scrolls must wake it
 * first. The controller registers its kicker at init; the `null` default keeps
 * this module free of a runtime import from `src/scripts/smooth-scroll.ts`.
 */
let kicker: (() => void) | null = null;

/** @internal Called by `src/scripts/smooth-scroll.ts` when the instance changes. */
export function registerLenisKicker(kick: (() => void) | null): void {
  kicker = kick;
}

/** Wake the on-demand Lenis frame loop, if a Lenis instance is alive. */
export function kickLenisRaf(): void {
  kicker?.();
}

function getLenis(): Lenis | null {
  return window.__lenis ?? null;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Scroll the document to `top`, optionally jumping instantly. */
export function scrollToY(
  top: number,
  options: {
    immediate?: boolean;
    duration?: number;
    onComplete?: () => void;
  } = {},
): void {
  const lenis = getLenis();
  if (lenis) {
    kickLenisRaf();
    lenis.scrollTo(top, {
      immediate: options.immediate === true,
      duration: options.duration,
      onComplete: options.onComplete,
    });
    return;
  }
  window.scrollTo({
    top,
    behavior: options.immediate || prefersReducedMotion() ? "auto" : "smooth",
  });
  if (options.onComplete) {
    window.setTimeout(options.onComplete, 800);
  }
}

/** Scroll the document back to the top. */
export function scrollToTop(options: { immediate?: boolean } = {}): void {
  scrollToY(0, options);
}

/**
 * Scroll a page-level element into view. Inner scroll containers are left
 * alone — callers that need those keep their native `scrollIntoView`.
 */
export function scrollToElement(
  element: Element | null | undefined,
  options: {
    block?: "start" | "center";
    offset?: number;
    immediate?: boolean;
  } = {},
): void {
  if (!element) return;
  const block = options.block ?? "center";
  const offset = options.offset ?? 0;
  const rect = element.getBoundingClientRect();
  const top =
    window.scrollY +
    rect.top -
    (block === "center"
      ? Math.max(0, (window.innerHeight - rect.height) / 2)
      : 0) -
    offset;
  scrollToY(top, { immediate: options.immediate });
}
