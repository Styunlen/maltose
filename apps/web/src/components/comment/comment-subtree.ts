import { COMMENT_NODE_FIELDS } from "./comment-fetch";
import { requestCommentGraphQL } from "@/api/web/comments";
import type { FlatComment } from "@maltose/core/comment";

/**
 * Whole-thread loader (explicit "展开全部讨论").
 *
 * The normal popup loader fetches exactly one level for one parent. This BFS
 * walks a root's descendants level by level, batching parents into
 * `parentIn: [...]` queries. It is only called from the expand action, never
 * on popup open, so normal navigation stays a single request.
 */
const SUBTREE_CHILDREN_QUERY = `
  query SubtreeChildren($uri: String!, $parents: [ID], $after: String) {
    nodeByUri(uri: $uri) {
      ... on Post {
        comments(first: 100, after: $after, where: { parentIn: $parents, order: ASC }) {
          pageInfo { hasNextPage endCursor }
          nodes { ${COMMENT_NODE_FIELDS} }
        }
      }
      ... on Page {
        comments(first: 100, after: $after, where: { parentIn: $parents, order: ASC }) {
          pageInfo { hasNextPage endCursor }
          nodes { ${COMMENT_NODE_FIELDS} }
        }
      }
      ... on Moment {
        comments(first: 100, after: $after, where: { parentIn: $parents, order: ASC }) {
          pageInfo { hasNextPage endCursor }
          nodes { ${COMMENT_NODE_FIELDS} }
        }
      }
    }
  }
`;

export interface SubtreeLoadResult {
  complete: boolean;
  /** Total descendants loaded for this root after the call. */
  loaded: number;
}

export async function loadCommentSubtree({
  postUri,
  rootId,
  cap,
  getMap,
  normalizeNodes,
  mergeNodes,
  parentBatchSize = 20,
}: {
  postUri: string;
  rootId: number;
  cap: number;
  getMap: () => Map<number, FlatComment>;
  normalizeNodes: (nodes: any[]) => any[];
  mergeNodes: (nodes: any[]) => void;
  parentBatchSize?: number;
}): Promise<SubtreeLoadResult> {
  const seen = new Set<number>();
  const queued = new Set<number>();
  const queue: number[] = [];

  // Seed with descendants already cached by single-level navigation, plus the
  // root itself (its direct children may be partially loaded).
  const seed = new Set<number>();
  const walkSeed = (id: number) => {
    for (const child of getMap().get(id)?.children ?? []) {
      if (seed.has(child.databaseId)) continue;
      seed.add(child.databaseId);
      walkSeed(child.databaseId);
    }
  };
  walkSeed(rootId);
  for (const id of seed) {
    seen.add(id);
    queued.add(id);
    queue.push(id);
  }
  queued.add(rootId);
  queue.push(rootId);

  while (queue.length) {
    const batch = queue.splice(0, parentBatchSize);
    const snapshot = getMap();
    const pending = batch.filter((id) => {
      const node = snapshot.get(id);
      const expected = node?.replyCount ?? 0;
      return expected > (node?.children?.length ?? 0);
    });
    if (!pending.length) continue;

    let after: string | null = null;
    do {
      const data = await requestCommentGraphQL(SUBTREE_CHILDREN_QUERY, {
        uri: postUri,
        parents: pending,
        after,
      });
      const page = data?.nodeByUri?.comments;
      if (!page) return { complete: false, loaded: seen.size };
      const nodes = normalizeNodes(page.nodes ?? []);
      if (nodes.length) {
        mergeNodes(nodes);
        for (const node of nodes) {
          if (seen.has(node.databaseId)) continue;
          seen.add(node.databaseId);
          if ((node.replyCount ?? 0) > 0) {
            queued.add(node.databaseId);
            queue.push(node.databaseId);
          }
        }
      }
      after = page.pageInfo?.hasNextPage
        ? (page.pageInfo.endCursor ?? null)
        : null;
      if (seen.size >= cap && (after || queue.length)) {
        return { complete: false, loaded: seen.size };
      }
    } while (after);
  }

  // Queue exhaustion means every discoverable child page was loaded. The
  // server subtreeCount is only used for the button label; trusting it here
  // would keep "继续展开" visible forever when the count includes comments
  // that are no longer visible.
  return { complete: true, loaded: seen.size };
}
