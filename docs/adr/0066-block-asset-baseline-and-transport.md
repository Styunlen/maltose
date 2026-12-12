# ADR-0066: Block asset baseline, post delta, and transport isolation

- Status: Accepted (direction)
- Date: 2026-12-10
- Implementation: Diagnostics validated. `assetsBaseline()` / post-delta endpoints are not implemented yet.
- Related: ADR-0065 (block coverage and asset delivery), ADR-0060 (shared block model), ADR-0044 (theme REST controller), ADR-0067 (document slots + content-filter policy)

## Context

ADR-0065 added `GET /maltose/v1/post-assets?postId=…`, which runs WordPress'
render pipeline (`do_blocks()` + `wp_enqueue_scripts`) and returns the resulting
styles, scripts and inline payloads. That endpoint mixes two different kinds of
assets:

- **global assets** every front-end page loads (e.g. `global-styles`, plugin
  global variables, plugin CSS enqueued unconditionally);
- **post assets** that only exist because this post uses a block, shortcode or
  meta value.

Two questions followed:

1. Can a post without plugin blocks skip the asset query?
2. Should `siteAssets` / `postAssets` move from REST to GraphQL?

A core-only post proved (1) unsafe: post 1846 has 82 blocks, all `Core*`, yet
`post-assets` returns 41.9 KB (`ebg-repository`, `filebird`, `global-styles`
10,517 B, `kadence-blocks-global-variables` 30,720 B). Plugins may enqueue
globally, by shortcode, by meta or by template condition; block types are not a
reliable signal.

For (2), the concern was that GraphQL resolves multiple fields inside one PHP
request, while WordPress' script/style registries are global singletons.

## Diagnostic method

A temporary, allowlisted, read-only endpoint (`/maltose/v1/debug-assets`) was
deployed, run against posts **1846** (core-only) and **1863** (Kadence page), then
removed. It bypassed the transient cache so side effects were observable.

| mode | `$GLOBALS['post']` | `setup_postdata()` | `do_blocks()` | purpose |
|---|---|---|---|---|
| `single` | set | yes | yes | full capture (production path) |
| `baseline` | not set | no | no | global baseline |
| `baseline-post` | set | yes | no | post context without render |
| `pair` | set | yes | yes | two full captures in one PHP request |

`$wp_query` stays the REST query in all modes; `is_singular()` remains false.
"Post context" here means `$GLOBALS['post']` + `setup_postdata()`, enough for
`has_block()` / `get_post()` but not a full singular `WP_Query`.

## Findings

### 1. Core-only post: full capture equals baseline

Post 1846, `single` / `baseline` / `baseline-post` were identical:

| field | value |
|---|---|
| styles | `ebg-repository`, `filebird-block-filebird-gallery-style` |
| scripts | none |
| inlineStyles | `global-styles` 10,517 B, `kadence-blocks-global-variables` 30,720 B |
| inlineScripts | none |

So the global baseline is 41.9 KB and the post delta is **0**.

### 2. Post 1863: baseline must not carry post context

| capture | styles | scripts | inlineStyles | inlineScripts |
|---|---:|---:|---|---|
| `baseline` (no post context) | 2 global | 0 | global 10,517 + Kadence vars 30,720 | 0 |
| `baseline-post` (post context, no render) | 11 | 6 | + `kadence-blocks-advancedheading` 506 + `kadence_blocks_css` 47,323 | 455 B |
| `single` (full) | 11 | 6 | + advancedheading 506 + `kadence_blocks_css` 111,361 | 683 B |

Interpretation:

- The 9 Kadence styles and 6 scripts are already present in `baseline-post`
  (post context, no render). They are therefore enqueued by
  `wp_enqueue_scripts` callbacks that inspect the current post (Kadence uses
  `has_block()`), **not** by `do_blocks()`.
- `do_blocks()` adds the per-instance CSS: `kadence_blocks_css` grows from
  47,323 to 111,361 B (+64,038) and the localized config from 455 to 683 B.
- Therefore `baseline-post` is **not** a valid global baseline: it would treat
  9 styles and 6 scripts as global and undercount the post delta.
- Valid delta for 1863: 9 styles, 6 scripts, 111,867 B inline CSS,
  683 B inline JS (≈115.7 KB), i.e. `full − baseline(no post context)`.
  The full `post-assets` payload is 157,579 B; the baseline is 41,924 B.

