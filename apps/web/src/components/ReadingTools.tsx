"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
  ArrowUp,
  List,
  MessageSquare,
  Settings2,
  Undo2,
  X,
} from "lucide-react";

import ReadingSettingsPanel from "@/components/ReadingSettingsPanel";
import {
  useArticleToc,
  type ArticleTocItem,
} from "@/components/article/useArticleToc";
import {
  clearCommentReturn,
  getCommentReturn,
  setCommentReturn,
  useCommentReturn,
} from "@/lib/comment-return";
import { emitter } from "@/lib/mitt";
import { scrollToTop, scrollToY } from "@/lib/scroll";
import { subscribePageScroll } from "@/lib/page-scroll-ticker";
import { useRightRailOpen } from "@/lib/right-rail-store";
import { cn } from "@/lib/utils";
import { initReadingSettings } from "@/stores/reading-settings-store";
import { t as c } from "@/lib/i18n/chrome";

/**
 * Global reading tools (ADR-0048). Mounted once in LayoutShell so every page
 * gets back-to-top + settings; article pages additionally get the TOC, a
 * jump-to-comments action and the reading-progress block.
 *
 * The mobile column keeps the ADR-0045 touch shape; the desktop capsule is the
 * glass toolbar from the design spec. Both share one state/source of truth.
 */

const BODY_SELECTOR = "article.post-content, article.page-content";
const SHOW_THRESHOLD = 400;

/** Real AppBar height (56px base + safe-area top), for the TOC jump offset. */
function appbarHeight(): number {
  const bar = document.querySelector("[data-mobile-appbar]");
  return bar instanceof HTMLElement ? bar.offsetHeight : 56;
}

/** Fixed desktop header height (64px by default). */
function desktopHeaderHeight(): number {
  const header = document.querySelector("[data-header-state]");
  return header instanceof HTMLElement ? header.offsetHeight : 64;
}

function useMediaQuery(query: string): boolean {
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    [query],
  );
  return React.useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

function ToolButton({
  label,
  title,
  onClick,
  expanded,
  className,
  children,
}: {
  label: string;
  title: string;
  onClick: () => void;
  expanded?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      aria-expanded={expanded}
      onClick={onClick}
      className={cn(
        "flex size-10 items-center justify-center rounded-full bg-(--primary) text-primary-foreground",
        "shadow-lg shadow-black/20 transition-all duration-200",
        "hover:-translate-y-0.5 hover:shadow-xl",
        "active:scale-95",
        expanded
          ? "ring-2 ring-primary/40 ring-offset-2 ring-offset-background"
          : "",
        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none",
        className,
      )}
    >
      {children}
    </button>
  );
}

function TocList({
  items,
  activeIndex,
  onSelect,
}: {
  items: ArticleTocItem[];
  activeIndex: number;
  onSelect: (index: number) => void;
}) {
  return (
    <>
      {items.map((item) => (
        <React.Fragment key={item.index}>
          <button
            type="button"
            data-toc-active={activeIndex === item.index ? "true" : undefined}
            onClick={() => onSelect(item.index)}
            style={{
              paddingInlineStart: `${0.75 + (item.level - 1) * 0.875}rem`,
            }}
            className={cn(
              "flex w-full items-center gap-1.5 rounded-lg py-2 pr-3 text-left text-sm leading-snug transition-colors",
              activeIndex === item.index
                ? "bg-primary/10 font-semibold text-primary"
                : "text-foreground/80 hover:bg-muted",
            )}
          >
            <span className="truncate">{item.text}</span>
          </button>
          {item.children.length > 0 && (
            <TocList
              items={item.children}
              activeIndex={activeIndex}
              onSelect={onSelect}
            />
          )}
        </React.Fragment>
      ))}
    </>
  );
}

