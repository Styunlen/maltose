import { gql } from "@apollo/client";
import { client } from "./client";

// Theme "阅读增强" settings bridged from WP options via RootQuery.maltoseSettings.
export async function maltoseSettingsQuery() {
  const query = gql`
    query MaltoseSettings {
      maltoseSettings {
        previewEnabled
        previewDelay
        previewExcerptLen
        previewWpm
        previewCacheTtl
        previewRecent
      }
    }
  `;
  const { data } = await client.query({ query, variables: {} });
  return data;
}

// Site-level config bridged from WP options (social links + blog owner) and
// announcement posts (CPT maltose_announcement, ADR-0043). Both are kept OUT
// of layoutQuery on purpose: their GraphQL fields only exist after the WP
// theme ships the matching registrations, and a missing field would fail the
// whole layout query (menu + site identity). These fail soft instead.
export async function siteConfigQuery() {
  const query = gql`
    query SiteConfig {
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
    }
  `;
  const { data } = await client.query({ query, variables: {} });
  return data;
}

/**
 * Admin-configurable page entries for the mobile "我的" surface (ADR-0045).
 * Queried separately from `siteConfigQuery` so the rest of the chrome keeps
 * working on a WordPress theme that predates these fields (fail-soft).
 */
export async function sitePageLinksQuery() {
  const query = gql`
    query SitePageLinks {
      siteConfig {
        friendsPageUrl
        aboutPageUrl
      }
    }
  `;
  const { data } = await client.query({ query, variables: {} });
  return data;
}

export async function announcementsQuery() {
  const query = gql`
    query Announcements {
      announcements(limit: 30) {
        id
        date
        modified
        content
        sticky
      }
    }
  `;
  const { data } = await client.query({ query, variables: {} });
  return data;
}
