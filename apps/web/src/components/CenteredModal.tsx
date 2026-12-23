"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { t } from "@/lib/i18n";

interface CenteredModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  ariaLabel?: string;
  icon?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Shared centered modal chrome for small informational dialogs (dev-site
 * progress, version log). Mirrors AnnouncementDialog's Esc / backdrop /
 * scroll-lock behavior.
 */
export default function CenteredModal({
  open,
  onClose,
  title,
  ariaLabel,
  icon,
  footer,
  children,
}: CenteredModalProps) {
  React.useEffect(() => {
    if (!open) return;

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);

    const lenis = (
      window as unknown as { __lenis?: { stop: () => void; start: () => void } }
    ).__lenis;
    lenis?.stop();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKey);
      lenis?.start();
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel || title}
    >
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden
      />
      <div className="relative flex max-h-[80vh] w-full max-w-lg flex-col rounded-2xl border border-border/50 bg-background/85 shadow-2xl backdrop-blur-xl">
        <div className="flex items-center gap-2 border-b border-border/40 px-5 py-4">
          {icon}
          <h2 className="font-display text-base font-bold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            className="ml-auto rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
          >
            <X className="size-4" />
          </button>
        </div>
        <div
          data-lenis-prevent
          className="custom-scrollbar flex-1 overflow-y-auto overscroll-contain px-5 py-4"
        >
          {children}
        </div>
        {footer && (
          <div className="border-t border-border/40 px-5 py-3">{footer}</div>
        )}
      </div>
    </div>,
    document.body,
  );
}
