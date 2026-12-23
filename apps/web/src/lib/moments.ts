import { gql } from "@apollo/client/core";
import { getQuery } from "@/api/ssr";

export const MOMENT_AUTO_TITLE_PREFIX = "说说 · ";

export interface MomentTagNode {
  databaseId: number;
  name: string;
  slug: string;
  uri: string;
}

export interface MomentListItem {
  databaseId: number;
  title: string;
  date: string;
  modified?: string;
  uri: string;
  commentCount?: number;
  commentStatus?: string;
  content?: string;
  tags: MomentTagNode[];
}

export interface MomentsPageResult {
  items: MomentListItem[];
  hasNextPage: boolean;
  endCursor: string | null;
}

export interface MomentTagSummary extends MomentTagNode {
  count: number;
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

const MOMENT_TAG_FIELDS = `
  momentTags {
    nodes {
      databaseId
      name
      slug
      uri
    }
  }
`;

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
        ${MOMENT_TAG_FIELDS}
      }
    }
  }
`;

// WPGraphQL exposes custom taxonomy filtering through the term's
// `contentNodes` connection (not a generic taxQuery where arg).
const MOMENTS_BY_TAG_QUERY = gql`
  query MomentTagArchive($slug: ID!, $first: Int!, $after: String) {
    momentTag(id: $slug, idType: SLUG) {
      databaseId
      name
      slug
      count
      contentNodes(
        first: $first
        after: $after
        where: { orderby: { field: DATE, order: DESC } }
      ) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          __typename
          ... on Moment {
            databaseId
            title
            date
            modified
            uri
            commentCount
            commentStatus
            content
            ${MOMENT_TAG_FIELDS}
          }
        }
      }
    }
  }
`;

const MOMENT_TAGS_QUERY = gql`
  query MomentTagsIndex($first: Int!) {
    momentTags(first: $first) {
      nodes {
        databaseId
        name
        slug
        count
        uri
      }
    }
  }
`;

function normalizeMomentTagNode(node: any): MomentTagNode | null {
  if (!node || typeof node !== "object") return null;
  const name = String(node.name ?? "").trim();
  const slug = String(node.slug ?? "").trim();
  if (!name || !slug) return null;
  return {
    databaseId: Number(node.databaseId) || 0,
    name,
    slug,
    uri: String(node.uri ?? ""),
  };
}

function momentTagsFromNode(node: any): MomentTagNode[] {
  const nodes = node?.momentTags?.nodes;
  if (!Array.isArray(nodes)) return [];
  return nodes
    .map(normalizeMomentTagNode)
    .filter((tag: MomentTagNode | null): tag is MomentTagNode => tag !== null);
}

function normalizeMomentNode(node: any): MomentListItem | null {
  if (!node || typeof node !== "object") return null;
  const databaseId = Number(node.databaseId) || 0;
  const uri = String(node.uri ?? "");
  if (databaseId <= 0 || !uri) return null;
  return {
    databaseId,
    title: String(node.title ?? ""),
    date: String(node.date ?? ""),
    modified: node.modified ? String(node.modified) : undefined,
    uri,
    commentCount: Number(node.commentCount ?? 0),
    commentStatus: String(node.commentStatus ?? "open"),
    content: String(node.content ?? ""),
    tags: momentTagsFromNode(node),
  };
}

function normalizeMomentsConnection(connection: any): MomentsPageResult {
  const items = Array.isArray(connection?.nodes)
    ? connection.nodes
        .map(normalizeMomentNode)
        .filter((item: MomentListItem | null): item is MomentListItem => item !== null)
    : [];
  return {
    items,
    hasNextPage: Boolean(connection?.pageInfo?.hasNextPage),
    endCursor: connection?.pageInfo?.endCursor
      ? String(connection.pageInfo.endCursor)
      : null,
  };
}

export async function getMomentsPage(
  after?: string | null,
  first = 20,
): Promise<MomentsPageResult> {
  const data = (await getQuery(MOMENTS_QUERY, {
    first,
    after: after || null,
  })) as any;
  return normalizeMomentsConnection(data?.moments);
}

export async function getMomentsByTag(
  slug: string,
  after?: string | null,
  first = 20,
): Promise<MomentsPageResult> {
  const normalizedSlug = String(slug ?? "").trim();
  if (!normalizedSlug) {
    return { items: [], hasNextPage: false, endCursor: null };
  }
  const data = (await getQuery(MOMENTS_BY_TAG_QUERY, {
    first,
    after: after || null,
    slug: normalizedSlug,
  })) as any;
  return normalizeMomentsConnection(data?.momentTag?.contentNodes);
}

export async function getMomentTags(first = 100): Promise<MomentTagSummary[]> {
  const data = (await getQuery(MOMENT_TAGS_QUERY, { first })) as any;
  const nodes = data?.momentTags?.nodes;
  if (!Array.isArray(nodes)) return [];
  return nodes
    .map((node: any): MomentTagSummary | null => {
      const tag = normalizeMomentTagNode(node);
      if (!tag) return null;
      return { ...tag, count: Number(node.count ?? 0) || 0 };
    })
    .filter((tag: MomentTagSummary | null): tag is MomentTagSummary => tag !== null)
    .sort((left: MomentTagSummary, right: MomentTagSummary) =>
      right.count - left.count || left.name.localeCompare(right.name, "zh-CN"),
    );
}

export async function getMomentTag(slug: string): Promise<MomentTagSummary | null> {
  const normalized = String(slug ?? "").trim();
  if (!normalized) return null;
  const decodeSafe = (value: string) => {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  };
  const wanted = decodeSafe(normalized).toLocaleLowerCase();
  const tags = await getMomentTags(100);
  return (
    tags.find((tag) => tag.slug === normalized) ||
    tags.find((tag) => tag.slug.toLowerCase() === normalized.toLowerCase()) ||
    tags.find((tag) => decodeSafe(tag.slug).toLocaleLowerCase() === wanted) ||
    null
  );
}
