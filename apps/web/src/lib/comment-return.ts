"use client";

import * as React from "react";

/**
 * Cross-island return-to-reading state (ADR-0045).
 *
 * `ReadingTools` (global shell island) and `CommentSection` are independent
 * Astro islands, so
 * a module-level store can be bundled twice. The state therefore lives on
 * `window` and changes broadcast through a CustomEvent — the same pattern as
 * `maltose:comment-posted`. The value is in-memory only (never persisted).
 */

export type CommentReturnSource = "comments" | "toc";

export interface CommentReturnState {
  origin: number;
  source: CommentReturnSource;
}

const WINDOW_KEY = "__maltoseCommentReturn";
const EVENT = "maltose:comment-return-change";

function read(): CommentReturnState | null {
  if (typeof window === "undefined") return null;
  return (
    (window as unknown as Record<string, CommentReturnState | null>)[
      WINDOW_KEY
    ] ?? null
  );
}

function publish(state: CommentReturnState | null): void {
  if (typeof window === "undefined") return;
  (window as unknown as Record<string, CommentReturnState | null>)[WINDOW_KEY] =
    state;
  window.dispatchEvent(
    new CustomEvent<CommentReturnState | null>(EVENT, { detail: state }),
  );
}

export function getCommentReturn(): CommentReturnState | null {
  return read();
}

export function setCommentReturn(
  origin: number,
  source: CommentReturnSource,
): void {
  if (!Number.isFinite(origin)) return;
  publish({ origin, source });
}

export function clearCommentReturn(): void {
  publish(null);
}

export function subscribeCommentReturn(
  callback: (state: CommentReturnState | null) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<CommentReturnState | null>).detail;
    callback(detail ?? null);
  };
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}

/** Subscribe from a client component; SSR/first render is always `null`. */
export function useCommentReturn(): CommentReturnState | null {
  const [state, setState] = React.useState<CommentReturnState | null>(null);

  React.useEffect(() => {
    setState(read());
    return subscribeCommentReturn(setState);
  }, []);

  return state;
}
