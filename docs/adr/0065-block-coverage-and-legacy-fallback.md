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

6. **Plugin view scripts are injected for fallback blocks.** The asset
   resolver also returns classic `viewScript` handles with their registered
   `type`; `/maltose/v1/block-assets` resolves dependencies depth-first so a
   dependency always precedes its dependent, and the article page emits
   `<script defer>` (or `type="module"` when WP reports a module) for blocks
   that have no local renderer. `viewScriptModule` registered through the
   Script Modules API lives in a separate registry and is **not** resolved
   yet — it needs `wp_script_modules()` wiring on the PHP side. Nothing is inlined, nothing is `eval`ed, and only absolute
   http(s) URLs are accepted. Current registry: 0 blocks declare scripts, so
   this ships dark until a plugin starts using it. `audit:blocks` reports
   `blocksWithScripts` so that moment is visible. Known limit: Astro
   view-transition navigations do not re-run scripts from a previous page.

7. **Post-level enqueue capture for plugins that bypass block.json.**
   Kadence Blocks (and similar) declare no `style` / `viewScript` handles; they
   enqueue conditionally while rendering, so the block registry cannot see
   them. `GET /maltose/v1/post-assets?postId=…` runs WordPress' own pipeline
   (`do_blocks()`, `do_shortcode()`, then `wp_enqueue_scripts`) inside a
   singular main query for a published post, reads
   `wp_styles()->queue` / `wp_scripts()->queue` and drops anything served by the
   active theme (the classic theme bundle must not leak into the headless app).
   Plugins that gate on `REST_REQUEST` are captured by the front-end
   `?maltose_post_assets=<id>` endpoint instead (ADR-0067). The payload contains
   styles, scripts and `wp_add_inline_style()` payloads
   (5-minute transient). ADR-0066 specifies splitting the queue into a global
   baseline and a post delta: the baseline is captured without post context and
   the post payload is the difference. The web app merges these with the
   block-handle styles, inlines the CSS and routes scripts through the same
   `<script|module>` injection (classic scripts stay synchronous, like
   WordPress prints them). Inline scripts are captured too: per queued handle
   the service returns `wp_localize_script` data and `wp_add_inline_script`
   before/after, and the web emits them in WordPress print order
   (data → before → external → after). Kadence's video popup needs both its
   `data-popup-*` attributes and the localized `kadence_pro_video_pop` config.
   The HTML sanitizer therefore keeps `data-*`, `role` and ARIA (and allows
   `button`): plugin CSS matches `[data-kb-block]` and plugin JS reads
   `data-popup-*`; stripping them silently disables otherwise valid markup.
   The GraphQL `renderedHtml` is already the interactive front-end markup:
   Kadence 3.9.3 emits the accordion's
   `<button class="kt-blocks-accordion-header">` there, and only the JS-added
   ids/ARIA are absent (expected pre-init). The element that disappeared was
   removed by our side: the HTML sanitizer's tag whitelist dropped `<button>`
   while keeping its children, so plugin JS found no headers and threw. The
   whitelist now includes `button`; no front-end-context re-render is needed
   (an `includeHtml` variant was implemented, verified redundant, and removed).

   A second structural gap surfaced there: WPGraphQL filters out block types
   not registered server-side (`kadence/pane` is JS-only), so the pane's
   children arrive with a `parentClientId` that has no matching block.
   `buildBlockTree()` drops such orphans instead of promoting them to roots:
   the nearest rendered ancestor's HTML already contains that subtree, and
   promotion duplicated it (4 pane headings rendered twice).
8. **Caches are keyed on an opaque version token.** `/maltose/v1/block-assets`
   returns `cacheVersion` (ADR-0067), an HMAC/salted token folding WordPress,
   theme and plugin versions; raw versions stay in the protected admin manifest.
   The inline-style cache key becomes `${cacheVersion}|${sortedBlockNames}`, and
   `/api/block-library` re-validates the token at most once a minute before
   serving its cached bytes (`X-Maltose-Cache-Version` response header).
   `/maltose/v1/post-assets` keys its transient by
   `cacheVersion + post_modified_gmt`, and the web cache is keyed by
   `node.modified` + `cacheVersion`, so a content edit invalidates per-instance
   CSS and inline config immediately instead of waiting out the 5/10-minute
   TTLs. ADR-0067 supersedes the old public `wpVersion` field. The cutover is
   atomic: the Astro web is stopped for the theme deploy; no dual-field
   compatibility window is kept.

9. **The asset pipeline lives in a service, not the REST controller.**
   `MaltoseBlockAssets` (`includes/class-block-assets.php`) is the single
   implementation of registry reads, enqueue resolution, `do_blocks()` side
   effects and caching. The REST callbacks only parse parameters, map `null` to
   404 and return the payload, so a GraphQL field or `wp eval` command can reuse
   the same path. GraphQL was evaluated as the transport and rejected for now:
   the payload is transport metadata (handle/URL lists), not content graph; the
   pipeline runs the render pipeline and mutates the enqueue queue mid-request
   (acceptable in an isolated REST request, hazardous between resolver fields);
   and asset caches expire on plugin/theme upgrades while content caches expire
   per post. ADR-0066 later reproduced that leakage: a second capture in the
   same PHP request inherited the first post's handles and roughly doubled its
   inline CSS/config. If another GraphQL client ever needs it, the field must
   read precomputed data (or run in an isolated request), not execute the
   pipeline inside a shared query.

10. **Audit as the safety net.** `bun run audit:blocks` compares
   content ∩ registry ∩ both front-end coverage sets and reports four groups:
   supported, fallback-only, registered-but-unrendered, and
   `inContentNotRegistered` (theme/plugin removed — the case where dynamic
   blocks render empty). It exits non-zero on that last group or on any empty
   `renderedHtml`.

11. **Mini-program limitation is explicit.** It cannot inject external WXSS at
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
