# ADR-0067: Document slots and content-filter compatibility

- Status: Accepted (direction)
- Date: 2026-12-10
- Implementation: Phase 1+2 live on 2026-12-11: signed document-slot capture,
  body classes/body-open consumption, shortcode-only block map, content-filter
  manifest/policy, admin Compatibility page, head merge (plugin-first default).
  **2026-12-13:** the separate head-only capture and the `assetBridge`
  (`post-assets` / `block-assets` / `/api/block-library`) were removed. A single
  front-end capture (`?maltose_document=<id>` / `?maltose_document_uri=1`)
  renders head → body_open → the_content → footer inside WordPress' template
  enhancement output buffer and returns the finalized head/footer; Astro injects
  them verbatim. This is what makes late/hoisted core block CSS (e.g.
  `core/gallery`) reach the Astro front end.
- Related: ADR-0065 (block coverage and asset delivery), ADR-0066 (asset baseline
  and transport isolation), ADR-0044 (React admin + theme REST controller)

## Context

ADR-0065/0066 moved block styles, scripts and inline config into a per-post asset
bridge, while the article body is rendered by Astro React components from
WPGraphQL `editorBlocks`. Two compatibility gaps remained:

1. **Document shell.** Plugins also modify `wp_head()`, `wp_footer()`,
   `body_class()`, `wp_body_open()` and enqueue assets from the full front-end
   lifecycle. The original `post-assets` pipeline ran only
   `do_blocks()` + `wp_enqueue_scripts`; footer-localized configs (Kadence
   progress bars, NextGEN configs) never appear.
2. **Content filters.** `the_content` filters (shortcodes, image CDN/lazy load,
   document-level effects such as third-party footnote/TOC plugins, related
   posts and ads) run on the whole article.
   The block pipeline never runs them.

A concrete failure set made this visible on page 1863:

- Kadence Progress Bar kept `kb-progress-bar-init`, had no SVG child and 0px
  height because `kadence_blocks_progress_bars` (a footer-localized config) was
  absent.
- `ImagelyMainBlock` exposed `renderedHtml = [imagely id="5"]`; the front end
  never ran `do_shortcode`, so the NextGEN gallery markup, styles, scripts and
  configs were all missing.

The site currently runs Argon as its active front end theme. That is treated as
transient: the Maltose theme is the intended long-term active theme and does not
add the same footer/analytics behaviour.

## Decision

1. **The article body stays on GraphQL blocks.**
   Astro keeps rendering `editorBlocks` with its own components and HTML
   fallbacks. WordPress is not asked to return the article body as a slot.

2. **WordPress produces document slots, not body HTML.**
   A render template/service runs in a real singular main-query context and
   returns:
   - `htmlAttributes`, `head` (tag list), `bodyClasses`, `bodyOpenHtml`,
     `footer` (tag list)
   - `shortcodesHtml` for standalone shortcode blocks only (e.g. NextGEN)
   - `contentFilters` manifest and status
   - `assets` (styles/scripts/inline) for de-duplication
   - `cacheVersion` (opaque HMAC token; see decision 12) and `modified`

3. **The render pipeline executes the content but discards it.**
   Order:
   1. resolve the main query (`is_singular()`, `get_queried_object()` valid)
   2. start the template enhancement output buffer
      (`wp_start_template_enhancement_output_buffer()`), which registers
      `wp_hoist_late_printed_styles()`
   3. capture `wp_head()`
   4. execute `the_content()` into a discarded buffer (triggers
      `do_blocks` + `do_shortcode` + content filters + enqueues)
   5. capture `wp_footer()`
   6. finalize the assembled document (`ob_get_clean()`), so block CSS enqueued
      in step 4 is hoisted back into the head
   The discarded content is never returned; step 4 is still mandatory because
   footer configs, shortcode assets and late block CSS depend on it.

4. **Content filters are classified into two execution modes.**
   - `per_block`: applied to each block's HTML (shortcodes, image CDN/lazy
     load, `wp_filter_content_tags`, safe string filters)
   - `document_level`: depends on the whole article (third-party footnote/TOC
     filters, related posts, ads); it must be either an **explicit Astro
     component** or **unsupported**. WordPress core has a `core/footnotes`
     block (dynamic, API v3), not a `the_content` filter, and no core TOC
     block/filter; TOC is plugin/theme-specific. The manifest, not an assumed
     list of features, decides what is document-level.
   There is no per-post `contentFallbackHtml`; the body never switches back to
   WordPress-rendered HTML.

