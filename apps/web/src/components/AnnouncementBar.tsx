"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { ChevronRight, Megaphone, X } from "lucide-react";
import {
  sortAnnouncements,
  stripHtml,
  type Announcement,
} from "@maltose/core/site-config";
import { formatLocalizedDate, t as c } from "@/lib/i18n/chrome";

/**
 * Mobile-only announcement bar (ADR-0045). Sits at the top of the home feed on
 * <768px; tapping opens a bottom sheet with the full timeline. Reuses the same
 * announcement payload the desktop rail receives (SSR, no extra query) and the
 * shared sort/format helpers. The desktop rail card + AnnouncementDialog path
 * is untouched.
 */
export default function AnnouncementBar({
  announcements,
}: {
  announcements: Announcement[];
}) {
  const [open, setOpen] = React.useState(false);
  const [mounted, setMounted] = React.useState(false);

  const sorted = React.useMemo(
    () => sortAnnouncements(announcements),
    [announcements],
  );

  React.useEffect(() => setMounted(true), []);

  // Esc closes + body scroll lock while the sheet is open.
  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  if (!sorted.length) return null;
  const latest = sorted[0];

  const sheet = mounted
    ? createPortal(
        <div
          className={`fixed inset-0 z-[90] md:hidden ${
            open ? "" : "pointer-events-none"
          }`}
          aria-hidden={!open}
        >
          <div
            className={`absolute inset-0 bg-black/50 backdrop-blur-[2px] transition-opacity duration-200 ${
              open ? "opacity-100" : "opacity-0"
            }`}
            onClick={() => setOpen(false)}
          />
          <div
            role="dialog"
            aria-modal={open}
            aria-label={c("chrome.announcement")}
            className={`absolute inset-x-0 bottom-0 max-h-[78dvh] rounded-t-3xl border-t border-border/50 bg-background shadow-2xl transition-transform duration-300 ease-out ${
              open ? "translate-y-0" : "translate-y-full"
            }`}
            style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
          >
            <div className="flex items-center gap-2 border-b border-border/40 px-5 py-4">
              <span className="flex size-7 items-center justify-center rounded-full bg-primary/12 text-primary">
                <Megaphone className="size-4" />
              </span>
              <h2 className="font-display text-base font-bold">{c("chrome.announcement")}</h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={c("chrome.close")}
                className="ml-auto flex size-9 items-center justify-center rounded-xl text-muted-foreground transition-colors active:bg-primary/10 active:text-primary"
              >
                <X className="size-4.5" />
              </button>
            </div>
            <div
              data-lenis-prevent
              className="custom-scrollbar max-h-[calc(78dvh-4rem)] overflow-y-auto overscroll-contain px-5 py-4"
            >
              <ol className="relative ml-2 border-l border-border/50 pl-4">
                {sorted.map((item) => (
                  <li key={item.id} className="relative pb-5 last:pb-0">
                    <span className="absolute top-1 -left-[1.35rem] size-2.5 rounded-full bg-primary ring-4 ring-background/60" />
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <time dateTime={item.date}>
                        {formatLocalizedDate(item.date)}
                      </time>
                      {item.sticky && (
                        <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[0.65rem] font-bold text-primary">
                          {c("chrome.pinned")}
                        </span>
                      )}
                    </div>
                    <div
                      className="mt-1.5 text-sm leading-relaxed text-foreground/90"
                      dangerouslySetInnerHTML={{ __html: item.content ?? "" }}
                    />
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>,
        document.body,
      )
    : null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mb-4 flex w-full items-center gap-3 rounded-2xl border border-primary/25 bg-primary/[0.06] px-3.5 py-3 text-left transition-transform active:scale-[0.99] md:hidden"
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
          <Megaphone className="size-4.5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[0.65rem] font-bold uppercase tracking-[0.18em] text-primary/80">
            {c("chrome.announcement")}
            {latest.sticky && (
              <span className="rounded bg-primary/15 px-1 py-0.5 text-[0.6rem] tracking-normal">
                {c("chrome.pinned")}
              </span>
            )}
          </span>
          <span className="mt-0.5 line-clamp-1 block text-sm font-semibold text-foreground/90">
            {stripHtml(latest.content ?? "", 48)}
          </span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-primary/70" />
      </button>
      {sheet}
    </>
  );
}
