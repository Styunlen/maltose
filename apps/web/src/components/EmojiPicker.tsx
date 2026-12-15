"use client";

import * as React from "react";
import type { EmojiClickData } from "emoji-picker-react";
import { t } from "@/lib/copy";

const Picker = React.lazy(async () => {
  const mod = await import("emoji-picker-react");
  return { default: mod.default };
});

export default function EmojiPicker({
  onPick,
}: {
  onPick: (emoji: string) => void;
}) {
  const dark =
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("dark");
  return (
    <div className="reaction-emoji-picker" data-lenis-prevent>
      <React.Suspense
        fallback={
          <div className="flex h-80 items-center justify-center text-xs text-muted-foreground">
            {t("common.loading")}
          </div>
        }
      >
        <Picker
          onEmojiClick={(data: EmojiClickData) => onPick(data.emoji)}
          colorScheme={dark ? "dark" : "light"}
          width="100%"
          height={320}
          lazyLoadEmojis
          previewConfig={{ showPreview: false }}
          searchPlaceholder={t("reactions.pickerSearch")}
        />
      </React.Suspense>
    </div>
  );
}