5. **Unknown filters are unsupported by default.**
   They are surfaced in the admin compatibility report and are not applied.
   An unsupported filter still runs during step 3 (so its enqueues can be
   captured); only its document-level rewrite is not applied.

6. **Classification uses a manifest, not name guessing.**
   - Enumerate `$GLOBALS['wp_filter']['the_content']` in a front-end singular
     context.
   - Resolve each callback with Reflection: function/class/method, file, line
     range, core/theme/plugin/mu-plugin source, plugin slug and version.
   - Build a stable callback ID (`function:…`, `class:…`, closure file/line
     hash).
   - Classify from a built-in allowlist plus the site policy; unknown hooks
     default to `document_level`/unsupported.
   - Optional probes (single block vs two blocks, append/prepend detection,
     idempotence) only produce suggestions; they never auto-enable a callback.

7. **Head ownership is configurable, plugin-first by default.**
   `wp_head()` tags and Astro tags are merged at SSR time by tag key
   (`title`, `meta:description`, `canonical`, `og:*`, `robots`,
   `script:<src>`, `style:<href>`, inline hash).
   - Default: plugin output wins; Astro suppresses duplicate tags.
   - Per-key override: `astro` wins; WordPress duplicates are dropped.
   - Styles de-duplicate by `href`; inline scripts keep WordPress order.
     `bodyClasses` is a union. Footer tags are appended with `src`
     de-duplication.
   - CSS/JS has one delivery mode: the finalized front-end document. The
     capture returns the hoisted head and the raw footer; Astro injects both
     verbatim. `head-merge` only de-duplicates Astro-owned keys
     (`title`, `description`, `robots`, `canonical`, charset, viewport,
     generator) and keeps theme/plugin styles, stylesheet links and scripts.
     There is no `assetBridge` rollback: if the capture fails, the article still
     renders and Astro's own `wordpress.scss` remains, but WordPress CSS/JS is
     absent.

8. **Policy is editable in the Maltose admin app.**
   A Compatibility page (ADR-0044 admin) exposes:
   - Head ownership: default and per-key overrides, conflict preview.
   - Content filters: detected callbacks, source plugin/version, priority,
     classification (`per_block` / `document_level`), status
     (`supported` / `planned` / `unsupported` / `ignored` / `stale`), rescan.
   - Cache: TTL, current `cacheVersion`, purge.
   Only callbacks from the manifest can be classified; users cannot add
   arbitrary callables or PHP. `manage_options` only. Saving policy purges
   document-slot caches.

   **Admin manifest.** The Compatibility page is backed by a protected
   `GET /maltose/v1/admin/manifest` (or `document-policy/manifest`) available
   to `manage_options` only. It returns the raw diagnostic inventory that the
   public slots payload deliberately omits:
   - raw `wp`, theme and active-plugin versions;
   - `cacheVersion` and the salt source (not the salt itself);
   - detected `the_content` callbacks with source plugin, priority and
     classification;
   - head conflicts and current ownership policy;
   - cache TTL / last purge / rescan time.
   This is the "manifest" referenced by the admin UI: the inventory used to
   explain why a filter is unsupported, why a head tag won, or why the cache
   version changed. It is not exposed by the document-slots endpoint.

9. **Unsupported filters have a feedback loop.**
   The Compatibility page offers:
   - a prefilled GitHub issue link (`needs-triage`, `content-filter` labels)
     with callback ID, plugin/version, priority, Astro version and the opaque
     `cacheVersion`; raw WP/theme versions are included only if the admin opts
     in. No article content, site URL, nonce or user data is included by
     default;
   - a search link for existing issues with the same callback ID;
   - status transitions: `unsupported` → `planned` (tracking issue) →
     `supported` (component registered).
   No automatic issue creation.

10. **Maltose theme is the render context.**
    The render template lives in the Maltose theme; Argon-specific head/footer
    behaviour is out of scope. The active theme's head/footer output is included
    as-is (the capture is a real front-end request); the final contract is
    evaluated with Maltose as the active theme.

11. **Strong caching.**
    Key: `uri + modified + cacheVersion`.
    Purge on save, theme switch, plugin activation/deactivation/update. Render
    anonymously with `show_admin_bar(false)`. Nonces and other user-specific
    output must not be cached blindly.

