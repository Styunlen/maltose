"use client";

import * as React from "react";
import type {
  CustomEmoji,
  EmojiClickData,
  EmojiRenderProps,
} from "emoji-picker-react";
import { Star } from "lucide-react";
import { t, type CopyKey } from "@/lib/copy";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/toast";
import type { ReactionEmojiPack } from "@/lib/reactions";
import {
  customEmojiLookup,
  loadReactionEmojiPacks,
  resolveReactionVisual,
} from "@/lib/reaction-packs";
import {
  readRecentReactions,
  RECENT_REACTIONS_EVENT,
} from "@/lib/reaction-history";
import {
  FAVORITES_EVENT,
  fetchReactionFavorites,
  readLocalFavorites,
  toggleReactionFavorite,
} from "@/lib/reaction-favorites";

const Picker = React.lazy(async () => {
  const mod = await import("emoji-picker-react");
  return { default: mod.default };
});

type PickerTab = "all" | "recent" | "favorites";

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
  return (
    <button
      {...buttonProps}
      className={cn(buttonProps.className, "reaction-emoji-cell")}
    >
      {children}
      {ctx && (
        <span
          role="button"
          tabIndex={-1}
          aria-label={
            favorite ? t("reactions.favoriteRemove") : t("reactions.favoriteAdd")
          }
          title={
            favorite ? t("reactions.favoriteRemove") : t("reactions.favoriteAdd")
          }
          className={cn("reaction-emoji-star", favorite && "is-favorite")}
          onMouseDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            ctx.toggle(reactionKey);
          }}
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

export default function EmojiPicker({
  onPick,
}: {
  onPick: (reactionKey: string) => void;
}) {
  const [packs, setPacks] = React.useState<ReactionEmojiPack[]>([]);
  const [catalogLoading, setCatalogLoading] = React.useState(true);
  const [catalogError, setCatalogError] = React.useState(false);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [tab, setTab] = React.useState<PickerTab>("all");
  const [recent, setRecent] = React.useState<string[]>([]);
  const [favorites, setFavorites] = React.useState<string[]>([]);
  const [favoritesLoggedIn, setFavoritesLoggedIn] = React.useState(false);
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
      fetchReactionFavorites()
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
  }, []);

  const catalog = React.useMemo(() => customEmojiLookup(packs), [packs]);
  const favoriteSet = React.useMemo(() => new Set(favorites), [favorites]);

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

  const customEmojis = React.useMemo<CustomEmoji[]>(
    () =>
      packs.flatMap((pack) =>
        (pack.emojis ?? [])
          .filter((emoji) => emoji.enabled && emoji.url)
          .map((emoji) => ({
            id: emoji.emojiKey.toLowerCase(),
            names: [
              emoji.name,
              ...emoji.keywords
                .split(/[\s,，]+/)
                .map((item) => item.trim())
                .filter(Boolean),
            ],
            imgUrl: emoji.url,
            group: pack.name,
          })),
      ),
    [packs],
  );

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
    return (
      <div className="reaction-pick-grid">
        {visible.map((key) => {
          const visual = resolveReactionVisual(key, null, catalog);
          const favorite = favoriteSet.has(key);
          return (
            <div className="reaction-pick-item-wrap" key={key}>
              <button
                type="button"
                className="reaction-pick-item"
                title={visual.name || visual.text}
                aria-label={visual.name || visual.text}
                onClick={() => onPick(key)}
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
                  <span className="reaction-pick-glyph">{visual.text}</span>
                )}
              </button>
              <button
                type="button"
                className={cn("reaction-pick-star", favorite && "is-favorite")}
                aria-label={
                  favorite
                    ? t("reactions.favoriteRemove")
                    : t("reactions.favoriteAdd")
                }
                title={
                  favorite
                    ? t("reactions.favoriteRemove")
                    : t("reactions.favoriteAdd")
                }
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  toggleFavorite(key);
                }}
              >
                <Star
                  className="size-3"
                  fill={favorite ? "currentColor" : "none"}
                />
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="reaction-picker">
      <div className="reaction-picker-tabs" role="tablist" aria-label={t("reactions.pickerTitle")}>
        {(
          [
            ["all", "reactions.all"],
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
          </button>
        ))}
      </div>

      {tab === "all" ? (
        <>
          {catalogError && (
            <div className="reaction-picker-note">
              {t("reactions.loadFailed")}{" "}
              <button
                type="button"
                className="reaction-picker-retry"
                onClick={() => setReloadKey((value) => value + 1)}
              >
                {t("common.retry")}
              </button>
            </div>
          )}
          {catalogLoading && (
            <div className="reaction-picker-note">{t("common.loading")}</div>
          )}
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
                  customEmojis={customEmojis}
                  components={{ Emoji: EmojiCellWithFavorite }}
                />
              </React.Suspense>
            </FavoriteContext.Provider>
          </div>
        </>
      ) : (
        <div className="reaction-picker-grid-pane" data-lenis-prevent>
          {tab === "recent"
            ? renderKeyGrid(recent, "reactions.recentEmpty")
            : renderKeyGrid(favorites, "reactions.favoritesEmpty")}
        </div>
      )}
    </div>
  );
}
