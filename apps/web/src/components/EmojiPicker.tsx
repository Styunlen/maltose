"use client";

import * as React from "react";
import type { EmojiClickData, EmojiRenderProps } from "emoji-picker-react";
import { Star, ZoomIn } from "lucide-react";
import { t, type CopyKey } from "@/lib/copy";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/toast";
import { BrowserClientError } from "@/api/web/client";
import {
  fetchReactionFavorites,
  toggleReactionFavorite,
} from "@/api/web/favorites";
import type { ReactionEmojiPack } from "@/api/shared/reactions";
import {
  customEmojiLookup,
  loadReactionEmojiPacks,
  packEmojiSizingLookup,
  reactionPackEmojiKey,
  resolveReactionVisual,
  type ReactionVisual,
} from "@/lib/reaction-packs";
import EmojiOriginalLightbox, {
  type EmojiPreviewTarget,
} from "@/components/EmojiOriginalLightbox";
import { useLongPress } from "@/lib/use-long-press";
import {
  readRecentReactions,
  RECENT_REACTIONS_EVENT,
} from "@/lib/reaction-history";
import {
  FAVORITES_EVENT,
  readLocalFavorites,
} from "@/lib/reaction-favorites";

const Picker = React.lazy(async () => {
  const mod = await import("emoji-picker-react");
  return { default: mod.default };
});

type PickerTab = "builtin" | "custom" | "recent" | "favorites";

interface VisiblePack {
  id: number;
  name: string;
  emojis: { key: string; sortOrder: number }[];
}

interface FavoriteContextValue {
  favorites: Set<string>;
  toggle: (key: string) => void;
}

const FavoriteContext = React.createContext<FavoriteContextValue | null>(null);

function EmojiCellWithFavorite({
  emoji,
  children,
  ...buttonProps
}: EmojiRenderProps) {
  const ctx = React.useContext(FavoriteContext);
  const reactionKey = emoji.isCustom
    ? `custom:${emoji.unified}`
    : `unicode:${emoji.emoji}`;
  const favorite = ctx?.favorites.has(reactionKey) ?? false;
  const starRef = React.useRef<HTMLSpanElement>(null);

  // emoji-picker-react listens for clicks with native listeners on its own
  // container, which run before React's delegated handlers. Stop the event at
  // the star in the native phase so favoriting never selects the emoji.
  React.useEffect(() => {
    const star = starRef.current;
    if (!star || !ctx) return;
    const stopBubble = (event: Event) => {
      event.stopPropagation();
    };
    const onMouseDown = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    const onClick = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      ctx.toggle(reactionKey);
    };
    star.addEventListener("pointerdown", stopBubble);
    star.addEventListener("mousedown", onMouseDown);
    star.addEventListener("click", onClick);
    return () => {
      star.removeEventListener("pointerdown", stopBubble);
      star.removeEventListener("mousedown", onMouseDown);
      star.removeEventListener("click", onClick);
    };
  }, [ctx, reactionKey]);

  return (
    <button
      {...buttonProps}
      className={cn(buttonProps.className, "reaction-emoji-cell")}
    >
      {children}
      {ctx && (
        <span
          ref={starRef}
          role="button"
          tabIndex={-1}
          aria-label={
            favorite ? t("reactions.favoriteRemove") : t("reactions.favoriteAdd")
          }
          title={
            favorite ? t("reactions.favoriteRemove") : t("reactions.favoriteAdd")
          }
          className={cn("reaction-emoji-star", favorite && "is-favorite")}
        >
          <Star
            className="size-2.5"
            fill={favorite ? "currentColor" : "none"}
          />
        </span>
      )}
    </button>
  );
}

