# ADR-0064: Cross-platform design tokens (web ↔ mini-program)

- Status: Accepted
- Date: 2026-12-09
- Related: ADR-0058 (uni-app), ADR-0060 (shared block model), ADR-0062 (block rendering)

## Context

The web app and the mini-program had drifted into two visual languages:

| | web | mini-program (before) |
|---|---|---|
| text | `#000` + 60% muted derivation | three slate greys |
| border | `rgba(0,0,0,.1)` | `#e2e8f0` |
| radius | one `--radius: 12px` | five ad-hoc `rpx` values |
| category chips | five brand ramps picked by name hash | single mint chip |
| home card | cover + category + tags + relative date + views + comments | cover + title + excerpt + absolute date + comments |
| article | hero, terms, word count/reading time, tags, author card, copyright, related, adjacent nav | cover, title, meta, body, comments |

The web side already had a semantic token layer (`--foreground`, `--muted`,
`--border`, `--radius`, five oklch ramps) and two pure helpers that the
mini-program needed: the category-name → hue hash (`PostCard.astro`) and
`countContentWords` (`api.ts`). Duplicating either one guarantees divergence.

Constraints that bound how far the alignment can go:

1. **No dark mode this round.** WeChat needs `darkmode` in `app.json` plus a
   `theme.json` variable mapping; that is an independent project, not a style
   tweak.
2. **System fonts only.** Space Grotesk would need `wx.loadFontFace` with an
   HTTPS font file, adding a first-paint flash and a failure path for a purely
   decorative gain.
3. **Component style isolation.** WXSS inside a component does not cross into
   another component; only `app.wxss` reaches component internals (uni-app sets
   `addGlobalClass`). Design tokens therefore live on `page { … }` in a global
   stylesheet, not per component.
4. **rpx, not px.** The mini-program is laid out on a 750-wide design grid, so
   the web's 12px radius becomes 24rpx.

## Decision

- `apps/mini-program/src/styles/theme.scss` defines semantic tokens that mirror
  the web names (`--c-fg`, `--c-fg-muted`, `--c-surface`, `--c-border`,
  `--c-primary`, `--r-card`, `--r-sm`, `--r-pill`) plus a six-step type scale.
  It is imported from `App.vue` before the block stylesheet so every component
  sees the variables through `addGlobalClass`.
- Five-hue chips use **hex equivalents** of the web oklch ramps. `oklch()` and
  `color-mix()` support in WXSS is not guaranteed across DevTools/base-library
  versions, so the mini-program keeps a fixed light-background/dark-text pair
  per hue instead of deriving it at runtime.
- `categoryHue()` moves to `packages/core/src/design` and is imported by both
  `apps/web/src/components/PostCard.astro` and the mini-program; the mini-program
  no longer re-implements the `hash * 31` walk.
- `countContentWords()` moves to `packages/core/src/text`; `apps/web/src/api/api.ts`
  re-exports it so existing callers are untouched. The mini-program uses the same
  function for its 字数/阅读时长 meta row.
- Home card and article page structure follow the web information hierarchy
  (主分类 → 标题 → 摘要 → 元信息 → 标签; hero → terms → meta → body → tags →
  author → copyright → related → adjacent nav).
- Web-only interactions that have no mini-program equivalent degrade explicitly:
  the author card's 订阅 becomes 分享 (`open-type="share"`) plus 复制链接, and
  the copyright link copies to the clipboard instead of opening a browser.

## Consequences

- `theme.scss` and `tailwind.css` are now two expressions of one palette and
  must be updated together; the ADR is the pointer that keeps them honest.
- The shared `categoryHue`/`countContentWords` live in `packages/core`, so a
  change there is covered by core vitest and picked up by both apps through the
  workspace exports.
- Block styles (`styles/wp-blocks.scss`) consume the same tokens, so a future
  dark-mode round only needs to redefine the variables rather than rewrite
  component styles.
- Deliberately not aligned: Hero banner carousel, sticky/popular rails,
  category tabs (desktop-first surfaces), article summary card (needs generated
  summary text), and custom typography.
