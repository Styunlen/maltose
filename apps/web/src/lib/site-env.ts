/**
 * Site environment detection helpers (server-side).
 *
 * The public staging site (dev.styunlen.cn) shows the dev-site notice and
 * header version-log entry; production keeps those hidden. The env flag wins
 * over hostname so local builds can enable the dev chrome when needed.
 */
export function isDevSite(hostname?: string | null): boolean {
  const env = (
    process.env.SITE_ENV ||
    process.env.PUBLIC_SITE_ENV ||
    ""
  )
    .trim()
    .toLowerCase();
  if (env === "staging" || env === "stage" || env === "development" || env === "dev") {
    return true;
  }
  if (env === "production" || env === "prod") {
    return false;
  }
  return (hostname || "").trim().toLowerCase() === "dev.styunlen.cn";
}
