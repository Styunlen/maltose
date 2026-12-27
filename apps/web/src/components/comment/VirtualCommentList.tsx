"use client";

import * as React from "react";
import { t } from "@/lib/i18n/discussion";
import { localizedDayLabel } from "@/lib/relative-time";
import { useVirtualizer } from "@tanstack/react-virtual";
import { MessageGroup } from "@/components/ui/message";
import { ChatMessage } from "./ChatMessage";
import {
  buildChatSections,
  buildCommentChatRows,
  type CommentChatCommentRow,
  type CommentChatRow,
  type FlatComment,
} from "@maltose/core/comment";

/**
 * Shared virtualized comment timeline (ADR-0051).
 *
 * Main = footer chat with bidirectional cursor loaders/status rows and a
 * return-to-latest overlay. Panel/popup = bounded block/thread lists inside
 * their own scroll containers; same rows, day pills and ChatMessage, no
 * pagination chrome. Rows are measured individually because markdown/images/
 * inline edit boxes change height.
 */

export interface VirtualCommentListProps {
  comments: FlatComment[];
  scrollElement: HTMLDivElement;
  /** Main keeps pagination/loaders; panel/popup are bounded block/thread lists. */
  variant?: "main" | "panel" | "popup";
  initialScroll?: "top" | "bottom";
  hasOlder?: boolean;
  hasNewer?: boolean;
  loadingOlder?: boolean;
  loadingNewer?: boolean;
  errorOlder?: boolean;
  errorNewer?: boolean;
  onLoadOlder?: () => void;
  onLoadNewer?: () => void;
  onRetryOlder?: () => void;
  onRetryNewer?: () => void;
  justJoined?: boolean;
  highlightedId?: number | null;
  label?: string;
  /** Imperative scroll request from a deep link / menu jump. */
  focusRequest?: { databaseId: number; token: number } | null;
  /** Increment to scroll back to the newest message after a reset. */
  latestToken?: number;
  /** Report whether the "回到最新" overlay should be visible. */
  onReturnVisibilityChange?: (show: boolean) => void;
}

export interface VirtualCommentListHandle {
  scrollToComment: (databaseId: number) => void;
  scrollToLatest: () => void;
}

type StatusRow = {
  kind: "status";
  key: string;
  position: "top" | "bottom";
};
type Row = CommentChatRow | StatusRow;

function StatusLine({
  children,
  retry,
}: {
  children: React.ReactNode;
  retry?: () => void;
}) {
  return (
    <div className="flex min-h-11 items-center justify-center gap-2 px-3 text-[0.72rem] font-semibold text-muted-foreground">
      {children}
      {retry && (
        <button
          type="button"
          onClick={retry}
          className="rounded-full border border-border bg-background px-2.5 py-1 text-[0.7rem] font-bold text-primary transition-colors hover:bg-primary/10"
        >
          {t("retry")}
        </button>
      )}
    </div>
  );
}

export const VirtualCommentList = React.forwardRef<
  VirtualCommentListHandle,
  VirtualCommentListProps
