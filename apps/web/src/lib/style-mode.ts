import type { StyleMode } from "@/lib/head-merge";

export interface StyleModeResolution {
  mode: StyleMode;
  includeThemeStyles: boolean;
}

/**
 * CSS delivery (ADR-0067). Default is wordpressHead (WordPress owns CSS);
 * assetBridge remains the emergency rollback and failure fallback.
 *
 * - Query opt-out is dev-only unless MALTOSE_STYLE_ALLOW_QUERY=1.
 * - MALTOSE_STYLE_MODE=assetBridge opts out in production.
 */
export function resolveStyleMode(url: URL): StyleModeResolution {
  const queryMode = url.searchParams.get("styleMode");
  const queryAllowed =
    import.meta.env.DEV || process.env.MALTOSE_STYLE_ALLOW_QUERY === "1";
  if (queryAllowed && queryMode === "assetBridge") {
    return { mode: "assetBridge", includeThemeStyles: false };
  }
  if (process.env.MALTOSE_STYLE_MODE === "assetBridge") {
    return { mode: "assetBridge", includeThemeStyles: false };
  }
  return {
    mode: "wordpressHead",
    includeThemeStyles:
      (queryAllowed && url.searchParams.get("includeThemeStyles") === "1") ||
      process.env.MALTOSE_STYLE_INCLUDE_THEME === "1",
  };
}
