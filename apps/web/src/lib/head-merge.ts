export type HeadOwner = "plugin" | "astro";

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

/**
 * Keys Astro renders itself. WordPress may still emit them; when the policy
 * hands the key to `astro` the WP copy is dropped so the tag is not doubled.
 */
const ASTRO_OWNED = new Set([
  "title",
  "meta:description",
  "meta:robots",
  "canonical",
]);

/** Never injectable: WordPress boilerplate that would break/duplicate the Astro shell. */
const ALWAYS_DROP = new Set(["meta:generator", "meta:charset", "meta:viewport"]);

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
 * Which WordPress head tags make it into the Astro head.
 *
 * WordPress owns the head now: theme/plugin styles, stylesheets and scripts all
 * pass through, in the order WordPress printed them. Only tags that would
 * collide with the Astro shell are dropped — the keys Astro itself renders and
 * the fixed meta boilerplate (charset/viewport/generator).
 */
export function injectableHeadTags(tags: HeadTag[], policy: HeadPolicy): HeadTag[] {
  return tags.filter((tag) => {
    if (ALWAYS_DROP.has(tag.key)) return false;
    if (ASTRO_OWNED.has(tag.key) && headWinner(policy, tag.key) === "astro") {
      return false;
    }
    return true;
  });
}
