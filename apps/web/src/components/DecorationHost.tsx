"use client";

import * as React from "react";
import { useStore } from "@nanostores/react";
import {
  advanceSnapshotTo,
  type DecorationSnapshot,
} from "@maltose/core/decorations";
import {
  applyDecorationSnapshot,
  clearDecorationPreviewState,
  decorationStore,
  setDecorationReducedMotion,
  syncDecorationDocument,
} from "@/stores/decoration-store";
import { subscribeSSE } from "@/lib/sse-client";
import {
  rememberDecorationPalette,
  requestDecorationState,
} from "@/lib/decoration-first-paint";
import SnowfallCanvas from "@/components/SnowfallCanvas";
import { t as c, decorationPackName } from "@/lib/i18n/chrome";

export interface DecorationPreviewInput {
  status: "ok" | "expired" | "unavailable" | "invalid-query";
  snapshot?: DecorationSnapshot;
  environment?: "dev" | "production";
  evaluatedAt?: number;
  simulated?: boolean;
  forcedPackId?: string | null;
  details?: string;
}

const SSE_CHANNEL = "decorations";
const FALLBACK_POLL_MS = 30_000;
const MAX_TIMER_MS = 6 * 60 * 60 * 1000;
const PREVIEW_QUERY_KEYS = ["maltose_decoration_preview", "decor_sim", "decor_pack"];

function isSnapshot(value: unknown): value is DecorationSnapshot {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<DecorationSnapshot>;
  return (
    data.schemaVersion === 1 &&
    typeof data.serverNow === "number" &&
    typeof data.fingerprint === "string" &&
    !!data.timezone &&
    (data.current === null || typeof data.current === "object") &&
    Array.isArray(data.upcoming)
  );
}

function attachSnowcaps(): () => void {
  let raf = 0;
  let titleObserver: ResizeObserver | null = null;
  const syncMobileTitleCap = () => {
    for (const anchor of document.querySelectorAll<HTMLElement>(
      '[data-decoration-cap="mobile-title"]',
    )) {
      const row = anchor.closest<HTMLElement>("[data-mobile-appbar-row]");
      if (!row) continue;
      // Keep the cap at the top of the AppBar content row while sizing it to
      // the title itself; dev notices can push the title down without moving
      // the cap over the notice text.
      const offset = row.getBoundingClientRect().top - anchor.getBoundingClientRect().top;
      anchor.style.setProperty("--decor-title-cap-top", `${offset}px`);
    }
  };
  const attach = () => {
    if (raf) return;
    raf = window.requestAnimationFrame(() => {
      raf = 0;
      for (const el of document.querySelectorAll("[data-decoration-cap]")) {
        if (!(el instanceof HTMLElement)) continue;
        if (el.querySelector(":scope > .decor-snowcap")) continue;
        const span = document.createElement("span");
        span.className = "decor-snowcap";
        span.setAttribute("aria-hidden", "true");
        span.dataset.capKind = el.getAttribute("data-decoration-cap") || "";
        el.appendChild(span);
      }
      syncMobileTitleCap();
      if (titleObserver) {
        titleObserver.disconnect();
        for (const anchor of document.querySelectorAll('[data-decoration-cap="mobile-title"]')) {
          if (anchor.parentElement) titleObserver.observe(anchor.parentElement);
        }
      }
    });
  };
  if (typeof ResizeObserver !== "undefined") {
    titleObserver = new ResizeObserver(syncMobileTitleCap);
  }
  const observer = new MutationObserver(attach);
  observer.observe(document.body, { childList: true, subtree: true });
  document.addEventListener("astro:after-swap", attach);
  document.addEventListener("astro:page-load", attach);
  window.addEventListener("resize", syncMobileTitleCap);
  attach();
  return () => {
    observer.disconnect();
    titleObserver?.disconnect();
    document.removeEventListener("astro:after-swap", attach);
    document.removeEventListener("astro:page-load", attach);
    window.removeEventListener("resize", syncMobileTitleCap);
    if (raf) window.cancelAnimationFrame(raf);
    document
      .querySelectorAll(".decor-snowcap")
      .forEach((span) => span.remove());
    document.querySelectorAll<HTMLElement>('[data-decoration-cap="mobile-title"]').forEach((el) => {
      el.style.removeProperty("--decor-title-cap-top");
    });
  };
}

