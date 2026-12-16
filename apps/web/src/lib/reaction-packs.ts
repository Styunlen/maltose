import {
  fetchReactionEmojiPacks,
  type CustomEmojiMeta,
  type ReactionEmojiPack,
  type ReactionPackEmoji,
} from "@/lib/reactions";

const PACKS_CACHE_KEY = "__maltoseReactionPacksPromise";

type PackCacheWindow = Window & {
  __maltoseReactionPacksPromise?: Promise<ReactionEmojiPack[]>;
};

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
    return { kind: "unicode", key, text, name: text, url: "" };
  }
  if (key.startsWith("custom:")) {
    const resolved = meta ?? catalog?.get(key) ?? null;
    const name = resolved?.name?.trim() || "自定义表情";
    return {
      kind: "custom",
      key,
      text: name,
      name,
      url: resolved?.url ?? "",
    };
  }
  return { kind: "unknown", key, text: "🙂", name: "", url: "" };
}
