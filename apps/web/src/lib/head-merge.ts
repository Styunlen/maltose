export type HeadOwner = "plugin" | "astro";
export type StyleMode = "assetBridge" | "wordpressHead";

export interface HeadTag {
  key: string;
  kind: string;
  source: "core" | "plugin" | "theme" | "external" | "inline";
  html: string;
}

export interface HeadPolicy {
  default: HeadOwner;
  overrides: Record<string, HeadOwner>;
}

const ASTRO_OWNED = new Set([
  "title",
  "meta:description",
  "meta:robots",
  "canonical",
  "meta:charset",
  "meta:viewport",
  "meta:generator",
]);

const INLINE_KEEP = /-(js-extra|js-before|js-after)$/;

export function headWinner(policy: HeadPolicy, key: string): HeadOwner {
  return policy.overrides[key] ?? policy.default;
}

export function hasWpKey(tags: HeadTag[], key: string): boolean {
  return tags.some((tag) => tag.key === key);
}

/** Whether Astro should render its own tag for this key. */
export function astroShouldRender(
  key: string,
  tags: HeadTag[],
  policy: HeadPolicy,
): boolean {
  if (!hasWpKey(tags, key)) return true;
  return headWinner(policy, key) === "astro";
}

/**
 * Which wp_head tags make it into the Astro head.
 *
 * Theme-owned assets are excluded because Astro owns the layout/theme layer.
 * In wordpressHead mode core/plugin styles and stylesheet links are kept; in
 * assetBridge mode they are dropped because the bridge inlines them. Inline
 * scripts survive only when they are WordPress configuration payloads
 * (`*-js-extra/before/after`), Speculation Rules or JSON-LD.
 */
export function injectableHeadTags(
  tags: HeadTag[],
  policy: HeadPolicy,
  options: { styleMode?: StyleMode; includeThemeStyles?: boolean } = {},
): HeadTag[] {
  const styleMode = options.styleMode ?? "wordpressHead";
  const includeThemeStyles = options.includeThemeStyles ?? false;
  return tags.filter((tag) => {
    if (styleMode === "assetBridge" && tag.kind === "style") return false;
    if (styleMode === "assetBridge" && tag.source === "theme") return false;
    if (styleMode === "wordpressHead" && tag.source === "theme" && !includeThemeStyles) {
      return false;
    }
    if (tag.key === "meta:generator") return false;
    if (tag.key === "meta:charset" || tag.key === "meta:viewport") return false;
    if (ASTRO_OWNED.has(tag.key) && headWinner(policy, tag.key) === "astro") {
      return false;
    }
    if (styleMode === "assetBridge" && tag.kind === "link" && tag.key.startsWith("link:stylesheet:")) {
      // Stylesheets are already inlined by the asset bridge; injecting them
      // again duplicates CSS and lets theme fonts override Astro.
      return false;
    }
    if (styleMode === "assetBridge" && tag.kind === "link" && tag.source === "core") {
      return false;
    }
    if (
      styleMode === "assetBridge" &&
      tag.kind === "link" &&
      /wp-includes\/css\/dist\/block-library/.test(tag.html)
    ) {
      return false;
    }
    if (tag.kind === "script") {
      const hasSrc = /<script[^>]+\bsrc=/.test(tag.html);
      if (!hasSrc) {
        const idMatch = tag.html.match(/\bid=["']([^"']+)["']/);
        const id = idMatch?.[1] ?? "";
        const isConfig = INLINE_KEEP.test(id) || id === "speculationrules";
        const isJsonLd = /application\/ld\+json/i.test(tag.html);
        if (!isConfig && !isJsonLd) return false;
      } else if (styleMode === "wordpressHead" && tag.source !== "external") {
        // JS still travels through the asset bridge (post-assets), which
        // re-emits jQuery/plugin scripts with their inline configs. Keeping
        // the wp_head copies would execute them twice.
        return false;
      }
    }
    return true;
  });
}
