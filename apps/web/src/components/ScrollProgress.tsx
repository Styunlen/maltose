"use client";

import { useEffect, useRef, useState } from "react";

const VISIBLE_THRESHOLD = 200;
const FRAME_MS = 1000 / 30;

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
    let raf = 0;
    let last = 0;

    const measure = () => {
      const max =
        document.documentElement.scrollHeight - window.innerHeight;
      const progress =
        max > 0
          ? Math.min(1, Math.max(0, window.scrollY / max))
          : 0;
      if (barRef.current) {
        barRef.current.style.transform = `scaleX(${progress})`;
      }
      const nextVisible = window.scrollY > VISIBLE_THRESHOLD;
      if (nextVisible !== visibleRef.current) {
        visibleRef.current = nextVisible;
        setVisible(nextVisible);
      }
    };

    const schedule = () => {
      if (raf) return;
      raf = window.requestAnimationFrame((now) => {
        raf = 0;
        if (now - last < FRAME_MS) {
          // One trailing frame captures the final position when the scroll
          // stops between two 30fps ticks.
          raf = window.requestAnimationFrame((next) => {
            raf = 0;
            last = next;
            measure();
          });
          return;
        }
        last = now;
        measure();
      });
    };

    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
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
