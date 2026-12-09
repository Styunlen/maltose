import {
  blockFragments,
  buildBlockTree,
  normalizeEditorBlocks,
  splitBlockPages,
  type SupportedBlock,
} from "@maltose/blocks";
import { graphqlRequest } from "@/lib/graphql";

export interface ArticlePost {
  databaseId: number;
  title: string;
  date: string;
  uri: string;
  excerpt?: string | null;
  commentCount?: number | null;
  featuredImage?: { node?: { sourceUrl?: string | null } | null } | null;
  categories?: { nodes: { name: string; uri: string }[] } | null;
  tags?: { nodes: { name: string; uri: string }[] } | null;
  viewCount?: number | null;
  editorBlocks?: any[] | null;
}

export interface AdjacentPost {
  databaseId: number;
  title: string;
  uri: string;
  date: string;
}

export interface AdjacentPosts {
  prev: AdjacentPost | null;
  next: AdjacentPost | null;
}

export interface RelatedPost {
  databaseId: number;
  title: string;
  date: string;
  image?: string;
}

export interface ArticleExtra {
  adjacent: AdjacentPosts;
  related: RelatedPost[];
}

export interface ArticleResult {
  post: ArticlePost;
  pages: SupportedBlock[][];
}

const { entries, keys } = blockFragments();

const ARTICLE_QUERY = `
  ${entries}
  query MiniArticle($id: ID!) {
    post(id: $id, idType: DATABASE_ID) {
      databaseId
      title
      date
      uri
      excerpt
      commentCount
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
      editorBlocks {
        name
        clientId
        parentClientId
        renderedHtml
        type
        cssClassNames
        ${keys}
      }
    }
  }
`;

export async function fetchArticle(id: number): Promise<ArticleResult> {
  const data = await graphqlRequest<{ post: ArticlePost | null }>(ARTICLE_QUERY, {
    id,
  });
  if (!data.post) throw new Error("文章不存在");

  const roots = buildBlockTree(normalizeEditorBlocks(data.post.editorBlocks || []));
  return {
    post: data.post,
    pages: splitBlockPages(roots),
  };
}

const ADJACENT_QUERY = `
  query MiniAdjacentPosts($y: Int!, $m: Int!, $day: Int!) {
    prevPost: posts(
      first: 1
      where: {
        dateQuery: { before: { year: $y, month: $m, day: $day } }
        orderby: { field: DATE, order: DESC }
      }
    ) {
      nodes {
        databaseId
        title
        uri
        date
      }
    }
    nextPost: posts(
      first: 1
      where: {
        dateQuery: { after: { year: $y, month: $m, day: $day } }
        orderby: { field: DATE, order: ASC }
      }
    ) {
      nodes {
        databaseId
        title
        uri
        date
      }
    }
  }
`;

const RELATED_QUERY = `
  query MiniRelatedPosts($first: Int!) {
    mostViewedPosts(first: $first) {
      databaseId
      title
      date
      featuredImage {
        node {
          sourceUrl
        }
      }
    }
  }
`;

/** Same dateQuery approach the web article page uses for 上一篇/下一篇. */
export async function fetchAdjacentPosts(date: string): Promise<AdjacentPosts> {
  const parsed = new Date(date);
  const data = await graphqlRequest<{
    prevPost?: { nodes?: AdjacentPost[] } | null;
    nextPost?: { nodes?: AdjacentPost[] } | null;
  }>(ADJACENT_QUERY, {
    y: parsed.getFullYear(),
    m: parsed.getMonth() + 1,
    day: parsed.getDate(),
  });
  return {
    prev: data.prevPost?.nodes?.[0] ?? null,
    next: data.nextPost?.nodes?.[0] ?? null,
  };
}

/**
 * 相关推荐：`mostViewedPosts` 返回的是 Post 列表本身（不是 connection），
 * 与 web 的 getRandomPosts 同一数据源；调用方负责剔除当前篇并截断到 3 条。
 */
export async function fetchRelatedPosts(
  currentId: number,
  count = 4,
): Promise<RelatedPost[]> {
  const data = await graphqlRequest<{
    mostViewedPosts?: Array<{
      databaseId: number;
      title: string;
      date: string;
      featuredImage?: { node?: { sourceUrl?: string | null } | null } | null;
    }> | null;
  }>(RELATED_QUERY, { first: count + 1 });
  return (data.mostViewedPosts || [])
    .filter((post) => post.databaseId !== currentId)
    .slice(0, count)
    .map((post) => ({
      databaseId: post.databaseId,
      title: post.title,
      date: post.date,
      image: post.featuredImage?.node?.sourceUrl || undefined,
    }));
}