### 3. Enqueue pollution is real

`pair` captured 1863 then 1846 in one PHP request.

- `firstPayload` matched a standalone `single 1863` exactly.
- `queueAfterFirst` still contained the Kadence handles.
- `secondPayload` (1846) gained, compared with standalone 1846:

| item | standalone 1846 | pair second |
|---|---|---|
| Kadence styles | 0 | **+9** |
| Kadence scripts | 0 | **+6** |
| `kadence-blocks-advancedheading` | 0 | **+506 B** |
| `kadence_blocks_css` | 0 | **222,723 B (≈2× 111,361)** |
| inline config | 0 | **+683 B** |
| `global-styles` | 10,517 B | **21,035 B** |
| Kadence global vars | 30,720 B | **61,441 B** |

The second capture is not merely "inheriting handles": inline CSS is appended
again, roughly doubling global payloads, and the first post's localized config
leaks into the second.

### 4. WordPress source confirmation (7.2)

- `WP_Styles::add_inline_style()` appends: `$after[] = $code`.
- `WP_Scripts::localize()` prepends existing `extra['data']` and stores the
  combined string (it does **not** overwrite).
- `WP_Scripts::do_item()` prints: localized `data` → translations → inline
  `before` → external tag → inline `after`.
- `/wp-json/batch/v1` accepts only write methods, so the pollution test needed a
  temporary endpoint rather than a batched GET.

## Decision

1. **Use the actual enqueue pipeline as the signal.** Do not infer assets from
   block types; plugins may enqueue globally, by shortcode, meta or template
   condition.

2. **Global baseline is captured without post context.**
   `assetsBaseline()` must not set `$GLOBALS['post']` or call
   `setup_postdata()`; it runs only `wp_enqueue_scripts`. It is cached by
   `cacheVersion` (ADR-0067) and exposed as `siteAssets`.

3. **Post assets are a delta.**
   `assetsForPost()` keeps post context + `do_blocks()` + `wp_enqueue_scripts`.
   The post payload is `full − baseline` (by handle, plus inline content not
   present in the baseline). It is cached by `cacheVersion + modified`.
   Core-only posts therefore return empty arrays, not 42 KB.

4. **REST stays the transport for both endpoints.**
   Do not add `siteAssets` / `postAssets` GraphQL fields now. The diagnostics
   above show that two captures in one PHP request contaminate each other; a
   GraphQL query can resolve several `postAssets` aliases (or `siteAssets` after
   `postAssets`) in one request. If GraphQL is ever added:
   - the resolver must read precomputed/cached data only (no `do_blocks`), or
     run the capture in an isolated request;
   - `siteAssets` must never be resolved after a post capture in the same query;
   - multiple `postAssets` aliases in one query must be rejected by design.

5. **Front-end merge order.**
   Emit `siteAssets` CSS/scripts first (cached once per `cacheVersion`), then the
   post delta (cached by `cacheVersion + modified`) so post styles can override
   global ones. Inline scripts keep WordPress order: data → before → external →
   after.

6. **The diagnostic endpoint is temporary.** It was removed from the repository
   after this round (the deployed copy is removed by the next theme deploy); its
   raw JSON outputs are not committed.

## Consequences

- A core-only article requests 41.9 KB of global assets once per version, and
  **0 B** of post delta; a Kadence page carries ≈115.7 KB of delta.
- Two cache layers are required: site by `cacheVersion`, post by
  `cacheVersion + modified`.
- `baseline-post` must never be used as the global baseline; it already contains
  `has_block()`-driven assets.
- Clearing only `wp_styles()->queue` / `wp_scripts()->queue` is insufficient:
  `extra['after']`, `before` and `data` are also mutated. Any in-request reuse
  needs a full registry snapshot/restore or precomputed data.
- Known limitation: the no-post-context baseline runs with the REST `$wp_query`,
  so globals gated by `is_singular()` may be missed. Those assets would appear
  in the post delta; a full singular `WP_Query` simulation can be evaluated
  later if a plugin is observed doing this.
- GraphQL's one-request advantage conflicts with cache granularity: a combined
  response mixes `cacheVersion`-keyed globals with `modified`-keyed post data, so
  a content edit would re-fetch the global payload too.
