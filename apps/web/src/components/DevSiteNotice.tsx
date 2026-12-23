"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";
import DevProgressDialog from "./DevProgressDialog";

export default function DevSiteNotice({
  inProgressHtml = "",
  className,
}: {
  inProgressHtml?: string;
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={t("dev.inProgressTitle")}
        className={cn(
          "cursor-pointer whitespace-nowrap text-[0.7rem] font-semibold text-primary/80 transition-colors hover:text-primary",
          className,
        )}
      >
        {t("dev.siteNotice")}
      </button>
      <DevProgressDialog
        open={open}
        onClose={() => setOpen(false)}
        html={inProgressHtml}
      />
    </>
  );
}
