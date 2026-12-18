import { getNodeByURI } from "@/api/ssr";
import { getArticleBundle, layoutDataFromBundle } from "@/lib/article-bundle";
import { logger } from "@/lib/logger";
import { getDocumentSlots } from "@/lib/document-slots";
import { applyHtmlCacheHeaders, getHtmlCachePolicy } from "@/lib/html-cache";

export interface PostDetailPageData {
  node: any;
  articleBundle: any;
  fetchError: boolean;
  fetchErrorMessage: string;
  documentSlots: any;
  logContext: Record<string, unknown>;
}

/**
 * Shared SSR loader for `/archives/post-[id].html` and
 * `/moments/post-[id].html`: ArticleBundle (Post/Page/Moment) + fallback
 * query, document slots, and layout data promise.
 */
export async function loadPostDetailPage(
  Astro: any,
  uri: string,
  moduleName = "post-id",
): Promise<PostDetailPageData> {
  const parsedPostId = Number(Astro.params?.id);
  const logContext: Record<string, unknown> = {
    module: moduleName,
    uri,
    ...(Number.isFinite(parsedPostId) ? { postId: parsedPostId } : {}),
  };
  let node: any = null;
  let articleBundle: any = null;
  let fetchError = false;
  let fetchErrorMessage = "";

  try {
    // One SSR request for content + editorBlocks + first 20 comments + comment
    // shell + layout + adjacent links. Falls back to the legacy node query when
    // the bundle fails.
    try {
      articleBundle = await getArticleBundle(uri);
      node = articleBundle?.nodeByUri ?? null;
      if (node) {
        Astro.locals.layoutDataPromise = Promise.resolve(
          layoutDataFromBundle(articleBundle),
        );
      }
    } catch (bundleErr) {
      logger.debug(
        { ...logContext, event: "article.bundle.fallback", err: bundleErr },
        "ArticleBundle unavailable; using legacy node query",
      );
      articleBundle = null;
      const data: any = await getNodeByURI(uri, Astro.locals.wpToken);
      node = data.nodeByUri;
    }
    if (!node) {
      const data: any = await getNodeByURI(uri, Astro.locals.wpToken);
      node = data.nodeByUri;
    }
  } catch (err) {
    logger.warn(
      { ...logContext, event: "post.fetch.failed", err },
      "Failed to fetch node",
    );
    fetchError = true;
    fetchErrorMessage = err instanceof Error ? err.message : String(err);
  }
  logger.debug(
    { ...logContext, event: "post.render" },
    `render ${moduleName}`,
  );

  const documentSlots = await getDocumentSlots({
    postId: Number(node?.databaseId) || 0,
    modified: node?.modified,
  });

  return {
    node,
    articleBundle,
    fetchError,
    fetchErrorMessage,
    documentSlots,
    logContext,
  };
}

/** Public detail pages follow the admin cache policy; errors stay fresh. */
export async function applyPostDetailCacheHeaders(
  Astro: any,
  node: any,
  fetchError: boolean,
): Promise<void> {
  const cacheable =
    node?.__typename === "Post" ||
    node?.__typename === "Page" ||
    node?.__typename === "Moment";
  if (!fetchError && cacheable) {
    applyHtmlCacheHeaders(Astro, await getHtmlCachePolicy());
  } else {
    Astro.response.headers.set("Cache-Control", "no-cache, must-revalidate");
  }
}
