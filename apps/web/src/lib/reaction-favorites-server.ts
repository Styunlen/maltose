import { getProxyUrl } from "@lib/graphql-proxy";

async function viewerGraphQL<T>(
  token: string,
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  const res = await fetch(getProxyUrl(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ query, variables }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.errors?.length) {
    throw new Error(data?.errors?.[0]?.message || `GraphQL ${res.status}`);
  }
  return data?.data as T;
}

export async function getReactionFavorites(token: string): Promise<string[]> {
  const data = await viewerGraphQL<{
    viewer?: { maltoseReactionFavorites?: string[] | null };
  }>(
    token,
    `query ViewerReactionFavorites {
      viewer { maltoseReactionFavorites }
    }`,
  );
  return Array.isArray(data?.viewer?.maltoseReactionFavorites)
    ? data.viewer.maltoseReactionFavorites.filter(
        (key): key is string => typeof key === "string",
      )
    : [];
}

export async function toggleReactionFavoriteServer(
  token: string,
  key: string,
  favorite: boolean,
): Promise<string[]> {
  const data = await viewerGraphQL<{
    toggleMaltoseReactionFavorite?: {
      favorites?: string[] | null;
      error?: string | null;
    };
  }>(
    token,
    `mutation ToggleReactionFavorite($key: String!, $favorite: Boolean!) {
      toggleMaltoseReactionFavorite(input: { key: $key, favorite: $favorite }) {
        favorites error
      }
    }`,
    { key, favorite },
  );
  const result = data?.toggleMaltoseReactionFavorite;
  if (result?.error) {
    throw new Error(result.error);
  }
  return Array.isArray(result?.favorites)
    ? result.favorites.filter((item): item is string => typeof item === "string")
    : [];
}
