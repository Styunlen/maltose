import { fetchReactionEmojiPacks } from "@/api/web/reactions";
import type {
  CustomEmojiMeta,
  ReactionEmojiPack,
  ReactionPackEmoji,
} from "@/api/shared/reactions";
import { t } from "@/lib/i18n/discussion";

const PACKS_CACHE_KEY = "__maltoseReactionPacksPromise";

export const PICKER_SCALE_MIN = 80;
export const PICKER_SCALE_MAX = 400;
export const PICKER_SCALE_DEFAULT = 100;
export const PICKER_SIZE_PX_MIN = 16;
export const PICKER_SIZE_PX_MAX = 200;

export interface PackEmojiSizing {
  /** Ratio (scale percent / 100), 0.8–4. */
  scale: number;
  /** Fixed emoji display size in px, or null to follow `scale`. */
  sizePx: number | null;
}

type PackCacheWindow = Window & {
  __maltoseReactionPacksPromise?: Promise<ReactionEmojiPack[]>;
};

/** Normalize a per-pack picker grid scale (percent) to an integer 80–400. */
export function normalizePickerScale(value: unknown): number {
  const numeric =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(numeric)) return PICKER_SCALE_DEFAULT;
  return Math.min(
    PICKER_SCALE_MAX,
    Math.max(PICKER_SCALE_MIN, Math.round(numeric)),
  );
}

/** Normalize an optional per-pack fixed emoji size (px) to 16–200 or null. */
export function normalizePickerSizePx(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const numeric =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(numeric)) return null;
  return Math.min(
    PICKER_SIZE_PX_MAX,
    Math.max(PICKER_SIZE_PX_MIN, Math.round(numeric)),
  );
}

/** Full reaction key for a pack emoji, keeping `custom:` prefix stable. */
export function reactionPackEmojiKey(emoji: {
  key?: string;
  emojiKey?: string;
}): string {
  const key = emoji.key?.trim();
  if (key?.startsWith("custom:")) return key;
  const slug = (emoji.emojiKey || key || "").trim();
  return `custom:${slug}`;
}

/** Map each custom reaction key to its pack's picker sizing. */
export function packEmojiSizingLookup(
  packs: ReactionEmojiPack[],
): Map<string, PackEmojiSizing> {
  const map = new Map<string, PackEmojiSizing>();
  for (const pack of packs) {
    const sizing: PackEmojiSizing = {
      scale: normalizePickerScale(pack.pickerScale) / 100,
      sizePx: normalizePickerSizePx(pack.pickerSizePx),
    };
    for (const emoji of pack.emojis ?? []) {
      const key = reactionPackEmojiKey(emoji);
      if (key !== "custom:") map.set(key, sizing);
    }
  }
  return map;
}

/** Shared client-side catalog loader (one request per page across islands). */
export function loadReactionEmojiPacks(): Promise<ReactionEmojiPack[]> {
  if (typeof window === "undefined") return Promise.resolve([]);
  const holder = window as PackCacheWindow;
  if (!holder[PACKS_CACHE_KEY]) {
    holder[PACKS_CACHE_KEY] = fetchReactionEmojiPacks().catch((err) => {
      delete holder[PACKS_CACHE_KEY];
      throw err;
    });
  }
  return holder[PACKS_CACHE_KEY]!;
}

export function customEmojiLookup(
  packs: ReactionEmojiPack[],
): Map<string, CustomEmojiMeta> {
  const map = new Map<string, CustomEmojiMeta>();
  for (const pack of packs) {
    for (const emoji of pack.emojis ?? []) {
      map.set(emoji.key, {
        id: emoji.id,
        key: emoji.key,
        name: emoji.name,
        url: emoji.url,
        originalUrl: emoji.originalUrl || emoji.url,
        enabled: emoji.enabled,
      });
    }
  }
  return map;
}

export function flattenPackEmojis(
  packs: ReactionEmojiPack[],
): ReactionPackEmoji[] {
  return packs.flatMap((pack) => pack.emojis ?? []);
}

export interface ReactionVisual {
  kind: "unicode" | "custom" | "unknown";
  key: string;
  text: string;
  name: string;
  url: string;
  originalUrl: string;
}

/**
 * Resolve a reaction key to renderable visual info. Custom keys fall back to
 * the catalog metadata when the summary/SSE payload did not carry it.
 */
export function resolveReactionVisual(
  key: string,
  meta?: CustomEmojiMeta | null,
  catalog?: Map<string, CustomEmojiMeta>,
): ReactionVisual {
  if (key.startsWith("unicode:")) {
    const text = key.slice("unicode:".length);
    return {
      kind: "unicode",
      key,
      text,
      name: text,
      url: "",
      originalUrl: "",
    };
  }
  if (key.startsWith("custom:")) {
    const resolved = meta ?? catalog?.get(key) ?? null;
    const name = resolved?.name?.trim() || t("reactionCustomEmoji");
    const url = resolved?.url ?? "";
    return {
      kind: "custom",
      key,
      text: name,
      name,
      url,
      originalUrl: resolved?.originalUrl || url,
    };
  }
  return {
    kind: "unknown",
    key,
    text: "🙂",
    name: "",
    url: "",
    originalUrl: "",
  };
}
