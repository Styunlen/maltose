import type { DecorationEnvironment } from "@maltose/core/decorations";

/**
 * Trusted server-side environment identity for decorations. Never derived
 * from a visitor-supplied query/header: dev previews/config stay isolated
 * from production. SITE_ENV/DECORATION_ENV are explicit deployment flags;
 * the hostname fallback keeps local and dev domains safe by default.
 */
export function getDecorationEnvironment(hostname?: string | null): DecorationEnvironment {
  const explicit = (
    process.env.DECORATION_ENV ||
    process.env.PUBLIC_DECORATION_ENV ||
    process.env.SITE_ENV ||
    ""
  )
    .trim()
    .toLowerCase();
  if (["dev", "development", "staging", "stage"].includes(explicit)) return "dev";
  if (["production", "prod"].includes(explicit)) return "production";
  return (hostname || "").trim().toLowerCase() === "dev.styunlen.cn"
    ? "dev"
    : "production";
}
