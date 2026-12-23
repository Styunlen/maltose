"use client";

import * as React from "react";
import { t } from "@/lib/i18n/discussion";
import { createPortal } from "react-dom";
import { History, Trash2, X } from "lucide-react";
import ConfirmDialog from "@/components/ConfirmDialog";
import { resolveHistoryEntries, type FlatComment } from "@maltose/core/comment";
import {
  deleteCommentHistoryEntry,
  fetchCommentHistory,
  setCommentHistoryVisibility,
} from "@/api/web/comments";

interface HistoryEntry {
  id: string;
  time: number;
  initial: boolean;
  contentHtml: string | null;
}

type Visibility = "inherit" | "public" | "private";

function formatEntryTime(unix: number): string {
  const date = new Date(unix * 1000);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Comment edit history (ADR-0046). Fetched lazily from /api/comments/history
 * when the edited label is opened. The endpoint returns newest first; the
 * newest entry has no stored content (it is the live comment), so it reuses
 * the already-rendered `comment.content`. Ordering/label rules live in the
 * shared `resolveHistoryEntries` model so the web and the mini-program cannot
 * drift apart again.
 */
export function CommentHistoryDialog({
  comment,
  canManage,
  canSetVisibility,
  visibility,
  historyPublic,
  onVisibilityChange,
  onClose,
}: {
  comment: FlatComment;
  canManage: boolean;
  canSetVisibility: boolean;
  visibility: Visibility;
  historyPublic: boolean;
  onVisibilityChange: (next: Visibility, nextPublic: boolean) => void;
  onClose: () => void;
}) {
  const [entries, setEntries] = React.useState<HistoryEntry[] | null>(null);
  const [error, setError] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [currentVisibility, setCurrentVisibility] =
    React.useState<Visibility>(visibility);
  const [effectivePublic, setEffectivePublic] =
    React.useState(historyPublic);
  const [saving, setSaving] = React.useState(false);
  const [pendingDelete, setPendingDelete] =
    React.useState<HistoryEntry | null>(null);
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => setMounted(true), []);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchCommentHistory(comment.databaseId);
      setEntries(Array.isArray(data.entries) ? data.entries : []);
      if (typeof data.visibility === "string") {
        setCurrentVisibility(data.visibility as Visibility);
      }
      setEffectivePublic(Boolean(data.public));
    } catch (err) {
      setError(
        err instanceof Error && err.message ? err.message : t("historyLoadFailed"),
      );
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, [comment.databaseId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  const changeVisibility = async (next: Visibility) => {
    setSaving(true);
    try {
      const data = await setCommentHistoryVisibility({
        commentId: comment.databaseId,
        visibility: next,
      });
      if (!data.success) {
        setError(data?.error || t("visibilityUpdateFailed"));
        return;
      }
      const visibility = data.visibility as Visibility;
      setCurrentVisibility(visibility);
      setEffectivePublic(Boolean(data.public));
      onVisibilityChange(visibility, Boolean(data.public));
    } catch (err) {
      setError(
        err instanceof Error && err.message ? err.message : t("visibilityUpdateFailed"),
      );
    } finally {
      setSaving(false);
    }
  };

  const deleteEntry = async () => {
    if (!pendingDelete) return;
    setSaving(true);
    try {
      const data = await deleteCommentHistoryEntry({
        commentId: comment.databaseId,
        entryId: pendingDelete.id,
      });
      if (!data.success) {
        setError(data?.error || t("historyDeleteFailed"));
        return;
      }
      await load();
    } catch (err) {
      setError(
        err instanceof Error && err.message ? err.message : t("historyDeleteFailed"),
      );
    } finally {
      setSaving(false);
      setPendingDelete(null);
    }
  };

  // Newest first, current version on top (shared model with the mini-program).
  const resolved = resolveHistoryEntries(entries ?? [], comment.content, canManage);

  const body = (
    <div
      className="comment-history-dialog fixed inset-0 z-[10000] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t("commentHistory")}
    >
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden
      />
      <div className="relative flex max-h-[82dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border/60 bg-background shadow-2xl">
        <div className="flex items-center gap-2 border-b border-border/50 px-4 py-3">
          <History className="size-4 text-primary" />
          <h2 className="font-display text-base font-bold">{t("editHistory")}</h2>
          <span className="text-xs text-muted-foreground">
            {t(resolved.length === 1 ? "versionOne" : "versionMany", { count: resolved.length })}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("close")}
            className="ml-auto flex size-9 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
          >
            <X className="size-4" />
          </button>
        </div>

        {canSetVisibility && (
          <div className="flex flex-wrap items-center gap-2 border-b border-border/40 px-4 py-2.5">
            <span className="text-xs font-semibold text-muted-foreground">
              {t("historyPublic")}
            </span>
            <div className="ml-auto inline-flex rounded-full border border-border/60 p-0.5">
              {(
                [
                  ["inherit", t("inheritSite")],
                  ["public", t("public")],
                  ["private", t("private")],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  disabled={saving}
                  onClick={() => changeVisibility(value)}
                  className={`min-h-8 rounded-full px-2.5 text-[0.7rem] font-semibold transition-colors ${
                    currentVisibility === value
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="w-full text-[0.65rem] text-muted-foreground">
              {t("visibilityStatus", { status: effectivePublic ? t("public") : t("authorAndOwnerOnly") })}
            </span>
          </div>
        )}

        <div
          data-lenis-prevent
          className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3"
        >
          {loading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {t("loading")}
            </p>
          ) : error ? (
            <p className="py-8 text-center text-sm text-destructive">{error}</p>
          ) : resolved.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {t("noEditHistory")}
            </p>
          ) : (
            <ol className="flex flex-col gap-3">
              {resolved.map(({ entry, isCurrent, isOriginal, html, deletable }) => {
                return (
                  <li
                    key={entry.id}
                    className="rounded-xl border border-border/50 bg-card/50 p-3"
                  >
                    <div className="flex items-center gap-2 text-[0.7rem] text-muted-foreground">
                      <time>{formatEntryTime(entry.time)}</time>
                      {isOriginal && (
                        <span className="rounded bg-muted px-1.5 py-0.5 font-semibold">
                          {t("originalVersion")}
                        </span>
                      )}
                      {isCurrent && (
                        <span className="rounded bg-primary/15 px-1.5 py-0.5 font-semibold text-primary">
                          {t("currentVersion")}
                        </span>
                      )}
                      {deletable && (
                        <button
                          type="button"
                          onClick={() => setPendingDelete(entry)}
                          disabled={saving}
                          className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-destructive transition-colors hover:bg-destructive/10"
                          aria-label={t("deleteHistoryVersion")}
                        >
                          <Trash2 className="size-3.5" />
                          {t("delete")}
                        </button>
                      )}
                    </div>
                    <div
                      className="chat-content cherry-markdown mt-2 text-sm leading-relaxed [&_img]:max-w-full"
                      dangerouslySetInnerHTML={{ __html: html || "" }}
                    />
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title={t("deleteHistoryTitle")}
        description={t("deleteHistoryDescription")}
        confirmLabel={t("delete")}
        cancelLabel={t("cancel")}
        onConfirm={() => void deleteEntry()}
      />
    </div>
  );

  return mounted ? createPortal(body, document.body) : null;
}
