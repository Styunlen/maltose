import type { APIContext } from "astro";

/**
 * Read Astro.clientAddress without letting the Node adapter's
 * ClientAddressNotAvailable error escape. Returns an empty string when the
 * adapter cannot provide a trusted address (for example, internal loopback
 * SSR -> API calls).
 */
export function getSafeClientAddress(context: APIContext): string {
  try {
    const value = context.clientAddress;
    return typeof value === "string" ? value : "";
  } catch {
    return "";
  }
}

/**
 * Resolve the client IP for rate limits and WordPress forwarding.
 *
 * Astro's adapter value is preferred because it is resolved from trusted
 * proxy headers (`security.allowedDomains`). The raw headers are only a
 * fallback for internal loopback calls and local development; never treat
 * them as trusted on their own.
 */
export function resolveClientIp(context: APIContext): string {
  const address = getSafeClientAddress(context);
  if (address && address !== "::1" && address !== "127.0.0.1") {
    return address;
  }

  const forwarded = context.request.headers
    .get("x-forwarded-for")
    ?.split(",")[0]
    ?.trim();
  const realIp = context.request.headers.get("x-real-ip")?.trim();

  return forwarded || realIp || "";
}
