export interface CustomEmojiMeta {
  id: number;
  key: string;
  name: string;
  url: string;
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
  enabled: boolean;
  sortOrder: number;
}

export interface ReactionEmojiPack {
  id: number;
  name: string;
  enabled?: boolean;
  sortOrder: number;
  emojis: ReactionPackEmoji[];
}

export type ReactionObjectType = "post" | "comment" | "moment";

const CUSTOM_EMOJI_FIELDS = `
  id
  key
  name
  url
  enabled
`;

const SUMMARY_FIELDS = `
  objectId
  total
  reactions { key count reacted customEmoji { ${CUSTOM_EMOJI_FIELDS} } }
  reacted
`;

const SUMMARIES_QUERY = `
  query ReactionSummaries($objectType: String!, $ids: [Int]) {
    reactionSummaries(objectType: $objectType, ids: $ids) {
      ${SUMMARY_FIELDS}
    }
  }
`;

const TOGGLE_MUTATION = `
  mutation ToggleReaction($objectType: String!, $objectId: Int!, $reactionKey: String!) {
    toggleReaction(
      input: { objectType: $objectType, objectId: $objectId, reactionKey: $reactionKey }
    ) {
      summary { ${SUMMARY_FIELDS} }
      postId
      error
    }
  }
`;

async function requestGraphQL<T>(
  query: string,
  variables: Record<string, unknown>,
): Promise<T> {
  const res = await fetch("/api/graphql-proxy", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.errors?.length) {
    throw new Error(
      json?.errors?.[0]?.message || json?.error || `请求失败 (${res.status})`,
    );
  }
  return json?.data as T;
}

const SUMMARY_CHUNK_SIZE = 100;

export async function fetchReactionSummaries(
  objectType: ReactionObjectType,
  ids: number[],
): Promise<ReactionSummary[]> {
  if (ids.length === 0) return [];
  const summaries: ReactionSummary[] = [];
  // The server caps one request at 100 ids (MAX_SUMMARY_IDS); chunk here so
  // long threads with many mounted reaction bars hydrate every visible object.
  for (let offset = 0; offset < ids.length; offset += SUMMARY_CHUNK_SIZE) {
    const chunk = ids.slice(offset, offset + SUMMARY_CHUNK_SIZE);
    const data = await requestGraphQL<{
      reactionSummaries: ReactionSummary[] | null;
    }>(SUMMARIES_QUERY, { objectType, ids: chunk });
    if (Array.isArray(data?.reactionSummaries)) {
      summaries.push(...data.reactionSummaries);
    }
  }
  return summaries;
}

export async function toggleReactionRequest(
  objectType: ReactionObjectType,
  objectId: number,
  reactionKey: string,
): Promise<{ summary: ReactionSummary; postId: number | null }> {
  const data = await requestGraphQL<{
    toggleReaction: {
      summary: ReactionSummary | null;
      postId: number | null;
      error: string | null;
    };
  }>(TOGGLE_MUTATION, { objectType, objectId, reactionKey });
  const result = data?.toggleReaction;
  if (!result?.summary || result.error) {
    throw new Error(result?.error || "表情操作失败");
  }
  return { summary: result.summary, postId: result.postId };
}

const EMOJI_PACKS_QUERY = `
  query ReactionEmojiPacks {
    reactionEmojiPacks {
      id
      name
      sortOrder
      emojis {
        id
        packId
        packName
        key
        emojiKey
        name
        keywords
        url
        enabled
        sortOrder
      }
    }
  }
`;

export async function fetchReactionEmojiPacks(): Promise<ReactionEmojiPack[]> {
  const data = await requestGraphQL<{
    reactionEmojiPacks: ReactionEmojiPack[] | null;
  }>(EMOJI_PACKS_QUERY, {});
  return Array.isArray(data?.reactionEmojiPacks)
    ? data.reactionEmojiPacks
    : [];
}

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
