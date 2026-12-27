"use client";

import * as React from "react";
import { SmilePlus, ZoomIn } from "lucide-react";
import { Popover } from "@animate-ui/react/primitives/base-ui/popover";
import { PreviewCard } from "@animate-ui/react/primitives/base-ui/preview-card";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n/discussion";
import { toast } from "@/lib/toast";
import {
  emojiToReactionKey,
  type ReactionObjectType,
  type ReactionSummary,
} from "@/api/shared/reactions";
import { resolveReactionVisual, type ReactionVisual } from "@/lib/reaction-packs";
import { recordRecentReaction } from "@/lib/reaction-history";
import {
  ensureReactionSummary,
  getReactionEntry,
  hydrateReactionSummary,
  subscribeReaction,
  toggleReaction,
  type ReactionEntry,
} from "@/stores/reaction-store";
import EmojiPicker from "@/components/EmojiPicker";
import EmojiOriginalLightbox, {
  type EmojiPreviewTarget,
} from "@/components/EmojiOriginalLightbox";
import { useLongPress } from "@/lib/use-long-press";
import { useCommentReactionSummary } from "@/components/comment/comment-reaction-context";

const QUICK_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🎉"];
const QUICK_KEY_SET = new Set(QUICK_EMOJIS.map(emojiToReactionKey));

function ReactionPill({
  visual,
  className,
  title,
  ariaLabel,
  ariaPressed,
  onClick,
  onPreview,
  children,
}: {
  visual: ReactionVisual;
  className: string;
  title: string;
  ariaLabel: string;
  ariaPressed: boolean;
  onClick: () => void;
  onPreview: (visual: ReactionVisual) => void;
  children: React.ReactNode;
}) {
  const canPreview = visual.kind === "custom" && Boolean(visual.url);
  const longPress = useLongPress(() => onPreview(visual), {
    enabled: canPreview,
  });

  if (!canPreview) {
    return (
      <button
        type="button"
        className={className}
        title={title}
        aria-label={ariaLabel}
        aria-pressed={ariaPressed}
        onClick={onClick}
      >
        {children}
      </button>
    );
  }

  return (
    <span className="reaction-pill-wrap">
      <button
        type="button"
        className={className}
        title={title}
        aria-label={ariaLabel}
        aria-pressed={ariaPressed}
        onClick={onClick}
        {...longPress}
      >
        {children}
      </button>
      <button
        type="button"
        className="reaction-pill-preview"
        title={t("reactionViewOriginal")}
        aria-label={t("reactionViewOriginal")}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onPreview(visual);
        }}
      >
        <ZoomIn className="size-3" />
      </button>
    </span>
  );
}