function MobileSheet({
  title,
  onClose,
  contentRef,
  children,
}: {
  title: string;
  onClose: () => void;
  contentRef?: React.Ref<HTMLDivElement>;
  children: React.ReactNode;
}) {
  return createPortal(
    <div className="fixed inset-0 z-[60]" role="presentation">
      <div
        data-reading-sheet-backdrop
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        data-reading-sheet
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="absolute inset-x-0 bottom-0 flex max-h-[78dvh] flex-col rounded-t-3xl border-t border-border bg-background shadow-2xl"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        <div className="flex items-center gap-2 border-b border-border/60 px-5 py-4">
          <h2 className="font-display text-base font-bold tracking-tight">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={c("chrome.close")}
            className="ml-auto flex size-9 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
          >
            <X className="size-5" />
          </button>
        </div>
        <div
          ref={contentRef}
          data-lenis-prevent
          className="min-h-0 flex-1 overflow-y-auto px-4 py-4"
        >
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}

interface ReadingToolsProps {
  pathname?: string;
}

export default function ReadingTools({ pathname }: ReadingToolsProps) {
  const { toc, activeIndex, scrollToHeading } = useArticleToc(pathname);
  const returnState = useCommentReturn();
  const railOpen = useRightRailOpen();
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const wideViewport = useMediaQuery("(min-width: 1536px)");

  const [isArticle, setIsArticle] = React.useState(false);
  const [pastThreshold, setPastThreshold] = React.useState(false);
  const pastThresholdRef = React.useRef(false);
  const [inComments, setInComments] = React.useState(false);
  const [tocOpen, setTocOpen] = React.useState(false);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  // Scroll progress is written directly to the two fill/label/aria nodes so a
  // smooth scroll never re-renders this tree. Geometry is cached and only
  // invalidated on resize/content/page changes.
  const lastProgressRef = React.useRef(0);
  const progressBoundsRef = React.useRef<{
    start: number;
    span: number;
  } | null>(null);
  const desktopProgressFillRef = React.useRef<HTMLDivElement | null>(null);
  const mobileProgressFillRef = React.useRef<HTMLDivElement | null>(null);
  const desktopProgressRef = React.useRef<HTMLDivElement | null>(null);
  const mobileProgressRef = React.useRef<HTMLDivElement | null>(null);
  const desktopProgressValueRef = React.useRef<HTMLSpanElement | null>(null);
  const mobileProgressLabelRef = React.useRef<HTMLSpanElement | null>(null);

  const applyProgress = React.useCallback(
    (value: number) => {
      const clamped = Math.min(1, Math.max(0, value));
      lastProgressRef.current = clamped;
      // Only the visible breakpoint's bar exists visually; writing the hidden
      // one still costs style work on every frame.
      const fill = isDesktop
        ? desktopProgressFillRef.current
        : mobileProgressFillRef.current;
      if (fill) fill.style.transform = `scaleX(${clamped})`;
      const pct = `${Math.round(clamped * 100)}%`;
      const valueEl = isDesktop
        ? desktopProgressValueRef.current
        : mobileProgressLabelRef.current;
      if (valueEl && valueEl.textContent !== pct) valueEl.textContent = pct;
      const bar = isDesktop
        ? desktopProgressRef.current
        : mobileProgressRef.current;
      if (bar && bar.getAttribute("aria-valuenow") !== pct.slice(0, -1)) {
        bar.setAttribute("aria-valuenow", pct.slice(0, -1));
      }
    },
    [isDesktop],
  );

  // Re-apply after any render (TOC/settings open, showTop changes) so labels
  // never snap back to the initial 0%.
  React.useEffect(() => {
    applyProgress(lastProgressRef.current);
  });

  // 回到顶部 is available past 400px and always while the comments are in
  // view, so short articles/pages can still jump back from the thread.
  const showTop = pastThreshold || inComments;

  const barRef = React.useRef<HTMLDivElement | null>(null);
  const tocButtonRef = React.useRef<HTMLButtonElement | null>(null);
  const mobileTocListRef = React.useRef<HTMLDivElement | null>(null);
  const desktopTocListRef = React.useRef<HTMLDivElement | null>(null);
  // Bumped on every jump and on unmount so a stale Lenis onComplete cannot
  // correct a newer jump or a page that no longer exists.
  const jumpTokenRef = React.useRef(0);
  // Manual "near origin" clearing must only arm after the jump has actually
  // moved away; otherwise the first scroll frame (still at the origin) clears
  // the return entry immediately.
  const returnArmedRef = React.useRef(false);

  React.useEffect(() => {
    initReadingSettings();
  }, []);

  // Article presence: pathname is the change trigger, the DOM is the truth.
  // ClientRouter swaps the body, so this effect re-runs on every navigation.
  React.useEffect(() => {
    setIsArticle(!!document.querySelector(BODY_SELECTOR));
    setTocOpen(false);
    setSettingsOpen(false);
  }, [pathname]);

  // Clear the return-to-reading entry whenever the page changes.
  React.useEffect(() => {
    clearCommentReturn();
    returnArmedRef.current = false;
    jumpTokenRef.current += 1;
    return () => {
      jumpTokenRef.current += 1;
    };
  }, [pathname]);

  // Comments visibility: while #comments-section is in the viewport the
  // "查看评论" entry is redundant (you are already there). The 25% bottom
  // root margin ignores a section that only peeks in from below. pathname is
  // the change trigger because ClientRouter replaces the whole body.
  React.useEffect(() => {
    setInComments(false);
    const section = document.getElementById("comments-section");
    if (!section || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => setInComments(entry.isIntersecting),
      { threshold: 0, rootMargin: "0px 0px -25% 0px" },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, [pathname]);

  // Back-to-top threshold: a 1px sentinel at the 400px mark, observed instead
  // of reading window.scrollY from a permanent scroll listener. The scroll
  // handler used to force layout on every Lenis frame.
  React.useEffect(() => {
    if (typeof document === "undefined") return;
    const sentinel = document.createElement("div");
    sentinel.setAttribute("aria-hidden", "true");
    sentinel.style.cssText = `position:absolute;top:${SHOW_THRESHOLD}px;left:0;width:1px;height:1px;pointer-events:none;`;
    document.body.appendChild(sentinel);
    const observer = new IntersectionObserver(
      ([entry]) => {
        // A short page can put the sentinel below the viewport without any
        // scrolling; require the page to actually be past the threshold.
        const next =
          !entry.isIntersecting && window.scrollY > SHOW_THRESHOLD;
        if (next === pastThresholdRef.current) return;
        pastThresholdRef.current = next;
        setPastThreshold(next);
      },
      { threshold: 0 },
    );
    observer.observe(sentinel);
    return () => {
      observer.disconnect();
      sentinel.remove();
    };
  }, [pathname]);

  // Return-to-reading lifecycle: only listen while a return target exists, so
  // normal scrolling has no extra listener at all.
  React.useEffect(() => {
    if (!returnState) return;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        const ret = getCommentReturn();
        if (!ret) return;
        const distance = Math.abs(window.scrollY - ret.origin);
        if (!returnArmedRef.current) {
          if (distance > 120) returnArmedRef.current = true;
          return;
        }
        if (distance < 80) {
          returnArmedRef.current = false;
          clearCommentReturn();
        }
      });
    };
    returnArmedRef.current = false;
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
    };
  }, [returnState]);

  // Esc closes whichever panel is open.
  React.useEffect(() => {
    if (!tocOpen && !settingsOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setTocOpen(false);
        setSettingsOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [tocOpen, settingsOpen]);

  // The right-rail overlay sits at z-50; the reading tools (z-70) must yield.
  React.useEffect(() => {
    if (!railOpen) return;
    setTocOpen(false);
    setSettingsOpen(false);
  }, [railOpen]);

  // The TOC trigger disappears at >=1536 (the persistent right rail owns it).
  React.useEffect(() => {
    if (wideViewport) setTocOpen(false);
  }, [wideViewport]);

  // Desktop popovers close on an outside click. The mobile sheets have their
  // own backdrop, so this only runs on desktop.
  React.useEffect(() => {
    if (!isDesktop || (!tocOpen && !settingsOpen)) return;
    const onDocClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target) return;
      if (barRef.current?.contains(target)) return;
      setTocOpen(false);
      setSettingsOpen(false);
    };
    document.addEventListener("click", onDocClick);
    return () => document.removeEventListener("click", onDocClick);
  }, [isDesktop, tocOpen, settingsOpen]);

  // Reading progress: measured over the prose region, not the whole page.
  // Geometry is cached and invalidated on resize/content/page changes; the bar
  // follows a CSS variable each frame, while React only sees 1% steps.
  React.useEffect(() => {
    if (!isArticle) {
      progressBoundsRef.current = null;
      applyProgress(0);
      return;
    }

    let articleEl = document.querySelector<HTMLElement>(BODY_SELECTOR);
    progressBoundsRef.current = null;
    applyProgress(0);

    const recomputeBounds = (scrollY: number) => {
      if (!articleEl || !articleEl.isConnected) {
        articleEl = document.querySelector<HTMLElement>(BODY_SELECTOR);
      }
      if (!articleEl) {
        progressBoundsRef.current = null;
        return;
      }
      const start = articleEl.getBoundingClientRect().top + scrollY;
      const endElement = articleEl.querySelector<HTMLElement>(
        ".post-end, #comments-section",
      );
      const end = endElement
        ? endElement.getBoundingClientRect().top + scrollY
        : start + articleEl.offsetHeight;
      progressBoundsRef.current = {
        start,
        span: Math.max(1, end - start - window.innerHeight),
      };
    };

    const measure = (scrollY: number = window.scrollY) => {
      if (!articleEl || !articleEl.isConnected) {
        articleEl = document.querySelector<HTMLElement>(BODY_SELECTOR);
        if (!articleEl) {
          applyProgress(0);
          return;
        }
        progressBoundsRef.current = null;
      }
      if (!progressBoundsRef.current) recomputeBounds(scrollY);
      const bounds = progressBoundsRef.current;
      if (!bounds) return;
      const next = Math.min(
        1,
        Math.max(0, (scrollY - bounds.start) / bounds.span),
      );
      if (Math.abs(next - lastProgressRef.current) > 0.0005) {
        applyProgress(next);
      }
    };
    const invalidate = () => {
      articleEl = document.querySelector<HTMLElement>(BODY_SELECTOR);
      progressBoundsRef.current = null;
      measure();
    };

    measure();
    const unsubscribeScroll = subscribePageScroll(measure, {
      minIntervalMs: 1000 / 30,
    });
    window.addEventListener("resize", invalidate);
    const observer =
      articleEl && "ResizeObserver" in window
        ? new ResizeObserver(invalidate)
        : null;
    if (articleEl && observer) observer.observe(articleEl);
    emitter.on("article-page-changed", invalidate);
    return () => {
      unsubscribeScroll();
      window.removeEventListener("resize", invalidate);
      observer?.disconnect();
      emitter.off("article-page-changed", invalidate);
    };
  }, [isArticle, pathname, applyProgress]);

  // When a TOC panel opens, bring the active heading into view inside the
  // list (scroll the container directly so the page behind doesn't move).
  React.useEffect(() => {
    if (!tocOpen) return;
    const container = isDesktop
      ? desktopTocListRef.current
      : mobileTocListRef.current;
    const active = container?.querySelector<HTMLElement>("[data-toc-active]");
    if (!container || !active) return;
    const containerRect = container.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    container.scrollTop +=
      activeRect.top -
      containerRect.top -
      container.clientHeight / 2 +
      activeRect.height / 2;
  }, [tocOpen, toc, activeIndex, isDesktop]);

  const openToc = React.useCallback(() => {
    setSettingsOpen(false);
    setTocOpen((value) => !value);
  }, []);

  const openSettings = React.useCallback(() => {
    setTocOpen(false);
    setSettingsOpen((value) => !value);
  }, []);

  const goToOrigin = React.useCallback(() => {
    const ret = getCommentReturn();
    if (!ret) return;
    clearCommentReturn();
    scrollToY(ret.origin);
  }, []);

  // Jump to the latest comment. The virtual list resets to its newest window
  // first (the section listens for `maltose:comment-latest`), then we measure
  // the last visible bubble after that update settles.
  const jumpToComments = React.useCallback(() => {
    const section = document.getElementById("comments-section");
    if (!section) return;
    const desktop = window.matchMedia("(min-width: 768px)").matches;
    const origin = window.scrollY;

    // Ask the chat to return to the latest window before measuring bubbles.
    window.dispatchEvent(new CustomEvent("maltose:comment-latest"));

    const run = () => {
      if (!section.isConnected) return;
      const dock = document.querySelector(".comments-composer-dock");
      const tabbar = document.querySelector("[data-mobile-tabbar]");
      const mobileReserve =
        (dock instanceof HTMLElement ? dock.offsetHeight : 0) +
        (tabbar instanceof HTMLElement ? tabbar.offsetHeight : 64) +
        18;
      const reserve = desktop ? 24 : mobileReserve;

      const bubbles = section.querySelectorAll<HTMLElement>(".chat-bubble");
      const lastBubble =
        bubbles.length > 0 ? bubbles[bubbles.length - 1] : null;
      const target = lastBubble
        ? window.scrollY +
          lastBubble.getBoundingClientRect().bottom -
          (window.innerHeight - reserve)
        : window.scrollY +
          section.getBoundingClientRect().top -
          ((desktop ? desktopHeaderHeight() : appbarHeight()) +
            (desktop ? 16 : 12));

      const token = ++jumpTokenRef.current;
      returnArmedRef.current = false;
      if (Math.abs(target - origin) > 120) {
        setCommentReturn(origin, "comments");
      } else {
        clearCommentReturn();
      }
      scrollToY(Math.max(0, target), {
        onComplete: () => {
          if (token !== jumpTokenRef.current || !section.isConnected) return;
          const current =
            section.querySelectorAll<HTMLElement>(".chat-bubble");
          const last = current.length > 0 ? current[current.length - 1] : null;
          let delta: number;
          if (last) {
            if (desktop) {
              delta =
                last.getBoundingClientRect().bottom -
                (window.innerHeight - 24);
            } else {
              const docked = document.querySelector<HTMLElement>(
                ".comments-composer-dock.is-docked",
              );
              if (!docked) return;
              delta =
                last.getBoundingClientRect().bottom -
                (docked.getBoundingClientRect().top - 8);
            }
          } else {
            delta =
              section.getBoundingClientRect().top -
              ((desktop ? desktopHeaderHeight() : appbarHeight()) +
                (desktop ? 16 : 12));
          }
          if (Math.abs(delta) > 8) {
            scrollToY(Math.max(0, window.scrollY + delta), { duration: 0.3 });
          }
        },
      });
    };

    // Two frames: one for the event handler's state updates, one for the
    // virtualizer to position the new rows.
    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(run),
    );
  }, []);

  const selectHeading = React.useCallback(
    (index: number) => {
      returnArmedRef.current = false;
      setCommentReturn(window.scrollY, "toc");
      const desktop = window.matchMedia("(min-width: 768px)").matches;
      // On mobile the fixed return pill sits under the AppBar, so leave room
      // for it. On desktop the return capsule lives near the toolbar instead.
      const offset = desktop
        ? desktopHeaderHeight() + 12
        : appbarHeight() + 12 + 42;
      scrollToHeading(index, { offset });
      setTocOpen(false);
      setSettingsOpen(false);
    },
    [scrollToHeading],
  );

  const handleBackToTop = React.useCallback(() => {
    scrollToTop();
  }, []);

  const handleComments = React.useCallback(() => {
    jumpToComments();
  }, [jumpToComments]);

  const panelOpen = tocOpen || settingsOpen;
  const showToc = isArticle && toc.length > 0 && !wideViewport;

  return (
    <>
      {/* Mobile column (<768px). Keeps the ADR-0045 touch shape. */}
      <div
        data-mobile-reading-tools
        className="fixed right-4 z-[45] flex flex-col items-center gap-2 transition-opacity duration-200 md:hidden"
        style={{
          bottom:
            "calc(4rem + env(safe-area-inset-bottom, 0px) + 1rem + var(--maltose-dock-height, 0px))",
        }}
      >
        {showToc && (
          <ToolButton
            label={c("chrome.readingContents")}
            title={c("chrome.readingContents")}
            expanded={tocOpen}
            onClick={openToc}
          >
            <List className="size-5" />
          </ToolButton>
        )}
        {isArticle && !inComments && (
          <ToolButton
            label={c("chrome.viewComments")}
            title={c("chrome.viewComments")}
            onClick={handleComments}
          >
            <MessageSquare className="size-5" />
          </ToolButton>
        )}
        <ToolButton
          label={c("chrome.readingSettings")}
          title={c("chrome.readingSettings")}
          expanded={settingsOpen}
          onClick={openSettings}
        >
          <Settings2 className="size-5" />
        </ToolButton>
        {showTop && (
          <ToolButton
            label={c("chrome.top")}
            title={c("chrome.top")}
            onClick={handleBackToTop}
            className="reading-tool-enter"
          >
            <ArrowUp className="size-5" />
          </ToolButton>
        )}
        {isArticle && (
          <div
            ref={mobileProgressRef}
            className="reading-progress reading-progress--mobile"
            role="progressbar"
            aria-label={c("chrome.readingProgress")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={0}
          >
            <div className="reading-progress__track">
              <div
                ref={mobileProgressFillRef}
                className="reading-progress__fill"
              />
            </div>
            <span
              ref={mobileProgressLabelRef}
              className="reading-progress__label"
            >
              0%
            </span>
          </div>
        )}
      </div>

      {/* Desktop glass capsule (>=768px). */}
      <div
        ref={barRef}
        data-reading-tools
        data-panel-open={panelOpen ? "true" : undefined}
        data-rail-open={railOpen ? "true" : undefined}
        className="max-md:hidden"
      >
        {isArticle && returnState && (
          <button
            type="button"
            className="rt-return"
            aria-label={c("chrome.returnReadingPosition")}
            onClick={goToOrigin}
          >
            <Undo2 className="size-3.5" />
            {c("chrome.returnReading")}
          </button>
        )}

        <div className="rt-pill">
          {showToc && (
            <button
              ref={tocButtonRef}
              type="button"
              className="rt-btn"
              data-toc-trigger
              aria-label={c("chrome.readingContents")}
              title={c("chrome.readingContents")}
              aria-expanded={tocOpen}
              onClick={openToc}
            >
              <List className="size-5" />
              <span className="rt-btn__label">{c("chrome.contentsShort")}</span>
            </button>
          )}
          {isArticle && !inComments && (
            <button
              type="button"
              className="rt-btn"
              aria-label={c("chrome.viewComments")}
              title={c("chrome.viewComments")}
              onClick={handleComments}
            >
              <MessageSquare className="size-5" />
              <span className="rt-btn__label">{c("chrome.commentsShort")}</span>
            </button>
          )}
          <button
            type="button"
            className="rt-btn"
            aria-label={c("chrome.readingSettings")}
            title={c("chrome.readingSettings")}
            aria-expanded={settingsOpen}
            onClick={openSettings}
          >
            <Settings2 className="size-5" />
            <span className="rt-btn__label">{c("chrome.settings")}</span>
          </button>
          {showTop && (
            <button
              type="button"
              className="rt-btn rt-btn--top reading-tool-enter"
              aria-label={c("chrome.top")}
              title={c("chrome.top")}
              onClick={handleBackToTop}
            >
              <ArrowUp className="size-5" />
              <span className="rt-btn__label">{c("chrome.top")}</span>
            </button>
          )}
          {isArticle && (
            <div
              ref={desktopProgressRef}
              className="rt-progress"
              role="progressbar"
              aria-label={c("chrome.readingProgress")}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={0}
            >
              <div className="rt-progress__track">
                <div
                  ref={desktopProgressFillRef}
                  className="rt-progress__fill"
                />
              </div>
              <span
                ref={desktopProgressValueRef}
                className="rt-progress__value"
              >
                0%
              </span>
            </div>
          )}
        </div>

        {tocOpen && isDesktop && (
          <div
            className="rt-panel rt-panel--toc"
            role="dialog"
            aria-label={c("chrome.readingContents")}
          >
            <div className="rt-panel__header">
              <h2>{c("chrome.readingContents")}</h2>
              <button
                type="button"
                aria-label={c("chrome.closeContents")}
                onClick={() => setTocOpen(false)}
              >
                <X className="size-4" />
              </button>
            </div>
            <div
              ref={desktopTocListRef}
              data-lenis-prevent
              className="rt-panel__body"
            >
              {toc.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  {c("chrome.noContents")}
                </p>
              ) : (
                <TocList
                  items={toc}
                  activeIndex={activeIndex}
                  onSelect={selectHeading}
                />
              )}
            </div>
          </div>
        )}

        {settingsOpen && isDesktop && (
          <div
            className="rt-panel rt-panel--settings"
            role="dialog"
            aria-label={c("chrome.readingSettings")}
          >
            <div className="rt-panel__header">
              <h2>{c("chrome.readingSettings")}</h2>
              <button
                type="button"
                aria-label={c("chrome.closeReadingSettings")}
                onClick={() => setSettingsOpen(false)}
              >
                <X className="size-4" />
              </button>
            </div>
            <div data-lenis-prevent className="rt-panel__body">
              <ReadingSettingsPanel />
            </div>
          </div>
        )}
      </div>

      {tocOpen && !isDesktop && (
        <MobileSheet
          title={c("chrome.readingContents")}
          onClose={() => setTocOpen(false)}
          contentRef={mobileTocListRef}
        >
          {toc.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {c("chrome.noContents")}
            </p>
          ) : (
            <TocList
              items={toc}
              activeIndex={activeIndex}
              onSelect={selectHeading}
            />
          )}
        </MobileSheet>
      )}

      {settingsOpen && !isDesktop && (
        <MobileSheet title={c("chrome.readingSettings")} onClose={() => setSettingsOpen(false)}>
          <ReadingSettingsPanel />
        </MobileSheet>
      )}

      {/* TOC jumps have no composer to host the chip, so they use an AppBar
          pill fallback. Comments jumps render the composer chip instead. */}
      {isArticle && returnState?.source === "toc" && (
        <button
          type="button"
          data-mobile-return-toc
          className="mobile-return-toc md:hidden"
          aria-label={c("chrome.returnReadingPosition")}
          onClick={goToOrigin}
        >
          <Undo2 className="size-3.5" />
          {c("chrome.returnReading")}
        </button>
      )}
    </>
  );
}