>(function VirtualCommentList(
  {
    comments,
    scrollElement,
    variant = "main",
    initialScroll = "bottom",
    hasOlder = false,
    hasNewer = false,
    loadingOlder = false,
    loadingNewer = false,
    errorOlder = false,
    errorNewer = false,
    onLoadOlder,
    onLoadNewer,
    onRetryOlder,
    onRetryNewer,
    justJoined = false,
    highlightedId = null,
    label = t("groupChat"),
    focusRequest = null,
    latestToken = 0,
    onReturnVisibilityChange,
  },
  ref,
) {
  const rows = React.useMemo<Row[]>(() => {
    const base = buildCommentChatRows(buildChatSections(comments));
    const join: CommentChatRow[] = justJoined
      ? [{ kind: "system", key: "system-join", text: t("joinedGroup") }]
      : [];
    if (variant !== "main") return [...base, ...join];
    const top: StatusRow = {
      kind: "status",
      key: "status-top",
      position: "top",
    };
    const bottom: StatusRow = {
      kind: "status",
      key: "status-bottom",
      position: "bottom",
    };
    return [top, ...base, ...join, bottom];
  }, [comments, justJoined, variant]);

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollElement,
    estimateSize: () => 140,
    overscan: 8,
    getItemKey: (index) => rows[index]?.key ?? index,
  });

  const lastCommentIndex = React.useCallback(() => {
    for (let i = rows.length - 1; i >= 0; i -= 1) {
      if (rows[i]?.kind === "comment" || rows[i]?.kind === "system") return i;
    }
    return -1;
  }, [rows]);

  const rowsRef = React.useRef(rows);
  React.useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  const returnVisibleRef = React.useRef(false);
  const pillRef = React.useRef<HTMLSpanElement | null>(null);
  const [stickyDay, setStickyDay] = React.useState<{
    key: string;
    label: string;
  } | null>(null);
  const stickyDayRef = React.useRef<{ key: string; label: string } | null>(
    null,
  );

  // Initial latest window opens at the newest message. Rows measure after the
  // first paint, so repeat for a few frames until the total height settles.
  const didInitialScrollRef = React.useRef(false);
  const initialScrollSettledRef = React.useRef(false);
  React.useEffect(() => {
    if (didInitialScrollRef.current) return;
    const index = lastCommentIndex();
    if (index < 0) return;
    didInitialScrollRef.current = true;
    let attempt = 0;
    let raf = 0;
    const run = () => {
      const el = scrollElement;
      if (initialScroll === "top") {
        el.scrollTop = 0;
      } else {
        // Jump straight to the current maximum: the virtualizer grows the
        // spacer as rows measure, so repeating this for a few frames keeps us
        // pinned to the newest message.
        el.scrollTop = el.scrollHeight;
      }
      attempt += 1;
      if (attempt < 5) {
        raf = window.requestAnimationFrame(run);
      } else {
        // Only now may the top/bottom sentinels trigger loads; the initial
        // scrollTop=0 would otherwise fetch an older page on mount.
        initialScrollSettledRef.current = true;
        el.dispatchEvent(new Event("scroll"));
      }
    };
    run();
    return () => window.cancelAnimationFrame(raf);
  }, [initialScroll, lastCommentIndex, virtualizer, scrollElement]);

  // First comment just joined: keep the welcome row visible.
  React.useEffect(() => {
    if (!justJoined) return;
    const id = window.requestAnimationFrame(() => {
      const index = lastCommentIndex();
      if (index >= 0) virtualizer.scrollToIndex(index, { align: "end" });
    });
    return () => window.cancelAnimationFrame(id);
  }, [justJoined, lastCommentIndex, virtualizer]);

  React.useImperativeHandle(
    ref,
    () => ({
      scrollToComment(databaseId: number) {
        const index = rows.findIndex(
          (row) =>
            row.kind === "comment" && row.comment.databaseId === databaseId,
        );
        if (index >= 0) {
          virtualizer.scrollToIndex(index, { align: "center" });
        }
      },
      scrollToLatest() {
        const index = lastCommentIndex();
        if (index >= 0) virtualizer.scrollToIndex(index, { align: "end" });
      },
    }),
    [rows, virtualizer, lastCommentIndex],
  );

  // Deep-link / menu jump. Re-run for a few frames so row measurement settles
  // on the final height before we call it done.
  React.useEffect(() => {
    if (!focusRequest) return;
    let cancelled = false;
    let attempt = 0;
    const run = () => {
      if (cancelled) return;
      const index = rowsRef.current.findIndex(
        (row) =>
          row.kind === "comment" &&
          row.comment.databaseId === focusRequest.databaseId,
      );
      if (index >= 0) {
        virtualizer.scrollToIndex(index, { align: "center" });
      }
      attempt += 1;
      if (attempt < 4) window.requestAnimationFrame(run);
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [focusRequest, virtualizer]);

  // "回到最新" / ReadingTools jump: the newest message after a reset.
  React.useEffect(() => {
    if (latestToken === 0) return;
    let attempt = 0;
    const run = () => {
      const index = lastCommentIndex();
      if (index >= 0) virtualizer.scrollToIndex(index, { align: "end" });
      attempt += 1;
      if (attempt < 4) window.requestAnimationFrame(run);
    };
    run();
  }, [latestToken, lastCommentIndex, virtualizer]);

  // Scroll-position driven loading (infinite in both directions).
  React.useEffect(() => {
    const el = scrollElement;
    if (!el) return;
    let raf = 0;
    const tick = () => {
      raf = 0;
      if (!initialScrollSettledRef.current) return;
      if (variant === "main") {
        const nearTop = el.scrollTop < 240;
        const nearBottom =
          el.scrollHeight - el.scrollTop - el.clientHeight < 240;
        if (nearTop && hasOlder && !loadingOlder && !errorOlder)
          onLoadOlder?.();
        if (nearBottom && hasNewer && !loadingNewer && !errorNewer)
          onLoadNewer?.();
        const show =
          hasNewer ||
          el.scrollHeight - el.scrollTop - el.clientHeight > 360;
        if (
          onReturnVisibilityChange &&
          returnVisibleRef.current !== show
        ) {
          returnVisibleRef.current = show;
          onReturnVisibilityChange(show);
        }
      }

      // Simulate the old per-day sticky pill being pushed by its section
      // boundary. Done directly on the node (not React state) so it tracks
      // every scroll frame without re-rendering the virtual list.
      const pill = pillRef.current;
      if (!pill) return;
      const items = virtualizer.getVirtualItems();
      const top = el.scrollTop;
      const currentItem = items.find((item) => {
        const row = rowsRef.current[item.index];
        return (
          row?.kind === "comment" && item.start + item.size > top + 2
        );
      });
      if (!currentItem) {
        pill.style.transform = "";
        return;
      }
      const activeRow = rowsRef.current[currentItem.index];
      if (activeRow?.kind === "comment") {
        if (stickyDayRef.current?.key !== activeRow.dayKey) {
          const next = { key: activeRow.dayKey, label: activeRow.dayLabel };
          stickyDayRef.current = next;
          setStickyDay(next);
        }
      }
      const nextDayIndex = rowsRef.current.findIndex(
        (row, index) => index > currentItem.index && row.kind === "day",
      );
      let sectionBottom = Number.POSITIVE_INFINITY;
      if (nextDayIndex >= 0) {
        const lastItem = items.find((item) => item.index === nextDayIndex - 1);
        const nextItem = items.find((item) => item.index === nextDayIndex);
        if (lastItem) sectionBottom = lastItem.start + lastItem.size;
        else if (nextItem) sectionBottom = nextItem.start;
      }
      if (!Number.isFinite(sectionBottom)) {
        pill.style.transform = "";
        return;
      }
      const pillHeight = pill.offsetHeight || 22;
      const overlap = top + 8 + pillHeight - sectionBottom;
      const translate = Math.max(
        -(pillHeight + 8),
        Math.min(0, -overlap),
      );
      pill.style.transform =
        translate === 0 ? "" : `translateY(${translate}px)`;
    };
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(tick);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      el.removeEventListener("scroll", onScroll);
    };
  }, [
    scrollElement,
    hasOlder,
    hasNewer,
    loadingOlder,
    loadingNewer,
    errorOlder,
    errorNewer,
    onLoadOlder,
    onLoadNewer,
    onReturnVisibilityChange,
    variant,
    virtualizer,
  ]);

  const virtualItems = virtualizer.getVirtualItems();
  const viewportTop = scrollElement.scrollTop;
  // Overscan renders rows above the viewport; the sticky label must follow the
  // first row the reader can actually see, not the first rendered one.
  const visibleItems = virtualItems.filter(
    (item) => item.start + item.size > viewportTop + 2,
  );
  const firstCommentRow = visibleItems
    .map((item) => rows[item.index])
    .find((row): row is CommentChatCommentRow => row?.kind === "comment");
  const activeDayKey = stickyDay?.key ?? firstCommentRow?.dayKey;
  const activeDayLabel = stickyDay?.label ?? firstCommentRow?.dayLabel;
  // While the top loader/status row is on screen, the inline day row already
  // shows the date; the floating pill would cover the status text.
  const topStatusVisible = visibleItems.some((item) => {
    const row = rows[item.index];
    return row?.kind === "status" && row.position === "top";
  });

  const renderStatus = (row: StatusRow) => {
    const top = row.position === "top";
    const loading = top ? loadingOlder : loadingNewer;
    const error = top ? errorOlder : errorNewer;
    const more = top ? hasOlder : hasNewer;
    const retry = top ? onRetryOlder : onRetryNewer;
    if (loading) return <StatusLine>{top ? t("olderMessageLoad") : t("latestMessageLoad")}</StatusLine>;
    if (error) return <StatusLine retry={retry}>{top ? t("olderMessageFailed") : t("latestMessageFailed")}</StatusLine>;
    if (!more)
      return (
        <StatusLine>
          {top ? t("allMessagesShown") : t("latestMessagesShown")}
        </StatusLine>
      );
    return (
      <StatusLine>
        {top ? t("scrollUpForOlder") : t("scrollDownForNewer")}
      </StatusLine>
    );
  };

  const renderRow = (row: Row) => {
    if (row.kind === "status") return renderStatus(row);
    if (row.kind === "system") {
      return (
        <p
          role="status"
          className="py-3 text-center text-[0.72rem] font-semibold text-muted-foreground"
        >
          {row.text}
        </p>
      );
    }
    if (row.kind === "day") {
      const covered =
        !topStatusVisible && !!activeDayKey && row.dayKey === activeDayKey;
      return (
        <div className="flex justify-center py-3">
          <span
            aria-hidden={covered || undefined}
            className={`rounded-full border border-border/60 bg-background/80 px-3 py-0.5 text-[0.68rem] font-semibold text-muted-foreground transition-opacity duration-150 ${
              covered ? "opacity-0" : ""
            }`}
          >
            {localizedDayLabel(row.label)}
          </span>
        </div>
      );
    }
    return (
      <MessageGroup role="listitem" className="px-1">
        <ChatMessage
          comment={row.comment}
          showAvatar={row.showAvatar}
          showHeader={row.showHeader}
          scope="main"
          highlighted={highlightedId === row.comment.databaseId}
        />
      </MessageGroup>
    );
  };

  return (
    <>
      {activeDayLabel && !topStatusVisible && (
        <div className="pointer-events-none sticky top-2 z-10 flex h-0 items-start justify-center">
          <span
            ref={pillRef}
            className="rounded-full border border-border/60 bg-background/85 px-3 py-0.5 text-[0.68rem] font-semibold text-muted-foreground shadow-sm backdrop-blur will-change-transform"
          >
            {localizedDayLabel(activeDayLabel)}
          </span>
        </div>
      )}
      <div
        role="list"
        aria-label={label}
        style={{
          height: virtualizer.getTotalSize(),
          position: "relative",
          width: "100%",
        }}
      >
        {virtualItems.map((item) => {
          const row = rows[item.index];
          if (!row) return null;
          return (
            <div
              key={item.key}
              data-index={item.index}
              ref={virtualizer.measureElement}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                transform: `translateY(${item.start}px)`,
              }}
            >
              {renderRow(row)}
            </div>
          );
        })}
      </div>
    </>
  );
});
