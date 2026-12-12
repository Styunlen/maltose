/**
 * Block types the web renderer implements with a dedicated component.
 *
 * Kept here (not scraped from the components folder) so the audit script and
 * future CI checks can compare "what content uses" against "what we render"
 * without importing React/JSX. `apps/web/src/components/wp-blocks/index.ts`
 * must stay in sync; the unit test next to this file asserts it.
 *
 * Aliases are listed explicitly because `block.type` carries the alias name
 * (CorePullquote, CoreFreeform, CoreGallery) rather than the canonical one.
 */
export const WEB_RENDERED_TYPES: readonly string[] = [
  "CoreParagraph",
  "CoreHeading",
  "CoreImage",
  "CoreCode",
  "CorePreformatted",
  "CoreList",
  "CoreListItem",
  "CoreQuote",
  "CorePullquote",
  "CoreTable",
  "CoreColumns",
  "CoreColumn",
  "CoreGroup",
  "CoreEmbed",
  "CoreVideo",
  "CoreHtml",
  "CoreFreeform",
  "CoreGallery",
  "CoreSpacer",
  "CoreButtons",
  "CoreButton",
  "CoreFile",
  "CoreShortcode",
  "CoreSeparator",
  "CoreVerse",
  "CoreAudio",
  "CoreMediaText",
];