function preservePreviewLinks(): () => void {
  const rewrite = () => {
    const current = new URLSearchParams(window.location.search);
    if (!current.has("maltose_decoration_preview")) return;
    for (const anchor of document.querySelectorAll<HTMLAnchorElement>("a[href]")) {
      const raw = anchor.getAttribute("href");
      if (!raw || raw.startsWith("#") || /^(mailto:|tel:|javascript:)/i.test(raw)) continue;
      let url: URL;
      try {
        url = new URL(raw, window.location.href);
      } catch {
        continue;
      }
      if (url.origin !== window.location.origin) continue;
      if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/wp-admin") || url.pathname.startsWith("/wp-json")) {
        continue;
      }
      for (const key of PREVIEW_QUERY_KEYS) {
        const value = current.get(key);
        if (value && !url.searchParams.has(key)) url.searchParams.set(key, value);
      }
      const next = `${url.pathname}${url.search}${url.hash}`;
      if (next !== raw) anchor.setAttribute("href", next);
    }
  };
  const observer = new MutationObserver(rewrite);
  observer.observe(document.body, { childList: true, subtree: true });
  document.addEventListener("astro:page-load", rewrite);
  document.addEventListener("astro:after-swap", rewrite);
  rewrite();
  return () => {
    observer.disconnect();
    document.removeEventListener("astro:page-load", rewrite);
    document.removeEventListener("astro:after-swap", rewrite);
  };
}

function PreviewBanner({ preview }: { preview: DecorationPreviewInput }) {
  if (preview.status === "ok") {
    const envLabel = preview.environment === "dev" ? c("chrome.previewDev") : c("chrome.previewProduction");
    const packLabel = decorationPackName(
      preview.snapshot?.current?.packId,
      preview.snapshot?.current?.name ?? c("chrome.noDecoration"),
    );
    return (
      <div className="decor-preview-badge" role="status" aria-live="polite">
        <span className="decor-preview-badge__tag">{c("chrome.preview")}</span>
        <span>
          {envLabel} · {packLabel}
          {preview.simulated ? ` · ${c("chrome.simulatedTime")}` : ` · ${c("chrome.currentTime")}`}
          {preview.forcedPackId ? ` · ${c("chrome.forcedPack")}` : ""}
          {` · ${c("chrome.draftOnly")}`}
        </span>
      </div>
    );
  }
  const message =
    preview.status === "expired"
      ? c("chrome.previewExpired")
      : preview.status === "invalid-query"
        ? preview.details || c("chrome.previewInvalid")
        : c("chrome.previewReadError");
  return (
    <div className="decor-preview-badge decor-preview-badge--error" role="alert">
      <span className="decor-preview-badge__tag">{c("chrome.previewUnavailable")}</span>
      <span>{message}</span>
    </div>
  );
}