12. **The capture is a real front-end request.**
    REST_REQUEST-gated plugins (NextGEN and others) skip `wp_enqueue_*` inside
    REST requests. The single document capture therefore runs from
    `template_redirect` (`?maltose_document=<id>` / `?maltose_document_uri=1`),
    never from a REST route; there is no separate `post-assets`/`block-assets`
    transport anymore.

13. **Version disclosure is opaque.**
    The public `document-slots` payload returns a `cacheVersion`, not raw
    WordPress/theme/plugin versions. It is an HMAC/salted token folding WP,
    theme, plugin and policy versions, truncated to a fixed length. A plain `md5` is not acceptable: the version space is
    small enough to enumerate. Raw versions live only in the admin manifest
    (`manage_options`).
    This is fingerprint reduction, not a security boundary: asset URLs and
    WordPress generator metadata may still expose versions. The public
    endpoints' previous `wpVersion` field is superseded by this decision.
    The cutover is atomic: the Astro web is stopped while the theme is
    deployed and restarted afterwards; no dual `wpVersion`/`cacheVersion`
    compatibility field is kept.

## Non-goals

- Returning the article body from WordPress (no full-content fallback).
- Automatically deciding that an unknown filter is per-block safe.
- Automatically creating GitHub issues.
- Supporting theme-template integrations (Argon header/footer/widgets) in the
  Astro front end; that would require proxying the WordPress page.

## Consequences

- The article body has one rendering path (GraphQL blocks), regardless of
  installed plugins; visual/interaction consistency is preserved.
- Plugins whose work is document-level and has no explicit component are
  visible as unsupported rather than silently breaking or forcing a second
  body renderer.
- The render request must execute `the_content()` even though its output is
  discarded; it is heavier than the old asset endpoint and must be cached
  aggressively.
- Head ownership becomes a deliberate product setting; SEO plugins can win by
  default without Astro emitting duplicate titles/canonical/JSON-LD.
- Content-filter classification is not fully automatic; the admin manifest and
  rescan workflow are required to keep it accurate across plugin updates.
- Shortcode-only blocks need `shortcodesHtml` (stable `clientId` keys) because
  the discarded `the_content` output cannot feed the block renderer.
- Uncached or mis-keyed nonces remain a functional/security risk; cache policy
  must be tested per plugin.
- Public asset/slot payloads no longer return `wpVersion`; clients key their
  caches on `cacheVersion`. Debugging raw versions requires the protected
  admin manifest.

## Addendum (2026-12-19): loop prevention and attachment pages

A production-only SSR feedback loop surfaced when external clients requested
WordPress attachment permalinks (`/archives/post-*.html/<attachment-slug>`):

- The MediaItem URI reached `[...uri].astro` without a template; the Astro
  `getNodeByURI` query did not select MediaItem fields, so the page rendered a
  200 shell with an `undefined` title, and document slots used the URI transport.
- Internal WordPress loopback requests (`http://127.0.0.1:8082/...`) carried a
  `127.0.0.1` Host header. For attachment URIs, WordPress' canonical redirect
  ran before `MaltoseDocumentSlots::maybeServeDocument` and answered 301 to the
  public domain.
- `fetch` followed that redirect; the public nginx query whitelist did not send
  `maltose_document` / `maltose_document_uri` to WordPress, so the request
  re-entered Astro and recursively called `getDocumentSlots()` until timeouts.

Rules established by the fix:

1. `MaltoseDocumentSlots::maybeServeDocument` runs on `template_redirect`
   priority 0, before `redirect_canonical`, so signed document-slot requests
   always return JSON regardless of Host.
2. The public nginx query whitelist routes `maltose_document` and
   `maltose_document_uri` to WordPress (same path split as `maltose_head`).
3. `getDocumentSlots()` uses `redirect: "manual"` and requires an
   `application/json` response; redirects and HTML responses fail closed instead
   of self-requesting. It keeps full error stacks for debugging.
4. `[...uri].astro` recognizes MediaItem and renders `MediaDetail` (image /
   video / audio / file). MediaItem document slots use the postId transport
   (`/?maltose_document=<id>`), so `forPost()` accepts `attachment` rows in
   `inherit` status as well as published posts/pages. Unknown or missing node
   types return HTTP 404 without a document-slots fetch.
5. Catch-all route kinds (`single` / `archive` / `media`) live in
   `apps/web/src/lib/catch-all-route.ts` and are unit-tested.
