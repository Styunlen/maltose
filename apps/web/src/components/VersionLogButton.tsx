"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { t } from "@/lib/copy";
import ChangelogDialog from "./ChangelogDialog";
import type { ChangelogVersion } from "@/lib/changelog";

export default function VersionLogButton({
  latest = null,
  className,
}: {
  latest?: ChangelogVersion | null;
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "cursor-pointer whitespace-nowrap text-[0.72rem] font-semibold text-foreground/70 transition-colors hover:text-primary",
          className,
        )}
      >
        {t("changelog.entry")}
      </button>
      <ChangelogDialog
        open={open}
        onClose={() => setOpen(false)}
        latest={latest}
      />
    </>
  );
}
