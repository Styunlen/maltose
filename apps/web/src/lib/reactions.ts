export interface ReactionCount {
  key: string;
  count: number;
  reacted?: boolean;
}

export interface ReactionSummary {
  objectId: number;
  total: number;
  reactions: ReactionCount[];
  reacted: string[];
}

export type ReactionObjectType = "post" | "comment" | "moment";

const SUMMARY_FIELDS = `
  objectId
  total
  reactions { key count reacted }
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

export function reactionKeyToEmoji(key: string): string {
  if (key.startsWith("unicode:")) return key.slice("unicode:".length);
  return "🙂";
}

export function emojiToReactionKey(emoji: string): string {
  return `unicode:${emoji}`;
}
