"use client";

import * as React from "react";
import ConfirmDialog from "@/components/ConfirmDialog";
import { t as c } from "@/lib/i18n/chrome";

// Intercept clicks on external links site-wide and ask for confirmation
// before navigating away (see ADR-0022). Uses document-level event delegation
// so dynamically rendered links (markdown, comments) are covered too.
function isExternal(href: string): boolean {
  if (!/^https?:\/\//i.test(href)) return false;
  try {
    const url = new URL(href);
    return url.hostname !== window.location.hostname;
  } catch {
    return false;
  }
}

export default function ExternalLinkGuard() {
  const [pendingUrl, setPendingUrl] = React.useState<string | null>(null);

  React.useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const anchor = (e.target as HTMLElement).closest?.("a[href]");
      if (!anchor) return;
      const href = anchor.getAttribute("href") || "";
      if (!isExternal(href)) return;
      // Respect modifier clicks (Ctrl/Cmd) — those already mean new-tab intent.
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      setPendingUrl(href);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return (
    <ConfirmDialog
      open={pendingUrl !== null}
      onOpenChange={(o) => {
        if (!o) setPendingUrl(null);
      }}
      title={c("chrome.externalTitle")}
      description={
        pendingUrl ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm text-muted-foreground">{c("chrome.externalMessage")}</span>
            <code
              className="block max-w-full rounded-md bg-muted px-2 py-1.5 text-xs text-foreground break-all font-mono"
            >
              {pendingUrl}
            </code>
            <span className="text-xs text-muted-foreground mt-0.5">
              {c("chrome.externalWarning")}
            </span>
          </div>
        ) : undefined
      }
      confirmLabel={c("chrome.continue")}
      cancelLabel={c("chrome.cancel")}
      confirmVariant="primary"
      onConfirm={() => {
        if (pendingUrl) {
          window.open(pendingUrl, "_blank", "noopener,noreferrer");
        }
        setPendingUrl(null);
      }}
    />
  );
}
