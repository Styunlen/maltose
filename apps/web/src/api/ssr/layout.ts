import { gql } from "@apollo/client";
import { client } from "./client";
import { logger } from "@/lib/logger";
import { SITE_NAME } from "@/lib/site-meta";
import { announcementsQuery, siteConfigQuery } from "./site";

// Combined query for all site-wide shared data (nav + sidebar + popular).
// Merging into one HTTP request avoids per-query connection overhead
// (~300ms each); measured 3 parallel sidebar queries at 1099ms vs 446ms
// merged (see ADR-0013). Cached in-process via LruLink (SWR, ADR-0024)
// since this data is low-volatility; real-time data (articles/comments)
// is handled by STRONG_CONSISTENCY in the same link.
// Layout-level query: only the site-wide chrome (menu + site identity) that
// every page needs. Kept separate from megaQuery (page data) so that article
// / timeline / utility pages never fetch homepage-only sidebar content (see
// ADR-0013 layered caching).
export async function layoutQuery() {
  const query = gql`
    query LayoutQuery {
      generalSettings {
        title
        url
        description
      }
    }
  `;
  const { data } = await client.query({ query, variables: {} });
  return data;
}

/** One request for the site chrome (menu + identity + social + announcements). */
export async function layoutBundleQuery() {
  const query = gql`
    query LayoutBundle {
      generalSettings {
        title
        url
        description
      }
      siteConfig {
        navMenu {
          id
          name
          menuItems {
            nodes {
              uri
              url
              order
              label
            }
          }
        }
        socialLinks {
          label
          url
          iconType
          icon
        }
        owner {
          name
          description
          avatar {
            url
          }
          url
        }
        customHeadHtml
        footerCopyright
        footerHtml
        leftSidebarModules {
          id
          type
          enabled
          title
          html
        }
      }
      announcements(limit: 30) {
        id
        date
        modified
        content
        sticky
      }
    }
  `;
  const { data } = (await client.query({ query, variables: {} })) as {
    data: any;
  };
  return data;
}

export interface LayoutData {
  primaryMenu: any;
  generalSettings: { title: string; url: string; description: string };
  siteConfig: any;
  announcements: any;
}

function layoutDataFrom(value: any): LayoutData {
  return {
    primaryMenu: value?.siteConfig?.navMenu ?? null,
    generalSettings:
      value?.generalSettings ?? {
        title: SITE_NAME,
        url: "",
        description: "",
      },
    siteConfig: value?.siteConfig ?? null,
    announcements: value?.announcements ?? null,
  };
}

/**
 * Site chrome bundle used by MainLayout and warmCache. Started by middleware so
 * the page's own data queries run in parallel with it. If the merged query
 * fails (older theme / partial schema), fall back to the three fail-soft
 * queries so the chrome still renders.
 */
export async function getLayoutData(): Promise<LayoutData> {
  try {
    return layoutDataFrom(await layoutBundleQuery());
  } catch (err) {
    logger.debug({ err, module: "LayoutData" }, "LayoutBundle failed; fallback");
  }

  const [layout, siteCfg, anns] = await Promise.allSettled([
    layoutQuery(),
    siteConfigQuery(),
    announcementsQuery(),
  ]);

  if (layout.status === "rejected") {
    logger.warn({ err: layout.reason, module: "LayoutData" }, "LayoutQuery failed");
  }
  if (siteCfg.status === "rejected") {
    logger.debug({ err: siteCfg.reason, module: "LayoutData" }, "SiteConfig failed");
  }
  if (anns.status === "rejected") {
    logger.debug({ err: anns.reason, module: "LayoutData" }, "Announcements failed");
  }

  const layoutValue: any =
    layout.status === "fulfilled" ? layout.value : null;
  const siteValue: any =
    siteCfg.status === "fulfilled" ? siteCfg.value : null;
  const annValue: any =
    anns.status === "fulfilled" ? anns.value : null;
  return {
    primaryMenu: siteValue?.siteConfig?.navMenu ?? null,
    generalSettings:
      layoutValue?.generalSettings ?? {
        title: SITE_NAME,
        url: "",
        description: "",
      },
    siteConfig: siteValue?.siteConfig ?? null,
    announcements: annValue?.announcements ?? null,
  };
}

// Homepage data query: sidebar widgets (recent posts / comments / tags /
// categories / archive) plus sticky + most-viewed pools. Only index.astro
// consumes this — MainLayout uses layoutQuery() for the shared chrome.
export async function megaQuery(
  opts: {
    sidebarPosts?: number;
    recentComments?: number;
    randomFirst?: number;
    includeSticky?: boolean;
  } = {},
) {
  const {
    sidebarPosts = 5,
    recentComments = 5,
    randomFirst = 0,
    includeSticky = false,
  } = opts;
  const query = gql`
    query MegaQuery(
      $sidebarPosts: Int!
      $recentComments: Int!
      $randomFirst: Int!
      $includeSticky: Boolean!
    ) {
      recentPosts: posts(
        first: $sidebarPosts
        where: { orderby: { field: DATE, order: DESC } }
      ) {
        nodes {
          id
          date
          uri
          title
          viewCount
        }
      }
      allTags: tags(first: 100) {
        nodes {
          id
          name
          uri
          count
        }
      }
      allCategories: categories(first: 100) {
        nodes {
          id
          name
          uri
          count
          parent {
            node {
              name
            }
          }
          children {
            nodes {
              name
            }
          }
        }
      }
      recentComments: comments(first: $recentComments, where: { order: DESC }) {
        nodes {
          id
          databaseId
          content
          date
          dateGmt
          author {
            node {
              name
            }
          }
          commentedOn {
            node {
              ... on Post {
                title
                uri
              }
              ... on Page {
                title
                uri
              }
              ... on Moment {
                title
                uri
              }
            }
          }
        }
      }
      mostViewedPosts(first: $randomFirst) {
        id
        databaseId
        title
        uri
        commentCount
        viewCount
        categories {
          nodes {
            name
            uri
          }
        }
      }
      stickyPosts @include(if: $includeSticky) {
        id
        databaseId
        date
        uri
        title
        commentCount
        viewCount
        excerpt
        content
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
        featuredImage {
          node {
            srcSet
            sourceUrl
            altText
            mediaDetails {
              height
              width
            }
          }
        }
      }
    }
  `;
  const variables = {
    sidebarPosts,
    recentComments,
    randomFirst,
    includeSticky,
  };
  const { data } = await client.query({ query, variables });
  return data;
}
