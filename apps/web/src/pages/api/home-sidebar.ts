import type { APIRoute } from "astro";
import { megaQuery, getTimelineStats, getTotalComments } from "@/api/ssr";
import { logger } from "@/lib/logger";

/**
 * Full homepage sidebar data, loaded once after hydration. The SSR HomeBundle
 * ships only link-level data; this route upgrades the rail without making each
 * widget fetch separately.
 */
export const GET: APIRoute = async () => {
  try {
    const timelinePromise = getTimelineStats();
    const [mega, archivePosts, totalComments] = (await Promise.all([
      megaQuery({
        sidebarPosts: 5,
        recentComments: 5,
        randomFirst: 30,
        includeSticky: true,
      }),
      timelinePromise,
      getTotalComments(timelinePromise),
    ])) as any;
    return new Response(
      JSON.stringify({
        posts: mega.recentPosts?.nodes ?? [],
        tags: mega.allTags?.nodes ?? [],
        categories: mega.allCategories?.nodes ?? [],
        comments: mega.recentComments?.nodes ?? [],
        archivePosts,
        totalPosts: archivePosts.length,
        totalComments,
        partial: false,
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (err) {
    logger.warn({ err, module: "home-sidebar" }, "sidebar fetch failed");
    return new Response(JSON.stringify({ error: "sidebar unavailable" }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }
};
