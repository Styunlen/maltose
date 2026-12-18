// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  eventHitsNestedScroll,
  scrollRegionOwnsGesture,
  type ScrollRegionMetrics,
} from "./nested-scroll";

function region(
  overrides: Partial<ScrollRegionMetrics> = {},
): ScrollRegionMetrics {
  return {
    overflowX: "visible",
    overflowY: "auto",
    scrollWidth: 100,
    scrollHeight: 500,
    clientWidth: 100,
    clientHeight: 200,
    scrollLeft: 0,
    scrollTop: 100,
    overscrollBehaviorX: "auto",
    overscrollBehaviorY: "auto",
    ...overrides,
  };
}

describe("scrollRegionOwnsGesture", () => {
  it("lets a mid-list vertical region consume wheel in both directions", () => {
    const metrics = region();
    expect(scrollRegionOwnsGesture(metrics, 0, 100)).toBe(true);
    expect(scrollRegionOwnsGesture(metrics, 0, -100)).toBe(true);
  });

  it("hands the gesture back to the page at edges when overscroll is auto", () => {
    const top = region({ scrollTop: 0 });
    const bottom = region({ scrollTop: 300 });
    expect(scrollRegionOwnsGesture(top, 0, -100)).toBe(false);
    expect(scrollRegionOwnsGesture(bottom, 0, 100)).toBe(false);
    // Still owns the direction that can move inward.
    expect(scrollRegionOwnsGesture(top, 0, 100)).toBe(true);
    expect(scrollRegionOwnsGesture(bottom, 0, -100)).toBe(true);
  });

  it("keeps the gesture at the edge when overscroll-behavior is not auto", () => {
    expect(
      scrollRegionOwnsGesture(
        region({ scrollTop: 0, overscrollBehaviorY: "contain" }),
        0,
        -100,
      ),
    ).toBe(true);
    expect(
      scrollRegionOwnsGesture(
        region({ scrollTop: 300, overscrollBehaviorY: "none" }),
        0,
        100,
      ),
    ).toBe(true);
  });

  it("treats horizontal overflow separately from vertical overflow", () => {
    const chips = region({
      overflowX: "auto",
      scrollWidth: 600,
      clientWidth: 300,
      scrollHeight: 40,
      clientHeight: 40,
      scrollLeft: 50,
    });
    expect(scrollRegionOwnsGesture(chips, 60, 0)).toBe(true);
    expect(scrollRegionOwnsGesture(chips, -60, 0)).toBe(true);
    expect(scrollRegionOwnsGesture(chips, 0, 80)).toBe(false);
  });

  it("ignores non-scrollable, hidden-overflow and empty gestures", () => {
    expect(
      scrollRegionOwnsGesture(
        region({ scrollHeight: 200, clientHeight: 200 }),
        0,
        100,
      ),
    ).toBe(false);
    expect(
      scrollRegionOwnsGesture(region({ overflowY: "hidden" }), 0, 100),
    ).toBe(false);
    expect(scrollRegionOwnsGesture(region(), 0, 0)).toBe(false);
  });
});

describe("eventHitsNestedScroll", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  function wheelOn(target: Element, deltaX: number, deltaY: number): boolean {
    let result = false;
    const listener = (event: Event) => {
      result = eventHitsNestedScroll(event, deltaX, deltaY);
    };
    target.addEventListener("wheel", listener);
    target.dispatchEvent(
      new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        deltaX,
        deltaY,
      }),
    );
    target.removeEventListener("wheel", listener);
    return result;
  }

  it("returns true when an ancestor opts out with data-lenis-prevent*", () => {
    const scroll = document.createElement("div");
    scroll.setAttribute("data-lenis-prevent", "");
    const child = document.createElement("span");
    scroll.appendChild(child);
    document.body.appendChild(scroll);
    expect(wheelOn(child, 0, 120)).toBe(true);
  });

  it("respects directional prevent attributes", () => {
    const horizontal = document.createElement("div");
    horizontal.setAttribute("data-lenis-prevent-horizontal", "");
    const child = document.createElement("span");
    horizontal.appendChild(child);
    document.body.appendChild(horizontal);
    expect(wheelOn(child, 80, 0)).toBe(true);
    expect(wheelOn(child, 0, 80)).toBe(false);
  });

  it("returns false for ordinary page content", () => {
    const plain = document.createElement("div");
    const child = document.createElement("span");
    plain.appendChild(child);
    document.body.appendChild(plain);
    expect(wheelOn(child, 0, 120)).toBe(false);
  });
});
