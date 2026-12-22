"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { t } from "@/lib/copy";

export interface EmojiPreviewTarget {
  key?: string;
  name: string;
  url: string;
  originalUrl?: string;
}

/**
 * Shared original-image lightbox for custom emojis (picker cells and reaction
 * pills). Portals to document.body so popover overflow cannot clip it.
 */
export default function EmojiOriginalLightbox({
  emoji,
  onClose,
}: {
  emoji: EmojiPreviewTarget | null;
  onClose: () => void;
}) {
  const [fallbackToThumb, setFallbackToThumb] = React.useState(false);
  const closeRef = React.useRef<HTMLButtonElement>(null);
  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;

  React.useEffect(() => {
    setFallbackToThumb(false);
  }, [emoji?.key, emoji?.url, emoji?.originalUrl]);

  React.useEffect(() => {
    if (!emoji) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        // Capture phase: close only the topmost lightbox without dismissing
        // the underlying emoji picker popover.
        event.preventDefault();
        event.stopImmediatePropagation();
        onCloseRef.current();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    closeRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      previousFocus?.focus?.();
    };
  }, [emoji]);

  if (!emoji || typeof document === "undefined") return null;
  const name = emoji.name || t("reactions.custom");
  const src = fallbackToThumb
    ? emoji.url
    : emoji.originalUrl || emoji.url;

  return createPortal(
    <div
      className="emoji-original-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={t("reactions.originalTitle", { name })}
      data-emoji-original-lightbox
      onClick={(event) => {
        if (event.target === event.currentTarget) onCloseRef.current();
      }}
    >
      <div className="emoji-original-lightbox__panel">
        <button
          ref={closeRef}
          type="button"
          className="emoji-original-lightbox__close"
          aria-label={t("common.close")}
          title={t("common.close")}
          onClick={() => onCloseRef.current()}
        >
          <X className="size-5" />
        </button>
        <img
          className="emoji-original-lightbox__img"
          src={src}
          alt={name}
          draggable={false}
          onError={() => {
            if (!fallbackToThumb) setFallbackToThumb(true);
          }}
        />
        <div className="emoji-original-lightbox__caption">{name}</div>
      </div>
    </div>,
    document.body,
  );
}
