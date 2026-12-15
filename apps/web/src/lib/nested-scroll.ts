/**
 * Nested scroll ownership helpers shared by the site-wide Lenis setup and the
 * home-hero banner-snap controller.
 *
 * Lenis has its own internal `hasNestedScroll` check (enabled by
 * `allowNestedScroll: true`), but banner-snap runs as an independent wheel
 * listener and as Lenis's `virtualScroll` hook (which Lenis calls *before* its
 * own nested-scroll check). It must therefore run the same decision itself so
 * wheel events aimed at inner scrollables (emoji picker, notification list,
 * dialogs, horizontal chip rows) are never intercepted or rewritten.
 */

export interface ScrollRegionMetrics {
  overflowX: string;
  overflowY: string;
  scrollWidth: number;
  scrollHeight: number;
  clientWidth: number;
  clientHeight: number;
  scrollLeft: number;
  scrollTop: number;
  overscrollBehaviorX: string;
  overscrollBehaviorY: string;
}

const SCROLLABLE_OVERFLOW = new Set(["auto", "overlay", "scroll"]);

/**
 * Pure rule: should this scroll region consume the wheel gesture instead of
 * letting the page scroll?
 *
 * Mirrors Lenis's `hasNestedScroll`: the region must overflow in the gesture
 * orientation and have room to move that way. At an edge, a non-`auto`
 * `overscroll-behavior` (contain/none) keeps the gesture in the region;
 * `auto` lets it chain to the page.
 */
export function scrollRegionOwnsGesture(
  metrics: ScrollRegionMetrics,
  deltaX: number,
  deltaY: number,
): boolean {
  if (deltaX === 0 && deltaY === 0) return false;
  const horizontal = Math.abs(deltaX) >= Math.abs(deltaY);

  if (horizontal) {
    if (!SCROLLABLE_OVERFLOW.has(metrics.overflowX)) return false;
    const maxScroll = metrics.scrollWidth - metrics.clientWidth;
    if (maxScroll <= 0) return false;
    const scroll = Math.round(metrics.scrollLeft);
    if (
      metrics.overscrollBehaviorX !== "auto" &&
      (scroll >= maxScroll || scroll <= 0)
    ) {
      return true;
    }
    return deltaX > 0 ? scroll < maxScroll : scroll > 0;
  }

  if (!SCROLLABLE_OVERFLOW.has(metrics.overflowY)) return false;
  const maxScroll = metrics.scrollHeight - metrics.clientHeight;
  if (maxScroll <= 0) return false;
  const scroll = Math.round(metrics.scrollTop);
  if (
    metrics.overscrollBehaviorY !== "auto" &&
    (scroll >= maxScroll || scroll <= 0)
  ) {
    return true;
  }
  return deltaY > 0 ? scroll < maxScroll : scroll > 0;
}

/**
 * DOM adapter: walk the event path and return true when any element either
 * opts out with `data-lenis-prevent*` or is a nested scroll region that should
 * own this wheel gesture.
 */
export function eventHitsNestedScroll(
  event: Event,
  deltaX: number,
  deltaY: number,
): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  const path =
    typeof event.composedPath === "function" ? event.composedPath() : [];
  const horizontal = Math.abs(deltaX) >= Math.abs(deltaY);

  for (const node of path) {
    if (!(node instanceof HTMLElement)) continue;
    if (node === document.documentElement || node === document.body) continue;

    if (
      node.hasAttribute("data-lenis-prevent") ||
      node.hasAttribute("data-lenis-prevent-wheel") ||
      (horizontal
        ? node.hasAttribute("data-lenis-prevent-horizontal")
        : node.hasAttribute("data-lenis-prevent-vertical"))
    ) {
      return true;
    }

    const style = window.getComputedStyle(node);
    const overflow = horizontal ? style.overflowX : style.overflowY;
    if (!SCROLLABLE_OVERFLOW.has(overflow)) continue;

    const owns = scrollRegionOwnsGesture(
      {
        overflowX: style.overflowX,
        overflowY: style.overflowY,
        scrollWidth: node.scrollWidth,
        scrollHeight: node.scrollHeight,
        clientWidth: node.clientWidth,
        clientHeight: node.clientHeight,
        scrollLeft: node.scrollLeft,
        scrollTop: node.scrollTop,
        overscrollBehaviorX: style.overscrollBehaviorX,
        overscrollBehaviorY: style.overscrollBehaviorY,
      },
      deltaX,
      deltaY,
    );
    if (owns) return true;
  }
  return false;
}
