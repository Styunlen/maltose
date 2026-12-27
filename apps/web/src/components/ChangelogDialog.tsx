"use client";

import * as React from "react";
import { ScrollText } from "lucide-react";
import CenteredModal from "./CenteredModal";
import { localizedHref, t } from "@/lib/i18n";
import type { ChangelogVersion } from "@/lib/changelog";

export default function ChangelogDialog({
  open,
  onClose,
  latest,
}: {
  open: boolean;
  onClose: () => void;
  latest: ChangelogVersion | null;
}) {
  return (
    <CenteredModal
      open={open}
      onClose={onClose}
      title={t("changelog.title")}
      icon={<ScrollText className="size-4 text-primary" />}
      footer={
        <a
          href={localizedHref("/changelog")}
          onClick={onClose}
          className="inline-flex items-center justify-center rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
        >
          {t("changelog.viewAll")}
        </a>
      }
    >
      {latest ? (
        <article>
          <header className="mb-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="rounded bg-primary/15 px-1.5 py-0.5 font-mono text-xs font-bold text-primary">
              v{latest.version}
            </span>
            {latest.date && (
              <time
                dateTime={latest.date}
                className="text-xs text-muted-foreground"
              >
                {latest.date}
              </time>
            )}
            {latest.title && (
              <h3 className="w-full font-display text-base font-bold text-foreground">
                {latest.title}
              </h3>
            )}
          </header>
          <div
            className="changelog-prose"
            dangerouslySetInnerHTML={{ __html: latest.bodyHtml }}
          />
        </article>
      ) : (
        <p className="text-sm text-muted-foreground">{t("changelog.empty")}</p>
      )}
    </CenteredModal>
  );
}