function ReactionPickCell({
  itemKey,
  visual,
  favorite,
  itemScale,
  itemSizePx,
  onPick,
  onToggleFavorite,
  onPreview,
}: {
  itemKey: string;
  visual: ReactionVisual;
  favorite: boolean;
  itemScale: number;
  itemSizePx: number | null;
  onPick: (reactionKey: string) => void;
  onToggleFavorite: (reactionKey: string) => void;
  onPreview: (visual: ReactionVisual) => void;
}) {
  const canPreview = visual.kind === "custom" && Boolean(visual.url);
  const longPress = useLongPress(() => onPreview(visual), {
    enabled: canPreview,
  });
  const label = visual.name || visual.text;
  const wrapStyle = (
    itemSizePx !== null
      ? { "--reaction-pick-item-size": `${itemSizePx}px` }
      : { "--reaction-pick-item-scale": itemScale }
  ) as unknown as React.CSSProperties;

  return (
    <div className="reaction-pick-item-wrap" style={wrapStyle}>
      <button
        type="button"
        className="reaction-pick-item"
        title={label}
        aria-label={label}
        onClick={() => onPick(itemKey)}
        {...(canPreview ? longPress : {})}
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
          <span className="reaction-pick-glyph">{visual.text}</span>
        )}
      </button>
      {canPreview && (
        <button
          type="button"
          className="reaction-pick-preview"
          title={t("reactions.viewOriginal")}
          aria-label={t("reactions.viewOriginal")}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onPreview(visual);
          }}
        >
          <ZoomIn className="size-3" />
        </button>
      )}
      <button
        type="button"
        className={cn("reaction-pick-star", favorite && "is-favorite")}
        aria-label={
          favorite ? t("reactions.favoriteRemove") : t("reactions.favoriteAdd")
        }
        title={
          favorite ? t("reactions.favoriteRemove") : t("reactions.favoriteAdd")
        }
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onToggleFavorite(itemKey);
        }}
      >
        <Star className="size-3" fill={favorite ? "currentColor" : "none"} />
      </button>
    </div>
  );
}

