/**
 * Transient "return to the comment surface you were using" target for the OTP
 * join flow (Plan A). OTP success reloads the page so SSR sees the new
 * session; this record lets the surface reopen the paragraph panel or reply
 * popup that hosted the OTP card.
 *
 * sessionStorage only: it is tab-local, never sent to the server, and is
 * cleared as soon as a surface consumes it.
 */
export type CommentAuthSurface = "main" | "panel" | "popup";

export interface CommentAuthRestore {
  surface: CommentAuthSurface;
  /** For a popup opened from the paragraph panel. */
  originSurface?: "main" | "panel";
  /** Paragraph panel anchor. */
  blockId?: string;
  /** Popup discussion root. */
  commentId?: number;
  /** Optional reply target inside the popup/panel/main composer. */
  parentId?: number | null;
  replyTargetName?: string | null;
}

const KEY = "maltose:comment-auth-return";
const MAX_AGE_MS = 10 * 60 * 1000;

export function rememberCommentAuthReturn(target: CommentAuthRestore): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      KEY,
      JSON.stringify({ ...target, at: Date.now() }),
    );
  } catch {
    // Storage can be unavailable (private mode/quota); the reload still works.
  }
}

export function peekCommentAuthReturn(): CommentAuthRestore | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CommentAuthRestore & { at?: number };
    if (!parsed?.surface) return null;
    if (typeof parsed.at === "number" && Date.now() - parsed.at > MAX_AGE_MS) {
      window.sessionStorage.removeItem(KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearCommentAuthReturn(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Ignore storage failures.
  }
}

export function consumeCommentAuthReturn(): CommentAuthRestore | null {
  const target = peekCommentAuthReturn();
  if (target) clearCommentAuthReturn();
  return target;
}
