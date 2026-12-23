"use client";

import * as React from "react";
import { Wrench } from "lucide-react";
import CenteredModal from "./CenteredModal";
import { t } from "@/lib/i18n";

export default function DevProgressDialog({
  open,
  onClose,
  html,
}: {
  open: boolean;
  onClose: () => void;
  html: string;
}) {
  return (
    <CenteredModal
      open={open}
      onClose={onClose}
      title={t("dev.inProgressTitle")}
      icon={<Wrench className="size-4 text-primary" />}
    >
      {html ? (
        <div
          className="changelog-prose"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          {t("dev.inProgressEmpty")}
        </p>
      )}
    </CenteredModal>
  );
}
