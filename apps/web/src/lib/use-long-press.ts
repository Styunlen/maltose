"use client";

import * as React from "react";

export interface LongPressOptions {
  enabled?: boolean;
  delayMs?: number;
  moveTolerancePx?: number;
}

export interface LongPressHandlers {
  onPointerDown: (event: React.PointerEvent) => void;
  onPointerMove: (event: React.PointerEvent) => void;
  onPointerUp: (event: React.PointerEvent) => void;
  onPointerCancel: (event: React.PointerEvent) => void;
  onPointerLeave: (event: React.PointerEvent) => void;
  onClickCapture: (event: React.MouseEvent) => void;
  onContextMenu: (event: React.MouseEvent) => void;
}

/**
 * Touch/pen long-press helper. Desktop hover/focus affordances live in the
 * callers; this only runs for non-mouse pointers and suppresses the click that
 * follows a successful long press.
 */
export function useLongPress(
  onLongPress: () => void,
  options: LongPressOptions = {},
): LongPressHandlers {
  const {
    enabled = true,
    delayMs = 450,
    moveTolerancePx = 10,
  } = options;
  const callbackRef = React.useRef(onLongPress);
  callbackRef.current = onLongPress;
  const timerRef = React.useRef<number | null>(null);
  const startRef = React.useRef<{ x: number; y: number } | null>(null);
  const touchPointerAtRef = React.useRef(0);
  const suppressClickUntilRef = React.useRef(0);

  const clearTimer = React.useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startRef.current = null;
  }, []);

  React.useEffect(() => clearTimer, [clearTimer]);

  const onPointerDown = React.useCallback(
    (event: React.PointerEvent) => {
      if (!enabled || event.pointerType === "mouse") return;
      if (event.pointerType === "pen" && event.button !== 0) return;
      touchPointerAtRef.current = Date.now();
      clearTimer();
      startRef.current = { x: event.clientX, y: event.clientY };
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        startRef.current = null;
        suppressClickUntilRef.current = Date.now() + 900;
        callbackRef.current();
      }, delayMs);
    },
    [clearTimer, delayMs, enabled],
  );

  const onPointerMove = React.useCallback(
    (event: React.PointerEvent) => {
      const start = startRef.current;
      if (!start) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (Math.hypot(dx, dy) > moveTolerancePx) clearTimer();
    },
    [clearTimer, moveTolerancePx],
  );

  const onPointerEnd = React.useCallback(() => {
    clearTimer();
  }, [clearTimer]);

  const onClickCapture = React.useCallback((event: React.MouseEvent) => {
    if (Date.now() < suppressClickUntilRef.current) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, []);

  const onContextMenu = React.useCallback((event: React.MouseEvent) => {
    if (Date.now() - touchPointerAtRef.current < 1500) {
      event.preventDefault();
    }
  }, []);

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: onPointerEnd,
    onPointerCancel: onPointerEnd,
    onPointerLeave: onPointerEnd,
    onClickCapture,
    onContextMenu,
  };
}
