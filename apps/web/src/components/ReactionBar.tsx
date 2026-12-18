"use client";

import * as React from "react";
import { Plus, SmilePlus } from "lucide-react";
import { Popover } from "@animate-ui/react/primitives/base-ui/popover";
import { PreviewCard } from "@animate-ui/react/primitives/base-ui/preview-card";
import { cn } from "@/lib/utils";
import { t } from "@/lib/copy";
import { toast } from "@/lib/toast";
import {
  emojiToReactionKey,
  type ReactionObjectType,
} from "@/lib/reactions";
import { resolveReactionVisual } from "@/lib/reaction-packs";
import { recordRecentReaction } from "@/lib/reaction-history";
import {
  ensureReactionSummary,
  getReactionEntry,
  subscribeReaction,
  toggleReaction,
} from "@/stores/reaction-store";
import EmojiPicker from "@/components/EmojiPicker";

const QUICK_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🎉"];

export default function ReactionBar({
  objectType,
  objectId,
  size = "md",
  className,
}: {
  objectType: ReactionObjectType;
  objectId: number;
  size?: "sm" | "md";
  className?: string;
}) {
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [quickOpen, setQuickOpen] = React.useState(false);
  const pointerTypeRef = React.useRef<string | null>(null);
  const pickerOpenRef = React.useRef(false);

  const subscribe = React.useCallback(
    (listener: () => void) => subscribeReaction(objectType, objectId, listener),
    [objectType, objectId],
  );
  const snapshot = React.useCallback(
    () => getReactionEntry(objectType, objectId),
    [objectType, objectId],
  );
  const entry = React.useSyncExternalStore(subscribe, snapshot, snapshot);

  React.useEffect(() => {
    ensureReactionSummary(objectType, objectId);
  }, [objectType, objectId]);

  const isTouchActivation = React.useCallback(() => {
    if (pointerTypeRef.current) return pointerTypeRef.current === "touch";
    return (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(hover: none), (pointer: coarse)").matches
    );
  }, []);

  const closePopups = React.useCallback(() => {
    pickerOpenRef.current = false;
    setPickerOpen(false);
    setQuickOpen(false);
  }, []);

  const toggle = (reactionKey: string) => {
    closePopups();
    void toggleReaction(objectType, objectId, reactionKey)
      .then(() => {
        recordRecentReaction(reactionKey);
      })
      .catch(() => {
        toast.error(t("reactions.toggleFailed"));
      });
  };

  const handleQuickOpenChange = React.useCallback(
    (open: boolean) => {
      if (open && pickerOpenRef.current) return;
      if (open && isTouchActivation()) {
        // Touch taps open the quick bar explicitly from the "+" button.
        return;
      }
      setQuickOpen(open);
    },
    [isTouchActivation],
  );

  const handlePickerOpenChange = React.useCallback(
    (open: boolean) => {
      if (open && isTouchActivation()) {
        // On touch, "+" shows the six quick reactions first; its "更多"
        // button opens the full emoji picker.
        pickerOpenRef.current = false;
        setPickerOpen(false);
        setQuickOpen(true);
        return;
      }
      pickerOpenRef.current = open;
      setPickerOpen(open);
      if (open) setQuickOpen(false);
    },
    [isTouchActivation],
  );

  const openFullPickerFromQuick = () => {
    pickerOpenRef.current = true;
    setQuickOpen(false);
    setPickerOpen(true);
  };

  if (!objectId) return null;
  const summary = entry.summary;
  const reactions = summary?.reactions ?? [];
  const compact = size === "sm";

  const pillClass = (reacted: boolean) =>
    cn(
      "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs leading-none transition-colors",
      reacted
        ? "border-primary/50 bg-primary/12 text-foreground"
        : "border-border/60 bg-background/60 text-muted-foreground hover:border-primary/40 hover:text-foreground",
      compact ? "h-6 text-[0.7rem]" : "h-7",
    );

  return (
    <PreviewCard.Root
      open={quickOpen && !pickerOpen}
      onOpenChange={handleQuickOpenChange}
    >
      <PreviewCard.Trigger
        render={<span />}
        className={cn(
          "relative inline-flex flex-wrap items-center gap-1.5",
          className,
        )}
        delay={120}
        closeDelay={220}
      >
        {reactions.map((reaction) => {
          const reacted =
            reaction.reacted === true ||
            (summary?.reacted.includes(reaction.key) ?? false);
          const visual = resolveReactionVisual(
            reaction.key,
            reaction.customEmoji,
          );
          const label = visual.name || visual.text;
          return (
            <button
              key={reaction.key}
              type="button"
              className={pillClass(reacted)}
              title={label}
              aria-label={label}
              aria-pressed={reacted}
              onClick={() => toggle(reaction.key)}
            >
              {visual.kind === "custom" && visual.url ? (
                <img
                  className="reaction-emoji-img"
                  src={visual.url}
                  alt={visual.name}
                  loading="lazy"
                  draggable={false}
                />
              ) : (
                <span aria-hidden="true">{visual.text}</span>
              )}
              <span className="tabular-nums">{reaction.count}</span>
            </button>
          );
        })}

        <Popover.Root open={pickerOpen} onOpenChange={handlePickerOpenChange}>
          <Popover.Trigger
            aria-label={t("reactions.add")}
            title={t("reactions.add")}
            onPointerDown={(event) => {
              pointerTypeRef.current = event.pointerType || "mouse";
            }}
            className={cn(
              "inline-flex items-center justify-center rounded-full border border-border/60 bg-background/60 text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary",
              compact ? "size-6" : "size-7",
            )}
          >
            {compact ? (
              <Plus className="size-3.5" />
            ) : (
              <SmilePlus className="size-4" />
            )}
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner
              sideOffset={8}
              align="start"
              collisionPadding={12}
              className="z-[95]"
            >
              <Popover.Popup className="w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-border/70 bg-popover p-1 shadow-xl outline-none">
                <EmojiPicker onPick={(reactionKey) => toggle(reactionKey)} />
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      </PreviewCard.Trigger>

      <PreviewCard.Portal>
        <PreviewCard.Positioner
          side="top"
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className="z-[95]"
        >
          <PreviewCard.Popup className="rounded-full border border-border/70 bg-popover p-1 shadow-lg outline-none">
            <span
              className="flex items-center gap-0.5"
              role="group"
              aria-label={t("reactions.more")}
            >
              {QUICK_EMOJIS.map((emoji) => {
                const key = emojiToReactionKey(emoji);
                const active = summary?.reacted.includes(key) ?? false;
                return (
                  <button
                    key={emoji}
                    type="button"
                    className={cn(
                      "flex size-7 items-center justify-center rounded-full text-base transition-transform hover:scale-125",
                      active && "bg-primary/15",
                    )}
                    title={emoji}
                    aria-pressed={active}
                    onClick={() => toggle(key)}
                  >
                    {emoji}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={openFullPickerFromQuick}
                aria-label={t("reactions.more")}
                title={t("reactions.more")}
                className="ml-0.5 inline-flex h-7 items-center gap-1 rounded-full border border-border/60 bg-background/60 px-2 text-xs font-semibold text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
              >
                <SmilePlus className="size-3.5" />
                <span>{t("reactions.moreShort")}</span>
              </button>
            </span>
          </PreviewCard.Popup>
        </PreviewCard.Positioner>
      </PreviewCard.Portal>
    </PreviewCard.Root>
  );
}
