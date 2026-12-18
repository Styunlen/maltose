import { browserClient } from "@/api/web/client";

/**
 * Browser-safe post view recording (ADR-0002). Runs through the browser
 * client's GraphQL proxy transport so it never drags the server API graph into
 * a client chunk. Rate-limited responses return `viewCount: null` — mapped to
 * `undefined` so callers keep their optimistic value.
 */
export async function recordPostView(
  postId: number | string,
): Promise<number | undefined> {
  const data = await browserClient.graphql<{
    recordPostView?: { viewCount?: number | null };
  }>(
    `
      mutation RecordPostView($postId: ID!) {
        recordPostView(input: { postId: $postId }) {
          viewCount
        }
      }
    `,
    { postId: String(postId) },
    { toastOnError: false },
  );
  const viewCount = data?.recordPostView?.viewCount;
  return typeof viewCount === "number" ? viewCount : undefined;
}
