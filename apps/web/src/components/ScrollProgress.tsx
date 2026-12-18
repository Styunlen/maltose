"use client";

import { useEffect, useRef, useState } from "react";
import { subscribePageScroll } from "@/lib/page-scroll-ticker";

const VISIBLE_THRESHOLD = 200;
const FRAME_INTERVAL_MS = 1000 / 30;

/**
 * Thin reading-progress bar. Deliberately not motion's `useScroll` + `useSpring`:
 * the spring kept a frame loop alive after every scroll event, and the bar is a
 * decorative 2px line. A 30fps rAF writes `scaleX` straight to the DOM; React
 * only re-renders when the bar crosses the visibility threshold.
 */
export default function ScrollProgress() {
  const barRef = useRef<HTMLDivElement | null>(null);
  const visibleRef = useRef(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let maxScroll = -1;
    let lastProgress = -1;

    const measure = (scrollY: number = window.scrollY) => {
      if (maxScroll < 0) {
        maxScroll = Math.max(
          0,
          document.documentElement.scrollHeight - window.innerHeight,
        );
      }
      const progress =
        maxScroll > 0 ? Math.min(1, Math.max(0, scrollY / maxScroll)) : 0;
      if (barRef.current && Math.abs(progress - lastProgress) > 0.0005) {
        lastProgress = progress;
        barRef.current.style.transform = `scaleX(${progress})`;
      }
      const nextVisible = scrollY > VISIBLE_THRESHOLD;
      if (nextVisible !== visibleRef.current) {
        visibleRef.current = nextVisible;
        setVisible(nextVisible);
      }
    };

    const resizeObserver =
      typeof ResizeObserver !== "undefined" && document.body
        ? new ResizeObserver(() => {
            maxScroll = -1;
            measure();
          })
        : null;
    if (resizeObserver && document.body) resizeObserver.observe(document.body);

    const onResize = () => {
      maxScroll = -1;
      measure();
    };
    const onPageLoad = () => {
      resizeObserver?.disconnect();
      if (resizeObserver && document.body) {
        resizeObserver.observe(document.body);
      }
      maxScroll = -1;
      measure();
    };

    measure();
    const unsubscribeScroll = subscribePageScroll(measure, {
      minIntervalMs: FRAME_INTERVAL_MS,
    });
    window.addEventListener("resize", onResize);
    document.addEventListener("astro:page-load", onPageLoad);
    return () => {
      unsubscribeScroll();
      resizeObserver?.disconnect();
      window.removeEventListener("resize", onResize);
      document.removeEventListener("astro:page-load", onPageLoad);
    };
  }, []);
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed top-0 left-0 z-[80] h-0.5 w-full"
      style={{
        opacity: visible ? 1 : 0,
        transition: "opacity 0.3s ease",
      }}
    >
      <div
        ref={barRef}
        className="h-full w-full origin-left"
        style={{
          backgroundColor: "var(--primary)",
          transform: "scaleX(0)",
          transition: "transform 0.1s linear",
        }}
      />
    </div>
  );
}
