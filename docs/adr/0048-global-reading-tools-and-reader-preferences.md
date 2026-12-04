# ADR-0048: Global Reading Tools and Reader Preferences

- Status: Accepted
- Date: 2026-11-25

## Context

The desktop back-to-top button was a lone floating circle at `lg:bottom-52`,
placed high enough to clear the 3D avatar. It was the only reading affordance on
desktop, while the mobile shell (ADR-0045) already had a right-edge column with
目录 / 评论 / 回到顶部. The TOC only existed in the persistent right rail at
≥1536px, and the reader had no typography, filter or theme controls.

The reference site (styunlen.cn) exposes a settings card from its floating
actions (night mode, font, shadows, filters, radius, theme colour) and a compact
reading-progress chip (`percent + fill bar`). The goal was to unify the scattered
back-to-top/TOC/comment entries into one global toolbar and bring the reader
preferences over, using this project's own design language.

## Decision

### One global toolbar

- `ReadingTools` is mounted once in `LayoutShell` and replaces `BackToTop`
  (deleted) and the article-only `MobileReadingTools` (merged). `pathname` is the
  change trigger; presence of `article.post-content, article.page-content` is
  the truth for "article page" (client-side DOM probe, re-run after every
  ClientRouter swap).
- Article pages: 目录 / 评论 / 设置 / 回到顶部 + reading progress.
  Non-article pages: 设置 / 回到顶部 only. The settings button is global so
  font/filter/theme can be changed anywhere.
- Desktop: glass capsule (48px collapsed → 156px on hover/focus-within), icons
  plus labels, progress footer. Mobile: the original 40px primary circles plus a
  40×30 progress block; settings open a bottom sheet.
- Position: bottom-right, `right: 20px`. When the 3D avatar is visible at
  1024–1535px, `bottom: 220px` (avatar top + 28px); otherwise `bottom: 20px`.
  At ≥1536px the capsule moves to the right-rail's left edge
  (`right: calc(--sidebar-width + 20px)`). The avatar is not tracked while it
  swims or is dragged; the toolbar keeps `z-70` (above the avatar's `z-60`) so
  it stays clickable. TOC at ≥1536 is hidden (the persistent rail owns it).
  The 1280–1535 overlay rail hides the toolbar while open.
- Desktop TOC/settings use anchored panels to the left of the capsule; mobile
  uses a body-portal bottom sheet. The TOC reuses `useArticleToc` and the same
  list component as mobile. Desktop comment jump lands with the last bubble 24px
  above the viewport bottom; the old mobile dock arithmetic is unchanged.
- 评论 removes itself once `#comments-section` enters the viewport
  (`IntersectionObserver`, `threshold: 0`, 25% bottom root margin, re-observed
  on every `pathname` change), and 回到顶部 is forced on while the comments are
  visible — short articles and pages still get a way back from the thread.
- The return-to-reading capsule sits above the desktop capsule and reuses the
  window-level `comment-return` store. Mobile keeps the composer chip (comments)
  and AppBar pill (TOC).

### Reader preferences

- A single nanostores atom (`reading-settings-store`) owns
  `font | shadow | filter | radius | primary`. It is mirrored onto `<html>` as
  `data-reading-font/shadow/filter`, `--radius`, `--primary-color` and
  `--primary-foreground`. A pre-paint inline script in `MainLayout.astro`
  applies the stored value; both the script and the store re-apply on
  `astro:after-swap` / `astro:page-load` (ClientRouter replaces `<html>`
  attributes, the same trap the theme already handles).
- Settings are rendered by one shared `ReadingSettingsPanel` in three containers:
  the desktop popover, the mobile bottom sheet, and the existing
  `SettingsDrawer` "阅读" section. Night mode reuses `themeStore`.
- Font: `html[data-reading-font="serif"] body` switches to a serif stack;
  display headings and code keep their own fonts. `Noto Serif SC` is injected
  only after serif is selected (system `Songti SC` / `SimSun` render first).
- Filters: 日落 is a fixed `soft-light` gradient overlay above the content but
  below the header/toolbars; 暗化 is a 40% black overlay at `z-9998`
  (pointer-events none, below lightbox/reply popup); 灰度 applies
  `filter: grayscale(1)` to `<html>` for main-site parity. 日落/暗化 are
  generated as `html::before` from the `data-reading-filter` attribute, so the
  pre-paint inline script applies them without waiting for React hydration.
  When a root filter is active, `backdrop-filter` on the fixed chrome falls
  back to solid backgrounds. Safari's handling of root filters with
  `position: fixed` remains a QA item.
- Radius writes `--radius`; negative `calc()` results in code/focus rings are
  clamped with `max(0px, …)`.
- Shadows only affect card surfaces (`bg-card`, article image figures,
  related cards); comment bubbles are deliberately excluded.
- Theme colour is a curated preset palette, not an arbitrary picker.
  `--primary-color` is overridden and `--primary-foreground` is derived from WCAG
  relative luminance (black or white). The `--primary-color-*` tints are derived
  with `color-mix` instead of hard-coded mint hex, and the dark-mode rules that
  assumed "primary is always bright mint" (`#000` text, `#008458` borders) now
  use `--primary-foreground` / a darker primary mix.
- Reading progress is article-scoped: from the article top to `.post-end`
  (fallback `#comments-section`), clamped 0–1, single-rAF throttled,
  `ResizeObserver` + `article-page-changed` re-measure. It is not rendered on
  non-article pages. The existing 2px top `ScrollProgress` stays as the page
  scroll indicator.

## Consequences

- Every page now owns a reading toolbar; the left-rail "返回顶部" entry is
  removed because it duplicated the toolbar.
- The toolbar is part of the global shell island, so it survives (and re-detects
  article context on) ClientRouter navigation without a second island.
- Reader preferences are site-wide by request. The serif font is fetched lazily;
  grayscale can affect the whole UI, including the lightbox, matching the
  reference site.
- Theme colour presets are audited for contrast; arbitrary colours are out of
  scope. The dark-mode own-comment treatment now follows the derived foreground
  instead of assuming mint. The parent-quote / block-reference chips keep dark
  text because their 55%-white surface stays light for every primary colour.
- The progress target intentionally stops at the end of the prose, not the
  comments/related section.