export default function EmojiPicker({
  onPick,
  loggedIn,
}: {
  onPick: (reactionKey: string) => void;
  loggedIn: boolean;
}) {
  const [packs, setPacks] = React.useState<ReactionEmojiPack[]>([]);
  const [catalogLoading, setCatalogLoading] = React.useState(true);
  const [catalogError, setCatalogError] = React.useState(false);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [tab, setTab] = React.useState<PickerTab>("builtin");
  const [activePackId, setActivePackId] = React.useState<number | null>(null);
  const [recent, setRecent] = React.useState<string[]>([]);
  const [favorites, setFavorites] = React.useState<string[]>([]);
  const [favoritesLoggedIn, setFavoritesLoggedIn] = React.useState(false);
  const [previewEmoji, setPreviewEmoji] =
    React.useState<EmojiPreviewTarget | null>(null);
  const dark =
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("dark");

  React.useEffect(() => {
    let cancelled = false;
    setCatalogLoading(true);
    setCatalogError(false);
    loadReactionEmojiPacks()
      .then((value) => {
        if (!cancelled) setPacks(value);
      })
      .catch(() => {
        if (!cancelled) setCatalogError(true);
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  React.useEffect(() => {
    const syncRecent = () => setRecent(readRecentReactions());
    syncRecent();
    window.addEventListener(RECENT_REACTIONS_EVENT, syncRecent);
    window.addEventListener("storage", syncRecent);
    return () => {
      window.removeEventListener(RECENT_REACTIONS_EVENT, syncRecent);
      window.removeEventListener("storage", syncRecent);
    };
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    const onFavoritesEvent = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (Array.isArray(detail)) setFavorites(detail);
    };
    const load = () => {
      fetchReactionFavorites(loggedIn)
        .then((state) => {
          if (cancelled) return;
          setFavoritesLoggedIn(state.loggedIn);
          setFavorites(state.favorites);
        })
        .catch(() => {
          if (cancelled) return;
          setFavoritesLoggedIn(false);
          setFavorites(readLocalFavorites());
        });
    };
    load();
    window.addEventListener(FAVORITES_EVENT, onFavoritesEvent);
    window.addEventListener("storage", load);
    return () => {
      cancelled = true;
      window.removeEventListener(FAVORITES_EVENT, onFavoritesEvent);
      window.removeEventListener("storage", load);
    };
  }, [loggedIn]);

  const catalog = React.useMemo(() => customEmojiLookup(packs), [packs]);
  const sizingLookup = React.useMemo(
    () => packEmojiSizingLookup(packs),
    [packs],
  );
  const favoriteSet = React.useMemo(() => new Set(favorites), [favorites]);

  const openPreview = React.useCallback((visual: ReactionVisual) => {
    if (!visual.url) return;
    setPreviewEmoji({
      key: visual.key,
      name: visual.name || visual.text,
      url: visual.url,
      originalUrl: visual.originalUrl || visual.url,
    });
  }, []);
  const closePreview = React.useCallback(() => setPreviewEmoji(null), []);

  const toggleFavorite = React.useCallback(
    (key: string) => {
      const nextFav = !favorites.includes(key);
      const previous = favorites;
      setFavorites(
        nextFav ? [...previous, key] : previous.filter((item) => item !== key),
      );
      void toggleReactionFavorite(key, nextFav, favoritesLoggedIn)
        .then((list) => setFavorites(list))
        .catch((err) => {
          setFavorites(previous);
          // BrowserClientError: the shared client already toasted (or kept
          // expected 401s silent); only local validation errors toast here.
          if (err instanceof BrowserClientError) return;
          toast.error(
            err instanceof Error ? err.message : t("reactions.toggleFailed"),
          );
        });
    },
    [favorites, favoritesLoggedIn],
  );

  const favoriteCtx = React.useMemo<FavoriteContextValue>(
    () => ({ favorites: favoriteSet, toggle: toggleFavorite }),
    [favoriteSet, toggleFavorite],
  );

  const visiblePacks = React.useMemo<VisiblePack[]>(
    () =>
      packs
        .filter((pack) => pack.enabled !== false)
        .map((pack) => ({
          id: pack.id,
          name: pack.name,
          sortOrder: pack.sortOrder ?? 0,
          emojis: (pack.emojis ?? [])
            .filter((emoji) => emoji.enabled && emoji.url)
            .map((emoji) => ({
              key: reactionPackEmojiKey(emoji),
              sortOrder: emoji.sortOrder ?? 0,
            }))
            .sort((a, b) => a.sortOrder - b.sortOrder),
        }))
        .filter((pack) => pack.emojis.length > 0)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map(({ id, name, emojis }) => ({ id, name, emojis })),
    [packs],
  );

  const activePack = React.useMemo(
    () =>
      visiblePacks.find((pack) => pack.id === activePackId) ??
      visiblePacks[0] ??
      null,
    [activePackId, visiblePacks],
  );

  React.useEffect(() => {
    if (!activePack) {
      if (activePackId !== null) setActivePackId(null);
      return;
    }
    if (activePackId !== activePack.id) setActivePackId(activePack.id);
  }, [activePack, activePackId]);

  const handlePickerClick = (data: EmojiClickData) => {
    const key = data.isCustom
      ? `custom:${data.unified}`
      : `unicode:${data.emoji}`;
    onPick(key);
  };

  const renderKeyGrid = (keys: string[], emptyKey: CopyKey) => {
    const visible = keys.filter((key) => {
      if (!key.startsWith("custom:")) return true;
      return Boolean(resolveReactionVisual(key, null, catalog).url);
    });
    if (visible.length === 0) {
      return <div className="reaction-picker-empty">{t(emptyKey)}</div>;
    }
    const items = visible.map((key) => {
      const visual = resolveReactionVisual(key, null, catalog);
      const sizing = key.startsWith("custom:") ? sizingLookup.get(key) : undefined;
      return {
        key,
        visual,
        scale: sizing?.scale ?? 1,
        sizePx: sizing?.sizePx ?? null,
      };
    });
    const gridCandidates = items.map(({ scale, sizePx }) =>
      sizePx !== null
        ? `max(2.15rem, calc(${sizePx}px + 0.7rem))`
        : `calc(2.15rem * ${Math.max(1, scale)})`,
    );
    const gridMin =
      gridCandidates.length <= 1
        ? (gridCandidates[0] ?? "2.15rem")
        : `max(${gridCandidates.join(", ")})`;
    return (
      <div
        className="reaction-pick-grid"
        style={
          { "--reaction-pick-grid-min": gridMin } as React.CSSProperties
        }
      >
        {items.map(({ key, visual, scale, sizePx }) => (
          <ReactionPickCell
            key={key}
            itemKey={key}
            visual={visual}
            favorite={favoriteSet.has(key)}
            itemScale={scale}
            itemSizePx={sizePx}
            onPick={onPick}
            onToggleFavorite={toggleFavorite}
            onPreview={openPreview}
          />
        ))}
      </div>
    );
  };

  const hasCustomPacks = visiblePacks.length > 0;

  const renderCustomPane = () => {
    if (catalogLoading) {
      return (
        <div className="reaction-picker-pack-pane">
          <div className="reaction-picker-empty">{t("common.loading")}</div>
        </div>
      );
    }
    if (catalogError) {
      return (
        <div className="reaction-picker-pack-pane">
          <div className="reaction-picker-empty">
            {t("reactions.loadFailed")}{" "}
            <button
              type="button"
              className="reaction-picker-retry"
              onClick={() => setReloadKey((value) => value + 1)}
            >
              {t("common.retry")}
            </button>
          </div>
        </div>
      );
    }
    if (!activePack) {
      return (
        <div className="reaction-picker-pack-pane">
          <div className="reaction-picker-empty">
            {t("reactions.customEmpty")}
          </div>
        </div>
      );
    }
    return (
      <div className="reaction-picker-pack-pane">
        <div
          className="reaction-picker-packs"
          role="tablist"
          aria-label={t("reactions.packSelectorLabel")}
        >
          {visiblePacks.map((pack) => {
            const active = pack.id === activePack.id;
            return (
              <button
                key={pack.id}
                type="button"
                role="tab"
                aria-selected={active}
                title={t("reactions.packEmojiCount", {
                  count: pack.emojis.length,
                })}
                className={cn(
                  "reaction-picker-tab",
                  "reaction-picker-pack",
                  active && "is-active",
                )}
                onClick={() => setActivePackId(pack.id)}
              >
                {pack.name}
              </button>
            );
          })}
        </div>
        <div className="reaction-picker-grid-pane" data-lenis-prevent>
          {renderKeyGrid(
            activePack.emojis.map((emoji) => emoji.key),
            "reactions.customEmpty",
          )}
        </div>
        <div className="reaction-picker-note reaction-picker-touch-hint">
          {t("reactions.longPressHint")}
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="reaction-picker">
      <div className="reaction-picker-tabs" role="tablist" aria-label={t("reactions.pickerTitle")}>
        {(
          [
            ["builtin", "reactions.builtin"],
            ["custom", "reactions.custom"],
            ["recent", "reactions.recent"],
            ["favorites", "reactions.favorites"],
          ] as const
        ).map(([id, copyKey]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={cn(
              "reaction-picker-tab",
              tab === id && "is-active",
            )}
            onClick={() => setTab(id)}
          >
            {t(copyKey)}
            {id === "custom" && hasCustomPacks && tab !== id && (
              <span className="reaction-picker-tab-dot" aria-hidden="true" />
            )}
          </button>
        ))}
      </div>

      {tab === "builtin" && (
        <div className="reaction-emoji-picker" data-lenis-prevent>
          <FavoriteContext.Provider value={favoriteCtx}>
            <React.Suspense
              fallback={
                <div className="flex h-80 items-center justify-center text-xs text-muted-foreground">
                  {t("common.loading")}
                </div>
              }
            >
              <Picker
                onEmojiClick={handlePickerClick}
                colorScheme={dark ? "dark" : "light"}
                width="100%"
                height={320}
                lazyLoadEmojis
                previewConfig={{ showPreview: false }}
                searchPlaceholder={t("reactions.pickerSearch")}
                components={{ Emoji: EmojiCellWithFavorite }}
              />
            </React.Suspense>
          </FavoriteContext.Provider>
        </div>
      )}

      {tab === "custom" && renderCustomPane()}

      {(tab === "recent" || tab === "favorites") && (
        <div className="reaction-picker-grid-pane" data-lenis-prevent>
          {tab === "recent"
            ? renderKeyGrid(recent, "reactions.recentEmpty")
            : renderKeyGrid(favorites, "reactions.favoritesEmpty")}
        </div>
      )}
      </div>
      <EmojiOriginalLightbox emoji={previewEmoji} onClose={closePreview} />
    </>
  );
}
