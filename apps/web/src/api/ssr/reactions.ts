import { gql } from "@apollo/client";
import { client } from "./client";
import { logger } from "@/lib/logger";
import type {
  CustomEmojiMeta,
  ReactionCount,
  ReactionObjectType,
  ReactionSummary,
} from "@/api/shared/reactions";

const PUBLIC_SUMMARY_CHUNK_SIZE = 100;

const PUBLIC_SUMMARIES_QUERY = gql`
  query PublicReactionSummaries($objectType: String!, $ids: [Int]) {
    reactionSummaries(objectType: $objectType, ids: $ids) {
      objectId
      total
      reactions {
        key
        count
        customEmoji {
          id
          key
          name
          url
          originalUrl
          enabled
        }
      }
    }
  }
`;

/**
 * Fetch public reaction counts for SSR.
 *
 * This intentionally runs without viewer auth/cookies and strips `reacted`:
 * SSR detail/moment HTML is shared through the public HTML cache, so viewer
 * state must only be hydrated in the browser with the visitor's cookies.
 * Failures are soft (empty map) so pages fall back to the existing client
 * fetch instead of failing to render.
 */
export async function getPublicReactionSummaries(
  objectType: ReactionObjectType,
  ids: number[],
): Promise<Record<number, ReactionSummary>> {
  const uniqueIds = Array.from(
    new Set(
      ids
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  );
  if (uniqueIds.length === 0) return {};

  const out: Record<number, ReactionSummary> = {};
  for (
    let offset = 0;
    offset < uniqueIds.length;
    offset += PUBLIC_SUMMARY_CHUNK_SIZE
  ) {
    const chunk = uniqueIds.slice(offset, offset + PUBLIC_SUMMARY_CHUNK_SIZE);
    try {
      const result = await client.query({
        query: PUBLIC_SUMMARIES_QUERY,
        variables: { objectType, ids: chunk },
        fetchPolicy: "no-cache",
      });
      const data: any = result.data;
      const rows: any[] = Array.isArray(data?.reactionSummaries)
        ? data.reactionSummaries
        : [];
      for (const row of rows) {
        const objectId = Number(row?.objectId);
        if (!Number.isFinite(objectId) || objectId <= 0) continue;
        const reactions: ReactionCount[] = (
          Array.isArray(row?.reactions) ? row.reactions : []
        )
          .filter((item: any) => typeof item?.key === "string")
          .map((item: any) => ({
            key: item.key,
            count: Number(item.count) || 0,
            reacted: false,
            customEmoji:
              item.customEmoji && typeof item.customEmoji === "object"
                ? (item.customEmoji as CustomEmojiMeta)
                : null,
          }));
        out[objectId] = {
          objectId,
          total: Number(row?.total) || 0,
          reactions,
          // Never cherry-pick a viewer's reacted state into cacheable SSR HTML.
          reacted: [],
        };
      }
    } catch (err) {
      logger.warn(
        { err, module: "reactions", objectType },
        "public reaction summaries query failed",
      );
    }
  }
  return out;
}
