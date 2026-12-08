import type { AstroCookies } from "astro";

/** Extract a Bearer token from an Authorization header (trimmed). */
export function extractBearerToken(header: string | null): string | null {
  if (!header) return null;
  const match = /^\s*Bearer\s+(.+?)\s*$/i.exec(header);
  return match?.[1] || null;
}

/**
 * WP token for API routes: prefer an explicit Bearer token (mini-program /
 * token-based clients), then fall back to the web HttpOnly cookie.
 */
export function getRequestWpToken(
  request: Request,
  cookies: AstroCookies,
): string | null {
  return (
    extractBearerToken(request.headers.get("authorization")) ||
    cookies.get("wp_token")?.value ||
    null
  );
}
