/**
 * Deterministic category -> accent hue mapping shared by the web and the
 * mini-program renderers (the archive reads colorful without random noise:
 * the same category name always picks the same hue).
 *
 * Hue names map to the brand ramps in the web theme
 * (`apps/web/src/styles/tailwind.css`); the mini-program keeps a hex
 * equivalent in its own theme file.
 */

export const CATEGORY_HUES = [
  "mint",
  "magenta",
  "violet",
  "coral",
  "amber",
] as const;

export type CategoryHue = (typeof CATEGORY_HUES)[number];

export function categoryHue(name?: string | null): CategoryHue {
  if (!name) return "mint";
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return CATEGORY_HUES[hash % CATEGORY_HUES.length];
}
