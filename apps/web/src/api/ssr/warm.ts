import { logger } from "@/lib/logger";
import { getLayoutData, megaQuery } from "./layout";
import { homePagePostsQuery } from "./posts";
import { getTotalComments, getTimelineStats } from "./stats";

/**
 * Warm the in-process LruLink cache after server boot (ADR-0036 2026-09).
 *
 * The first real visitor after a cold start otherwise waits for every SSR
 * query to miss and hit WordPress. Filling the site-wide queries (layout,
 * homepage mega-query, timeline stats, comment totals) means the shared
 * chrome — which every page renders — serves from cache on the very first
 * visit. Async, fire-and-forget: called once from middleware on the first
 * request; failures are logged and ignored (the page still renders, just
 * cold).
 */
export async function warmCache(): Promise<void> {
  const timeline = getTimelineStats();
  const jobs: Promise<unknown>[] = [
    getLayoutData(),
    megaQuery({
      sidebarPosts: 5,
      recentComments: 5,
      randomFirst: 30,
      includeSticky: true,
    }),
    homePagePostsQuery(10, 0),
    timeline,
    getTotalComments(timeline),
  ];
  const results = await Promise.allSettled(jobs);
  results.forEach((r, i) => {
    if (r.status === "rejected") {
      logger.warn({ err: r.reason, jobIndex: i }, "warmCache job failed");
    }
  });
}