export default function ReactionBar({
  objectType,
  objectId,
  size = "md",
  className,
  initialSummary = null,
  variant = "compact",
  loggedIn,
}: {
  objectType: ReactionObjectType;
  objectId: number;
  size?: "sm" | "md";
  className?: string;
  /** Public SSR summary (no viewer `reacted`); hydrated then refreshed client-side. */
  initialSummary?: ReactionSummary | null;
  /** Compact pill + popup for comments/moments; inline bar for the end of a post. */
  variant?: "compact" | "inline";
  /** SSR auth state; guests use local favorites/recent without favorites API calls. */
  loggedIn: boolean;
}) {
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [quickOpen, setQuickOpen] = React.useState(false);
  const [previewEmoji, setPreviewEmoji] =
    React.useState<EmojiPreviewTarget | null>(null);
  const pointerTypeRef = React.useRef<string | null>(null);
  const pickerOpenRef = React.useRef(false);
  const previewOpenRef = React.useRef(false);

  const commentContextSummary = useCommentReactionSummary(
    objectType === "comment" ? objectId : 0,
  );
  const resolvedInitialSummary =
    initialSummary ?? (objectType === "comment" ? commentContextSummary : null);

  const initialEntry = React.useMemo<ReactionEntry | null>(
    () =>
      resolvedInitialSummary
        ? { summary: resolvedInitialSummary, loading: false }
        : null,
    [resolvedInitialSummary],
  );

  const subscribe = React.useCallback(
    (listener: () => void) => subscribeReaction(objectType, objectId, listener),
    [objectType, objectId],
  );
  const snapshot = React.useCallback(() => {
    const current = getReactionEntry(objectType, objectId);
    if (current.summary === null && initialEntry) return initialEntry;
    return current;
  }, [objectType, objectId, initialEntry]);
  const entry = React.useSyncExternalStore(subscribe, snapshot, snapshot);

  React.useEffect(() => {
    if (resolvedInitialSummary) {
      hydrateReactionSummary(objectType, objectId, resolvedInitialSummary);
    }
    ensureReactionSummary(objectType, objectId);
  }, [objectType, objectId, resolvedInitialSummary]);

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

  const openEmojiPreview = React.useCallback(
    (visual: ReactionVisual) => {
      if (!visual.url) return;
      previewOpenRef.current = true;
      closePopups();
      setPreviewEmoji({
        key: visual.key,
        name: visual.name || visual.text,
        url: visual.url,
        originalUrl: visual.originalUrl || visual.url,
      });
    },
    [closePopups],
  );

  const closeEmojiPreview = React.useCallback(() => {
    previewOpenRef.current = false;
    setPreviewEmoji(null);
  }, []);

  const toggle = (reactionKey: string) => {
    closePopups();
    void toggleReaction(objectType, objectId, reactionKey)
      .then(() => {
        recordRecentReaction(reactionKey);
      })
      .catch(() => {
        toast.error(t("reactionToggleFailed"));
      });
  };

  const handleQuickOpenChange = React.useCallback(
    (open: boolean) => {
      if (open && (pickerOpenRef.current || previewOpenRef.current)) return;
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

  if (variant === "inline") {
    const reactedKeys = new Set(summary?.reacted ?? []);
    const quickCounts = new Map<string, number>();
    const quickRowReacted = new Set<string>();
    for (const reaction of reactions) {
      if (!QUICK_KEY_SET.has(reaction.key)) continue;
      if (reaction.count > 0) {
        quickCounts.set(
          reaction.key,
          (quickCounts.get(reaction.key) ?? 0) + reaction.count,
        );
      }
      if (reaction.reacted === true) quickRowReacted.add(reaction.key);
    }
    const extraReactions = reactions.filter(
      (reaction) => reaction.count > 0 && !QUICK_KEY_SET.has(reaction.key),
    );

    return (
      <>
        <div
          role="group"
          aria-label={t("reactionBarLabel")}
        className={cn(
          "flex w-full max-w-full flex-col items-center gap-2.5",
          className,
        )}
      >
        <div className="flex max-w-full flex-wrap items-center justify-center gap-2">
          <div className="flex shrink-0 items-center gap-1 rounded-full border border-border/60 bg-muted/40 p-1 pointer-coarse:gap-0.5 max-[380px]:gap-0.5">
            {QUICK_EMOJIS.map((emoji) => {
              const key = emojiToReactionKey(emoji);
              const count = quickCounts.get(key) ?? 0;
              const reacted =
                reactedKeys.has(key) || quickRowReacted.has(key);
              const ariaLabel =
                count > 0
                  ? t(count === 1 ? "reactionCountOne" : "reactionCountMany", { emoji, count })
                  : emoji;
              return (
                <button
                  key={key}
                  type="button"
                  className={cn(
                    "group relative inline-flex size-9 shrink-0 items-center justify-center rounded-full text-lg leading-none transition-colors pointer-coarse:size-10 pointer-coarse:text-xl max-[380px]:pointer-coarse:size-[2.375rem] max-[351px]:pointer-coarse:size-9",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                    reacted
                      ? "bg-primary/12 ring-1 ring-inset ring-primary/35 hover:bg-primary/15"
                      : "hover:bg-background/80 active:bg-background/60",
                  )}
                  title={emoji}
                  aria-label={ariaLabel}
                  aria-pressed={reacted}
                  onClick={() => toggle(key)}
                >
                  <span
                    aria-hidden="true"
                    className="inline-block transition-transform duration-150 motion-safe:group-hover:scale-110"
                  >
                    {emoji}
                  </span>
                  {count > 0 && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        "pointer-events-none absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full border px-1 text-[0.625rem] font-medium leading-none tabular-nums",
                        reacted
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border/60 bg-background text-muted-foreground",
                      )}
                    >
                      {count > 99 ? "99+" : count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <Popover.Root open={pickerOpen} onOpenChange={setPickerOpen}>
            <Popover.Trigger
              aria-label={t("reactionMore")}
              title={t("reactionMore")}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border/60 bg-background/60 px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background pointer-coarse:h-10 pointer-coarse:px-3.5 pointer-coarse:text-[0.8125rem] max-[430px]:w-9 max-[430px]:justify-center max-[430px]:px-0 max-[430px]:pointer-coarse:w-10 max-[430px]:pointer-coarse:px-0"
            >
              <SmilePlus
                className="size-3.5 pointer-coarse:size-4"
                aria-hidden="true"
              />
              <span className="max-[430px]:hidden">
                {t("reactionMoreShort")}
              </span>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner
                side="top"
                align="center"
                sideOffset={8}
                collisionPadding={12}
                className="z-[95]"
              >
                <Popover.Popup className="w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-border/70 bg-popover p-1 shadow-xl outline-none">
                  <EmojiPicker loggedIn={loggedIn} onPick={(reactionKey) => toggle(reactionKey)} />
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        </div>

        {extraReactions.length > 0 && (
          <div className="flex max-w-full flex-wrap items-center justify-center gap-1.5 pointer-coarse:gap-2">
            {extraReactions.map((reaction) => {
              const reacted =
                reaction.reacted === true || reactedKeys.has(reaction.key);
              const visual = resolveReactionVisual(
                reaction.key,
                reaction.customEmoji,
              );
              const label = visual.name || visual.text;
              return (
                <ReactionPill
                  key={reaction.key}
                  visual={visual}
                  className={cn(
                    "inline-flex h-9 max-w-full items-center gap-1.5 rounded-full border px-3 text-sm leading-none transition-colors pointer-coarse:h-10 pointer-coarse:px-3.5",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                    reacted
                      ? "border-primary/50 bg-primary/12 text-foreground"
                      : "border-border/60 bg-background/60 text-muted-foreground hover:border-primary/40 hover:text-foreground",
                  )}
                  title={label}
                  ariaLabel={t(reaction.count === 1 ? "reactionCountOne" : "reactionCountMany", { emoji: visual.text, count: reaction.count })}
                  ariaPressed={reacted}
                  onClick={() => toggle(reaction.key)}
                  onPreview={openEmojiPreview}
                >
                  {visual.kind === "custom" && visual.url ? (
                    <img
                      className="reaction-emoji-img"
                      src={visual.url}
                      alt={visual.name}
                      loading="lazy"
                      draggable={false}
                      data-no-lightbox
                      style={{ width: "1.125rem", height: "1.125rem" }}
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="text-lg leading-none"
                    >
                      {visual.text}
                    </span>
                  )}
                  <span className="text-xs tabular-nums">
                    {reaction.count}
                  </span>
                </ReactionPill>
              );
            })}
          </div>
        )}
        </div>
        <EmojiOriginalLightbox emoji={previewEmoji} onClose={closeEmojiPreview} />
      </>
    );
  }

  return (
    <>
      <PreviewCard.Root
        open={quickOpen && !pickerOpen && !previewEmoji}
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
            <ReactionPill
              key={reaction.key}
              visual={visual}
              className={pillClass(reacted)}
              title={label}
              ariaLabel={label}
              ariaPressed={reacted}
              onClick={() => toggle(reaction.key)}
              onPreview={openEmojiPreview}
            >
              {visual.kind === "custom" && visual.url ? (
                <img
                  className="reaction-emoji-img"
                  src={visual.url}
                  alt={visual.name}
                  loading="lazy"
                  draggable={false}
                  data-no-lightbox
                />
              ) : (
                <span aria-hidden="true">{visual.text}</span>
              )}
              <span className="tabular-nums">{reaction.count}</span>
            </ReactionPill>
          );
        })}

        <Popover.Root open={pickerOpen} onOpenChange={handlePickerOpenChange}>
          <Popover.Trigger
            aria-label={t("reactionAdd")}
            title={t("reactionAdd")}
            onPointerDown={(event) => {
              pointerTypeRef.current = event.pointerType || "mouse";
            }}
            className={cn(
              "inline-flex items-center justify-center rounded-full border border-border/60 bg-background/60 text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary",
              compact ? "size-6" : "size-7",
            )}
          >
            <SmilePlus className={compact ? "size-3.5" : "size-4"} />
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner
              sideOffset={8}
              align="start"
              collisionPadding={12}
              className="z-[95]"
            >
              <Popover.Popup className="w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-border/70 bg-popover p-1 shadow-xl outline-none">
                <EmojiPicker loggedIn={loggedIn} onPick={(reactionKey) => toggle(reactionKey)} />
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
              aria-label={t("reactionMore")}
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
                aria-label={t("reactionMore")}
                title={t("reactionMore")}
                className="ml-0.5 inline-flex h-7 items-center gap-1 rounded-full border border-border/60 bg-background/60 px-2 text-xs font-semibold text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
              >
                <SmilePlus className="size-3.5" />
                <span>{t("reactionMoreShort")}</span>
              </button>
            </span>
          </PreviewCard.Popup>
        </PreviewCard.Positioner>
      </PreviewCard.Portal>
      </PreviewCard.Root>
      <EmojiOriginalLightbox emoji={previewEmoji} onClose={closeEmojiPreview} />
    </>
  );
}
