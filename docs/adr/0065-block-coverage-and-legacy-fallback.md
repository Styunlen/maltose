# ADR-0065: Block coverage, style delivery, alignment, and legacy fallback

- Status: Accepted
- Date: 2026-12-09
- Related: ADR-0036 (block anchors), ADR-0060 (shared block model), ADR-0062 (mini-program block rendering)

## Context

An audit of all 172 posts (3,463 blocks, 27 types) showed three types without a
dedicated renderer: `CoreVerse` (11), `CoreAudio` (1), `CoreMediaText` (1). The
web renderer answered them with an "Unsupported components" placeholder — it did
not even render the saved HTML — while the mini-program already fell back to
`rich-text` + `renderedHtml`.

The theme is also distributed to other people, whose installed plugins are
unknown. WordPress itself already has the answer: `WP_Block::render()` uses the
registered `render_callback` when a block type is dynamic, and otherwise emits
the saved `innerHTML`. `wp-graphql-content-blocks` exposes exactly that output
as `renderedHtml` per block. Any front-end can therefore support a block it has
never heard of by keeping that HTML.

What such a fallback lacks is the block's stylesheet: plugins register `style`
handles in `block.json` (`wp_enqueue_block_style`), and a headless front-end
never runs WordPress' enqueue pipeline, so those files are simply absent.

## Decision

1. **Dedicated components for the current gaps.** `CoreVerse`, `CoreAudio` and
   `CoreMediaText` get real components in both apps (they are part of the
   published content set, not hypothetical).

2. **The default branch mirrors `WP_Block::render()`.** Unknown block types are
   rendered through `renderedHtml` (sanitized) inside a `.wp-block-legacy`
   wrapper; only an empty payload shows a notice. `resolveRenderMode()` in
   `packages/blocks/src/render.ts` encodes the three cases (renderer / html /
   empty) and is unit-tested.

3. **Asset bridge（区块资源桥接）, not plugin cooperation.** Two public REST routes expose the
   registry; plugins stay untouched:
   - `GET /wp-json/maltose/v1/block-types` — every registered block type
     (`name`, `title`, `category`, `dynamic`, style/script handles).
   - `GET /wp-json/maltose/v1/block-assets?names=core/verse,acme/card` — resolves
     the requested blocks' style/script handles (dependencies walked
     recursively) to real URLs. `includeGlobal=1` opts `wp-block-library` back
     in; otherwise the global handles (`wp-block-library`,
     `wp-block-library-theme`, `classic-theme-styles`, `global-styles`) are
     filtered, because they assume a classic/block theme wrapper.
   - With `should_load_separate_core_block_assets()` enabled (the live site),
     the `wp-block-library` handle resolves to `common.min.css` (~4 KB, shared
     utilities only), while each core block carries its own
     `wp-includes/blocks/<name>/style.min.css`. The fallback
     `/api/block-library` route maps `common.min.css` back to its sibling
     `style.min.css` because that fallback path assumes the full library.

4. **Block styles are inlined per post, like `wp_maybe_inline_styles()`.**
   The live WP page ships ~19 `<style id="wp-block-*-inline-css">` blocks and
   only two external stylesheets, because small per-block files are inlined
   instead of linked. We mirror that: the article page collects the block names
   it renders, asks `/maltose/v1/block-assets?includeGlobal=1&names=…` for their
   handles, fetches the CSS server-side, caches it by block-name set, and emits
   one inline `<style slot="head">`. The slot sits **before** our own CSS
   imports, so the scoped overrides in `wordpress.scss` still win. Payload for
   a typical article is ~22 KB raw / ~4 KB gzip, versus 140 KB raw / 19 KB gzip
   for the full library, and no per-post stylesheet request is made.
   `/api/block-library` remains as the fallback link when the bridge is
   unavailable (older theme deployment).

5. **Alignment is the theme's job.** WordPress core only emits the
   `alignwide` / `alignfull` classes:
   - **Block themes** declare `settings.layout.contentSize` / `wideSize` in
     `theme.json`; core turns them into `--wp--style--global--content-size` /
     `--wide-size` and layout rules such as
     `.is-layout-constrained > .alignwide { max-width: var(--wide-size) }`.
     `alignfull` is deliberately unconstrained; themes implement it with
     `width: 100vw; margin-inline: calc(50% - 50vw)` — `50%` is half the
     (centred) container, `50vw` is half the viewport, so the negative margins
     move both edges exactly onto the viewport edges regardless of container
     width.
   - **Classic themes** get none of that. The live Argon site has no
     `theme.json` (404), no `--wp--style--global--*` variables and no
     `is-layout-constrained` markup, so `alignwide` / `alignfull` render at the
     article column width.
   This build follows the classic behaviour: both classes are capped to
   `.post-content`'s 800px column (`width/max-width: 100%`, no negative
   margins), so nothing bleeds under the sidebars or introduces a horizontal
   scrollbar. `alignleft` / `alignright` keep the legacy float behaviour.
   Restoring full-bleed later is a deliberate change (wider measure plus
   `overflow-x: clip` on `html` to absorb the `100vw` scrollbar gap), not a
   per-block hack.

6. **Caches are keyed on the WordPress version.** `/maltose/v1/block-assets`
   returns `wpVersion` (`get_bloginfo('version')`); the inline-style cache key
   becomes `${wpVersion}|${sortedBlockNames}`, and `/api/block-library`
   re-validates the version at most once a minute before serving its cached
   bytes (`X-WP-Version` response header). A WP upgrade invalidates stale block
   CSS without a REST call per page view.

7. **Audit as the safety net.** `bun run audit:blocks` compares
   content ∩ registry ∩ both front-end coverage sets and reports four groups:
   supported, fallback-only, registered-but-unrendered, and
   `inContentNotRegistered` (theme/plugin removed — the case where dynamic
   blocks render empty). It exits non-zero on that last group or on any empty
   `renderedHtml`.

8. **Mini-program limitation is explicit.** It cannot inject external WXSS at
   runtime and cannot load remote components; plugin blocks use `rich-text` +
   built-in primitives only. Visual fidelity for third-party blocks is a web
   guarantee, not a mini-program one.

## Consequences

- Block styles are now part of the article HTML (inline `<style>`): the
  response grows by ~22 KB raw for a typical post but is gzip-friendly and
  removes a render-blocking stylesheet request. `alignwide` / `alignfull` are
  intentionally visually identical to normal blocks on this site.
- Changing the article measure later means touching `.post-content`'s width and
  the inline/CSS layering, not adding negative margins to every block.
- A newly installed plugin block shows up on the web without a deploy: HTML
  from WordPress + its own stylesheet from the asset bridge.
- Blocks that need interaction (players, maps, tabs) still require a local
  renderer; the audit's `fallbackOnly` group is the triage list.
- `packages/blocks/src/coverage.ts` is the single list of web-rendered types and
  must be updated when a component is added; an app-side test keeps it honest.
- The legacy stylesheet only carries generic typography/spacing
  (`figure/figcaption/pre/audio`), scoped under `.wp-block-legacy`, so it cannot
  reset the site's Tailwind design.
- If a site removes the theme's REST routes (older deployment), the bridge
  degrades silently: content still renders, plugin styles are skipped.
