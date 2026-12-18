import { gql } from "@apollo/client/core";
import { getQuery } from "@/api/ssr";

export const MOMENT_AUTO_TITLE_PREFIX = "说说 · ";

export interface MomentListItem {
  databaseId: number;
  title: string;
  date: string;
  modified?: string;
  uri: string;
  commentCount?: number;
  commentStatus?: string;
  content?: string;
}

export interface MomentsPageResult {
  items: MomentListItem[];
  hasNextPage: boolean;
  endCursor: string | null;
}

export function isAutoMomentTitle(title?: string | null): boolean {
  return Boolean(title && title.trim().startsWith(MOMENT_AUTO_TITLE_PREFIX));
}

/** Custom title for display; auto-generated/empty title returns "". */
export function momentDisplayTitle(title?: string | null): string {
  const trimmed = (title ?? "").trim();
  if (!trimmed || isAutoMomentTitle(trimmed)) return "";
  return trimmed;
}

/** Notification-like fallback title for a moment row. */
export function momentFallbackTitle(title?: string | null): string {
  const custom = momentDisplayTitle(title);
  if (custom) return custom;
  const trimmed = (title ?? "").trim();
  if (trimmed) return trimmed;
  return "说说";
}

const MOMENTS_QUERY = gql`
  query MomentsList($first: Int!, $after: String) {
    moments(
      first: $first
      after: $after
      where: { orderby: { field: DATE, order: DESC } }
    ) {
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        databaseId
        title
        date
        modified
        uri
        commentCount
        commentStatus
        content
      }
    }
  }
`;

export async function getMomentsPage(
  after?: string | null,
  first = 20,
): Promise<MomentsPageResult> {
  const data = (await getQuery(MOMENTS_QUERY, {
    first,
    after: after || null,
  })) as any;
  const connection = data?.moments;
  const items: MomentListItem[] = Array.isArray(connection?.nodes)
    ? connection.nodes
        .filter(Boolean)
        .map((node: any) => ({
          databaseId: Number(node.databaseId) || 0,
          title: String(node.title ?? ""),
          date: String(node.date ?? ""),
          modified: node.modified ? String(node.modified) : undefined,
          uri: String(node.uri ?? ""),
          commentCount: Number(node.commentCount ?? 0),
          commentStatus: String(node.commentStatus ?? "open"),
          content: String(node.content ?? ""),
        }))
        .filter((item: MomentListItem) => item.databaseId > 0 && item.uri)
    : [];
  return {
    items,
    hasNextPage: Boolean(connection?.pageInfo?.hasNextPage),
    endCursor: connection?.pageInfo?.endCursor
      ? String(connection.pageInfo.endCursor)
      : null,
  };
}
