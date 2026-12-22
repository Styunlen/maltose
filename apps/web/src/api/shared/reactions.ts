/**
 * Shared reaction types and pure helpers.
 *
 * Zero runtime side effects: safe to import from both SSR modules and browser
 * code (and from tests running in Node).
 */

export interface CustomEmojiMeta {
  id: number;
  key: string;
  name: string;
  url: string;
  originalUrl?: string;
  enabled?: boolean;
}

export interface ReactionCount {
  key: string;
  count: number;
  reacted?: boolean;
  customEmoji?: CustomEmojiMeta | null;
}

export interface ReactionSummary {
  objectId: number;
  total: number;
  reactions: ReactionCount[];
  reacted: string[];
}

export interface ReactionPackEmoji {
  id: number;
  packId: number;
  packName: string;
  key: string;
  emojiKey: string;
  name: string;
  keywords: string;
  url: string;
  originalUrl?: string;
  enabled: boolean;
  sortOrder: number;
}

export interface ReactionEmojiPack {
  id: number;
  name: string;
  enabled?: boolean;
  sortOrder: number;
  pickerScale?: number;
  pickerSizePx?: number | null;
  emojis: ReactionPackEmoji[];
}

export type ReactionObjectType = "post" | "comment" | "moment";

export function isReactionKey(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 120) {
    return false;
  }
  if (value.startsWith("unicode:")) {
    return value.slice("unicode:".length).trim().length > 0;
  }
  if (value.startsWith("custom:")) {
    return /^[a-z0-9_-]{1,64}$/.test(value.slice("custom:".length));
  }
  return false;
}

export function reactionKeyToEmoji(key: string): string {
  if (key.startsWith("unicode:")) return key.slice("unicode:".length);
  return "🙂";
}

export function emojiToReactionKey(emoji: string): string {
  return `unicode:${emoji}`;
}
