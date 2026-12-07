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
  editorBlocks?: any[] | null;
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
