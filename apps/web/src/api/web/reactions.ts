import { browserClient } from "@/api/web/client";
import { feedback } from "@/lib/i18n/feedback";
import type {
  ReactionEmojiPack,
  ReactionObjectType,
  ReactionSummary,
} from "@/api/shared/reactions";

const CUSTOM_EMOJI_FIELDS = `
  id
  key
  name
  url
  originalUrl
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

const EMOJI_PACKS_QUERY = `
  query ReactionEmojiPacks {
    reactionEmojiPacks {
      id
      name
      sortOrder
      pickerScale
      pickerSizePx
      emojis {
        id
        packId
        packName
        key
        emojiKey
        name
        keywords
        url
        originalUrl
        enabled
        sortOrder
      }
    }
  }
`;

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
    const data = await browserClient.graphql<{
      reactionSummaries: ReactionSummary[] | null;
    }>(SUMMARIES_QUERY, { objectType, ids: chunk }, { toastOnError: false });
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
  const data = await browserClient.graphql<{
    toggleReaction: {
      summary: ReactionSummary | null;
      postId: number | null;
      error: string | null;
    };
  }>(
    TOGGLE_MUTATION,
    { objectType, objectId, reactionKey },
    { toastOnError: false },
  );
  const result = data?.toggleReaction;
  if (!result?.summary || result.error) {
    throw new Error(result?.error || feedback("reaction"));
  }
  return { summary: result.summary, postId: result.postId };
}

export async function fetchReactionEmojiPacks(): Promise<ReactionEmojiPack[]> {
  const data = await browserClient.graphql<{
    reactionEmojiPacks: ReactionEmojiPack[] | null;
  }>(EMOJI_PACKS_QUERY, {}, { toastOnError: false });
  return Array.isArray(data?.reactionEmojiPacks)
    ? data.reactionEmojiPacks
    : [];
}
