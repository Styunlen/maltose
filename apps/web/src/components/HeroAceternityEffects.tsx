"use client";

import { useEffect, useRef, useState } from "react";
import { BackgroundBeams } from "@/components/ui/background-beams";
import { DottedGlowBackground } from "@/components/ui/dotted-glow-background";
import {
  isScrollActivityActive,
  subscribeScrollActivity,
} from "@/lib/scroll-activity";

// Ambient hero effects only need to run for a moment: play for this long after
// the hero becomes active, then park on a static frame so an idle homepage does
// no continuous canvas/SVG work (ADR-0056). Pointer-enter restarts the window.
const PLAY_MS = 6000;

function getInitialEnabled(): boolean {
  if (typeof window === "undefined") return false;
  // The banner (and its effects) is desktop-only (ADR-0045) — never start the
  // canvas loops on phones where the hero is display:none.
  if (window.matchMedia("(max-width: 767px)").matches) return false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return false;
  }
  return document.documentElement.dataset.maltoseHomeEffects !== "off";
}

export default function HeroAceternityEffects() {
  const [enabled, setEnabled] = useState(getInitialEnabled);
  const [isVisible, setIsVisible] = useState(true);
  // `active` drives playback; when false the effects keep their last frame.
  const [active, setActive] = useState(true);
  // Park canvas/SVG loops while the page is actively scrolling.
  const [scrollPaused, setScrollPaused] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const sync = () => setScrollPaused(isScrollActivityActive());
    sync();
    return subscribeScrollActivity((scrolling) => setScrollPaused(scrolling));
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      setEnabled(
        window.matchMedia("(min-width: 768px)").matches &&
          !media.matches &&
          document.documentElement.dataset.maltoseHomeEffects !== "off",
      );
    };
    const observer = new MutationObserver(update);

    update();
    media.addEventListener("change", update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-maltose-home-effects"],
    });

    return () => {
      media.removeEventListener("change", update);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const hero = document.querySelector("[data-maltose-home-hero]");
    if (!(hero instanceof HTMLElement)) return;

    const visibilityObserver = new IntersectionObserver(
      ([entry]) => setIsVisible(entry?.isIntersecting ?? false),
      { threshold: 0.01 },
    );
    visibilityObserver.observe(hero);

    return () => visibilityObserver.disconnect();
  }, []);

  // Play on mount / on re-entering the viewport / on pointer-enter, then stop
  // after PLAY_MS. Leaving the hero (pointerleave) deliberately does not restart
  // or pause anything: the timer keeps running. Off-screen or disabled tears the
  // timer down so a parked page cannot keep waking up.
  useEffect(() => {
    const clear = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    if (!enabled || !isVisible) {
      clear();
      return;
    }

    const hero = document.querySelector("[data-maltose-home-hero]");

    const restart = () => {
      setActive(true);
      clear();
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        setActive(false);
      }, PLAY_MS);
    };

    const onPointerEnter = () => restart();

    restart();
    hero?.addEventListener("pointerenter", onPointerEnter);

    return () => {
      hero?.removeEventListener("pointerenter", onPointerEnter);
      clear();
    };
  }, [enabled, isVisible]);

  if (!enabled || !isVisible) return null;

  return (
    <div className="hero-aceternity-effects" aria-hidden="true">
      <DottedGlowBackground
        className="hero-dotted-glow"
        gap={32}
        radius={1.2}
        color="transparent"
        darkColor="transparent"
        glowColor="transparent"
        darkGlowColor="transparent"
        colorLightVar="--home-dot-color"
        colorDarkVar="--home-dot-color-dark"
        glowColorLightVar="--home-glow-color"
        glowColorDarkVar="--home-glow-color-dark"
        opacity={0.48}
        speedMin={0.25}
        speedMax={0.75}
        speedScale={0.65}
        paused={!active || scrollPaused}
      />
      <BackgroundBeams
        className="hero-background-beams"
        paused={!active || scrollPaused}
      />
    </div>
  );
}
