/**
 * WordPress plugin scripts in content / footer / head inline blocks.
 *
 * Astro's ClientRouter de-duplicates identical scripts across client-side
 * navigations, but WordPress plugin initializers must run again whenever the
 * new page DOM is swapped in (just like a full WordPress page load). Adding
 * `data-astro-rerun` makes Astro re-execute those scripts on every navigation.
 *
 * External libraries loaded once in <head> (jQuery, etc.) keep Astro's default
 * de-duplication; only inline head config scripts + body/footer/content
 * scripts are marked.
 */

const ANY_SCRIPT = /<script\b(?![^>]*\bdata-astro-rerun\b)/gi;
const INLINE_SCRIPT = /<script\b(?![^>]*\bsrc\s*=)(?![^>]*\bdata-astro-rerun\b)/gi;

/** Mark every `<script>` in WordPress-rendered HTML for per-navigation rerun. */
export function markScriptsForRerun(html: string): string {
  if (!html || !html.includes("<script")) return html;
  return html.replace(ANY_SCRIPT, "<script data-astro-rerun");
}

/** Mark only inline `<script>` (no src) for per-navigation rerun. */
export function markInlineScriptsForRerun(html: string): string {
  if (!html || !html.includes("<script")) return html;
  return html.replace(INLINE_SCRIPT, "<script data-astro-rerun");
}