export default function DecorationHost({
  preview = null,
}: {
  preview?: DecorationPreviewInput | null;
}) {
  const state = useStore(decorationStore);
  const previewMode = preview !== null;

  // Reapply html attributes after ClientRouter swaps the root attributes.
  React.useEffect(() => {
    const reapply = () => {
      const current = decorationStore.get();
      if (current.hydrated && current.preview === previewMode) {
        syncDecorationDocument(current.effective);
      }
    };
    document.addEventListener("astro:after-swap", reapply);
    document.addEventListener("astro:page-load", reapply);
    reapply();
    return () => {
      document.removeEventListener("astro:after-swap", reapply);
      document.removeEventListener("astro:page-load", reapply);
    };
  }, [previewMode]);

  // Reduced motion applies to both public and preview modes.
  React.useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setDecorationReducedMotion(mq.matches);
    const onChange = () => setDecorationReducedMotion(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Preview snapshots are private, static and never touch visitor storage/SSE.
  React.useEffect(() => {
    if (!preview) return;
    window.__maltoseDecorationBoot?.cancel();
    delete window.__maltoseDecorationBoot;
    if (preview.status === "ok" && preview.snapshot) {
      applyDecorationSnapshot(preview.snapshot, { preview: true });
    } else {
      applyDecorationSnapshot(
        {
          schemaVersion: 1,
          fingerprint: `preview-${preview.status}`,
          serverNow: Date.now(),
          timezone: { kind: "iana", name: "UTC" },
          current: null,
          upcoming: [],
        },
        { preview: true },
      );
    }
    const detach = preservePreviewLinks();
    return detach;
  }, [preview]);

  // Public mode: state fetch + shared SSE + exact boundary timers.
  React.useEffect(() => {
    if (preview) return;
    clearDecorationPreviewState();
    let initialRequest = window.__maltoseDecorationBoot?.request;
    let firstOpen = true;
    let lastReceived = -Infinity;
    let disposed = false;
    let nextTimer: number | null = null;
    let fallbackTimer: number | null = null;
    let refreshing = false;
    let queuedFingerprint: string | null | undefined = undefined;
    let baseServer = Date.now();
    let basePerf = performance.now();
    const lastSnapshot = decorationStore.get().snapshot;

    const clearNext = () => {
      if (nextTimer !== null) {
        window.clearTimeout(nextTimer);
        nextTimer = null;
      }
    };
    const stopFallback = () => {
      if (fallbackTimer !== null) {
        window.clearInterval(fallbackTimer);
        fallbackTimer = null;
      }
    };
    const estimateServerNow = () => baseServer + (performance.now() - basePerf);

    const armNext = () => {
      clearNext();
      if (disposed || document.hidden) return;
      const snap = decorationStore.get().snapshot;
      if (!snap || snap.upcoming.length === 0) return;
      const nextAt = snap.upcoming[0].at;
      const delay = nextAt - estimateServerNow();
      if (delay <= 0) {
        handleBoundary();
        return;
      }
      const wait = Math.min(delay + 45, MAX_TIMER_MS);
      nextTimer = window.setTimeout(() => {
        nextTimer = null;
        if (disposed) return;
        if (document.hidden) return;
        const current = decorationStore.get().snapshot;
        if (!current || current.upcoming.length === 0) return;
        if (estimateServerNow() + 25 >= current.upcoming[0].at) {
          handleBoundary();
        } else {
          armNext();
        }
      }, wait);
    };

    const handleBoundary = () => {
      const snap = decorationStore.get().snapshot;
      if (!snap || snap.upcoming.length === 0) return;
      const nowEstimate = estimateServerNow();
      if (nowEstimate + 25 < snap.upcoming[0].at) {
        armNext();
        return;
      }
      const advanced = advanceSnapshotTo(snap, nowEstimate);
      baseServer = nowEstimate;
      basePerf = performance.now();
      applyDecorationSnapshot(advanced);
      armNext();
      void refreshState();
    };

    async function refreshState(expectedFingerprint?: string | null, force = false) {
      if (disposed) return;
      if (refreshing) {
        if (expectedFingerprint) queuedFingerprint = expectedFingerprint;
        return;
      }
      refreshing = true;
      try {
        const params = new URLSearchParams();
        if (expectedFingerprint) params.set("v", expectedFingerprint);
        if (force) params.set("_", String(Date.now()));
        const suffix = params.toString() ? `?${params.toString()}` : "";
        const pending = initialRequest;
        initialRequest = undefined;
        const result = await (pending ?? requestDecorationState(suffix));
        if (!result || disposed || !isSnapshot(result.data)) return;
        const { data, received } = result;
        lastReceived = received;
        const elapsed = Math.max(0, performance.now() - received);
        window.__maltoseDecorationBoot?.cancel();
        delete window.__maltoseDecorationBoot;
        rememberDecorationPalette(data, elapsed);
        baseServer = data.serverNow + elapsed;
        basePerf = performance.now();
        applyDecorationSnapshot(advanceSnapshotTo(data, baseServer));
        armNext();
      } catch {
        // Keep the last snapshot/timeline; reconnect or fallback polling retries.
      } finally {
        refreshing = false;
        if (queuedFingerprint !== undefined && !disposed) {
          const queued = queuedFingerprint;
          queuedFingerprint = undefined;
          void refreshState(queued);
        }
      }
    }

    const startFallback = () => {
      if (fallbackTimer !== null) return;
      fallbackTimer = window.setInterval(() => {
        if (document.visibilityState === "visible") void refreshState(null, true);
      }, FALLBACK_POLL_MS);
    };

    const unsubscribe = subscribeSSE([SSE_CHANNEL], (event, data) => {
      if (disposed) return;
      if (event === "decoration") {
        const payload = data as { fingerprint?: unknown } | null;
        const fp =
          payload && typeof payload.fingerprint === "string"
            ? payload.fingerprint
            : null;
        void refreshState(fp, false);
        return;
      }
      if (event === "open") {
        stopFallback();
        // The head already started the initial request. A reconnect must
        // still revalidate, as must an open after a failed initial fetch.
        if (firstOpen) {
          firstOpen = false;
          if (refreshing || performance.now() - lastReceived < 4_000) return;
        }
        void refreshState(null, false);
        return;
      }
      if (event === "error") {
        firstOpen = false;
        startFallback();
      }
    });

    const onVisibility = () => {
      if (document.hidden) {
        clearNext();
        stopFallback();
      } else {
        void refreshState(null, true);
        armNext();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    // Reuse an in-memory snapshot across ClientRouter mounts for an instant
    // paint, then revalidate against the server.
    if (lastSnapshot) {
      baseServer = lastSnapshot.serverNow;
      basePerf = performance.now();
      applyDecorationSnapshot(lastSnapshot);
      armNext();
    }
    void refreshState(null, false);

    return () => {
      disposed = true;
      clearNext();
      stopFallback();
      document.removeEventListener("visibilitychange", onVisibility);
      unsubscribe();
    };
  }, [preview]);

  // Snow caps are static hand-drawn overlays attached to a few chrome/card
  // targets; attach them only while the active pack enables snowcaps.
  const snowcapsEnabled = state.effective.snowcaps && !!state.effective.packId;
  React.useEffect(() => {
    if (!snowcapsEnabled) {
      document.querySelectorAll(".decor-snowcap").forEach((span) => span.remove());
      return;
    }
    return attachSnowcaps();
  }, [snowcapsEnabled, state.effective.packId]);

  return (
    <>
      {state.effective.snowfall && (
        <SnowfallCanvas intensity={state.effective.intensity} />
      )}
      {snowcapsEnabled && <div className="decor-bottom-snow" aria-hidden="true" />}
      {previewMode && preview && <PreviewBanner preview={preview} />}
    </>
  );
}
