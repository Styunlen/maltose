import { graphqlRequest } from "@/lib/graphql";

export interface SiteInfo {
  title: string;
  description: string;
}

const SITE_INFO_QUERY = `
  query MiniSiteInfo {
    generalSettings {
      title
      description
    }
  }
`;

/** Site title/description for the article author card. */
export async function fetchSiteInfo(): Promise<SiteInfo> {
  const data = await graphqlRequest<{
    generalSettings?: { title?: string | null; description?: string | null } | null;
  }>(SITE_INFO_QUERY);
  return {
    title: data.generalSettings?.title || "",
    description: data.generalSettings?.description || "",
  };
}
