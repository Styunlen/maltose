import { browserClient } from "@/api/web/client";

/**
 * Browser-side original (full-size) media lookup for the article lightbox.
 *
 * The SSR route no longer blocks on `ArticleMediaOriginals`: the article
 * already knows every attachment id from its editor blocks / comments, so the
 * lightbox resolves full-size URLs after hydration. One request per id set,
 * shared by every lightbox mount on the page.
 */
export interface ClientMediaOriginal {
  url: string;
  width?: number;
  height?: number;
}

const QUERY = `query ArticleMediaOriginals($ids: [ID!]!) {
  mediaItems(where: { in: $ids }) {
    nodes {
      databaseId
      sourceUrl
      mediaDetails { width height }
    }
  }
}`;

const resolved = new Map<string, Record<string, ClientMediaOriginal>>();
const inflight = new Map<
  string,
  Promise<Record<string, ClientMediaOriginal>>
>();

function keyFor(ids: number[]): string {
  return [...new Set(ids)].sort((a, b) => a - b).join(",");
}

/** Resolve attachment ids → original URLs. Fails soft to `{}` at callers. */
export function fetchArticleMediaOriginals(
  ids: number[],
): Promise<Record<string, ClientMediaOriginal>> {
  if (!Array.isArray(ids) || ids.length === 0) {
    return Promise.resolve({});
  }
  const key = keyFor(ids);
  const cached = resolved.get(key);
  if (cached) return Promise.resolve(cached);
  const running = inflight.get(key);
  if (running) return running;

  const promise = (async () => {
    const data = await browserClient.graphql<{
      mediaItems?: {
        nodes?: Array<{
          databaseId?: number;
          sourceUrl?: string;
          mediaDetails?: { width?: number; height?: number };
        }>;
      } | null;
    }>(QUERY, { ids: ids.map(String) }, { toastOnError: false });
    const nodes = data?.mediaItems?.nodes ?? [];
    const map: Record<string, ClientMediaOriginal> = {};
    for (const node of nodes) {
      if (!node?.databaseId || !node?.sourceUrl) continue;
      map[String(node.databaseId)] = {
        url: node.sourceUrl,
        width: node.mediaDetails?.width,
        height: node.mediaDetails?.height,
      };
    }
    resolved.set(key, map);
    return map;
  })().finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, promise);
  return promise;
}
