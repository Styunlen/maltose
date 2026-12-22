"use client";

import * as React from "react";
import { useStore } from "@nanostores/react";
import { themeStore } from "@/stores/theme-store";
import type { SnowIntensity } from "@/stores/decoration-store";

interface Particle {
  x: number;
  y: number;
  depth: number;
  radius: number;
  speed: number;
  drift: number;
  sway: number;
  phase: number;
  alpha: number;
}

const INTENSITY = {
  light: { desktop: 38, mobile: 16, speed: 1, alpha: 0.72, fps: 30 },
  medium: { desktop: 68, mobile: 28, speed: 1.16, alpha: 0.84, fps: 30 },
  heavy: { desktop: 104, mobile: 44, speed: 1.34, alpha: 0.94, fps: 32 },
} as const;

const OCCLUSION_SELECTOR =
  'input:not([type="hidden"]), textarea, select, [contenteditable="true"], [role="dialog"], [data-slot="dialog-content"], [data-slot="popover-content"], [data-slot="drawer-content"]';

/**
 * Continuous, pointer-transparent two-depth snow layer. One rAF loop capped
 * by intensity; pauses on hidden tabs; reduced motion never mounts it.
 */
export default function SnowfallCanvas({ intensity }: { intensity: SnowIntensity }) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const theme = useStore(themeStore);
  const dark =
    theme === "dark" ||
    (theme === null &&
      typeof document !== "undefined" &&
      document.documentElement.classList.contains("dark"));

  React.useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;
    const config = INTENSITY[intensity];
    // A cooler rim keeps the white center visible over light cards.
    const farColor = dark ? "205, 239, 255" : "57, 125, 164";
    const nearColor = dark ? "235, 249, 255" : "255, 255, 255";
    const nearEdge = dark ? "160, 222, 248" : "58, 145, 193";
    const edgeOpacity = dark ? 0.45 : 0.8;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let mobile = width < 768;
    let dpr = 1;
    let particles: Particle[] = [];
    let frame = 0;
    let lastDraw = 0;
    let lastOcclusion = 0;
    let occlusions: Array<{ x: number; y: number; w: number; h: number }> = [];
    let heroNear = true;
    let destroyed = false;

    const createParticle = (initial: boolean): Particle => {
      const depth = Math.random();
      const far = depth < 0.56;
      const baseSpeed = far ? 11 + Math.random() * 15 : 24 + Math.random() * 26;
      return {
        x: Math.random() * width,
        y: initial ? Math.random() * height : -12 - Math.random() * 40,
        depth,
        radius: far ? 0.65 + Math.random() * 1.15 : 1.25 + Math.random() * 1.9,
        speed: baseSpeed * config.speed,
        drift: (Math.random() - 0.5) * 10 * config.speed,
        sway: 4 + Math.random() * 10,
        phase: Math.random() * Math.PI * 2,
        alpha: (far ? 0.32 + Math.random() * 0.28 : 0.55 + Math.random() * 0.35) * config.alpha,
      };
    };

    const particleTarget = () => {
      const base = mobile ? config.mobile : config.desktop;
      const multiplier = heroNear ? 1 : 0.55;
      return Math.max(6, Math.round(base * multiplier));
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const nextMobile = width < 768;
      if (nextMobile !== mobile) {
        mobile = nextMobile;
      }
      dpr = Math.min(window.devicePixelRatio || 1, mobile ? 1.15 : 1.5);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const target = particleTarget();
      if (particles.length === 0) {
        particles = Array.from({ length: target }, () => createParticle(true));
      } else {
        while (particles.length < target) particles.push(createParticle(false));
        if (particles.length > target) particles = particles.slice(0, target);
      }
      lastOcclusion = 0;
    };

    const refreshOcclusion = () => {
      const rects: Array<{ x: number; y: number; w: number; h: number }> = [];
      for (const el of document.querySelectorAll(OCCLUSION_SELECTOR)) {
        if (!(el instanceof HTMLElement)) continue;
        const style = window.getComputedStyle(el);
        if (style.visibility === "hidden" || style.display === "none") continue;
        const rect = el.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) continue;
        if (
          rect.bottom < 0 ||
          rect.top > height ||
          rect.right < 0 ||
          rect.left > width
        ) {
          continue;
        }
        rects.push({
          x: rect.left - 6,
          y: rect.top - 6,
          w: rect.width + 12,
          h: rect.height + 12,
        });
        if (rects.length >= 72) break;
      }
      occlusions = rects;
    };

    const isOccluded = (x: number, y: number) => {
      for (const rect of occlusions) {
        if (
          x >= rect.x &&
          x <= rect.x + rect.w &&
          y >= rect.y &&
          y <= rect.y + rect.h
        ) {
          return true;
        }
      }
      return false;
    };

    const draw = (timestamp: number) => {
      if (destroyed) return;
      frame = window.requestAnimationFrame(draw);
      if (document.hidden) {
        lastDraw = 0;
        return;
      }
      const interval = 1000 / config.fps;
      if (lastDraw && timestamp - lastDraw < interval) return;
      const delta = lastDraw ? Math.min((timestamp - lastDraw) / 1000, 0.08) : interval / 1000;
      lastDraw = timestamp;

      heroNear =
        !!document.querySelector("[data-maltose-home-hero]") &&
        window.scrollY < window.innerHeight * 0.95;
      const target = particleTarget();
      if (particles.length < target) {
        while (particles.length < target) particles.push(createParticle(false));
      } else if (particles.length > target) {
        particles = particles.slice(0, target);
      }
      if (timestamp - lastOcclusion > 500) {
        refreshOcclusion();
        lastOcclusion = timestamp;
      }

      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        p.phase += delta * (0.7 + p.depth * 0.55);
        p.x += (p.drift + Math.sin(p.phase) * p.sway) * delta;
        p.y += p.speed * delta;
        if (p.y > height + 12) {
          p.y = -10 - Math.random() * 24;
          p.x = Math.random() * width;
        }
        if (p.x < -16) p.x = width + 12;
        if (p.x > width + 16) p.x = -12;
        if (isOccluded(p.x, p.y)) continue;
        const contentFactor = heroNear ? 1 : 0.68;
        const alpha = p.alpha * contentFactor;
        if (p.depth < 0.56) {
          ctx.beginPath();
          ctx.fillStyle = `rgba(${farColor}, ${alpha})`;
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.fillStyle = `rgba(${nearEdge}, ${alpha * edgeOpacity})`;
          ctx.arc(p.x, p.y, p.radius * 1.55, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.fillStyle = `rgba(${nearColor}, ${alpha})`;
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const onVisibility = () => {
      if (!document.hidden) lastDraw = 0;
    };
    resize();
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisibility);
    frame = window.requestAnimationFrame(draw);
    return () => {
      destroyed = true;
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [intensity, dark]);

  return (
    <div className="decor-snow-layer" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}
