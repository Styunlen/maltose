import { formatPostRelative } from "@maltose/core/time";
import { stripHtml } from "@maltose/core/site-config";
import { graphqlRequest } from "@/lib/graphql";

export interface HomePostNode {
  databaseId: number;
  date: string;
  uri: string;
  title: string;
  commentCount?: number | null;
  excerpt?: string | null;
  featuredImage?: { node?: { sourceUrl?: string | null } | null } | null;
  categories?: { nodes: { name: string; uri: string }[] } | null;
  tags?: { nodes: { name: string; uri: string }[] } | null;
  viewCount?: number | null;
}

export interface HomePostsData {
  posts: {
    pageInfo: { offsetPagination: { total: number } };
    nodes: HomePostNode[];
  };
}

export interface PostSummary {
  id: number;
  title: string;
  excerpt: string;
  dateLabel: string;
  commentCount: number;
  viewCount: number;
  image?: string;
  categories: string[];
  tags: string[];
}

const HOME_POSTS_QUERY = `
  query HomePosts($first: Int!, $offset: Int!) {
    posts(
      first: $first
      where: {
        offsetPagination: { size: $first, offset: $offset }
        orderby: { field: DATE, order: DESC }
      }
    ) {
      pageInfo {
        offsetPagination {
          total
        }
      }
      nodes {
        databaseId
        date
        uri
        title
        commentCount
        excerpt
        featuredImage {
          node {
            sourceUrl
          }
        }
        categories {
          nodes {
            name
            uri
          }
        }
        tags {
          nodes {
            name
            uri
          }
        }
        viewCount
      }
    }
  }
`;

export function mapPostSummary(node: HomePostNode): PostSummary {
  return {
    id: node.databaseId,
    title: node.title,
    excerpt: stripHtml(node.excerpt || "", 110),
    dateLabel: formatPostRelative(node.date),
    commentCount: node.commentCount || 0,
    viewCount: node.viewCount || 0,
    image: node.featuredImage?.node?.sourceUrl || undefined,
    categories: (node.categories?.nodes || []).map((category) => category.name),
    tags: (node.tags?.nodes || []).map((tag) => tag.name),
  };
}

export async function fetchHomePosts(
  first = 10,
  offset = 0,
): Promise<{ items: PostSummary[]; total: number }> {
  const data = await graphqlRequest<HomePostsData>(HOME_POSTS_QUERY, {
    first,
    offset,
  });
  return {
    items: (data.posts.nodes || []).map(mapPostSummary),
    total: data.posts.pageInfo.offsetPagination.total,
  };
}
