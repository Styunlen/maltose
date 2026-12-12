/**
 * Minimal GraphQL transport for the mini-program.
 *
 * The web app talks through `/api/graphql-proxy`; the mini-program must use
 * uni.request and an HTTPS domain whitelisted in the WeChat console. Auth is
 * intentionally out of scope for the scaffold.
 */
export const API_BASE =
  (import.meta.env.VITE_API_BASE as string | undefined) || "https://styunlen.cn";

interface GraphQLBody<T> {
  data?: T;
  errors?: { message?: string }[];
}

export function graphqlRequest<T>(
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  return new Promise((resolve, reject) => {
    uni.request({
      url: `${API_BASE}/api/graphql-proxy`,
      method: "POST",
      header: { "Content-Type": "application/json" },
      data: { query, variables },
      success: (res) => {
        const body = res.data as GraphQLBody<T>;
        if (res.statusCode >= 400 || body?.errors?.length) {
          reject(
            new Error(
              body?.errors?.[0]?.message || `GraphQL request failed (${res.statusCode})`,
            ),
          );
          return;
        }
        resolve(body.data as T);
      },
      fail: (err) => reject(new Error(err.errMsg || "request failed")),
    });
  });
}
