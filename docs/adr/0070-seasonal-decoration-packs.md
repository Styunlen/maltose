# ADR-0070: Seasonal Decoration Packs, Scheduling, and Display Segments

- Status: Accepted (implemented locally; dev/production rollout subject to separate approval)
- Date: 2026-12-22
- Related: ADR-0033 (CI/Git Flow), ADR-0036 (DataRegistry), ADR-0044
  (React admin), ADR-0048 (reader preferences), ADR-0056 (idle CPU budget),
  ADR-0067 (document slots/signed transport), ADR-0068 (SSE), ADR-0069
  (theme customization)

## Context

The site needs reusable festival/seasonal decorations: an administrator can
turn one on manually or schedule it (one-off dates, annual Gregorian/lunar
ranges, every-N-days recurrence), and the first pack "冰雪" adds site-wide
snowfall, hand-drawn snow caps on a few surfaces, and a temporary ice palette.
The work is an independent accelerated feature that must not drag other
unreleased `develop` changes to production, while WordPress admin/theme files
already hand-synced to the shared WordPress must not be reverted.

Constraints found while investigating:

- The schedule must use the WordPress site timezone (including DST/fixed
  offsets); Node and Bun ICU disagreed on a 2027 lunar date, so runtime
  `Intl` lunar data is not reliable enough.
- The front end renders SSR behind a CDN with up to 150s HTML cache; rendering
  "is a decoration active now?" into cached HTML or the 600s SiteConfig LRU
  cache would miss minute boundaries and admin changes.
- Anonymous visitors only have an SSE connection while on an article page;
  public decoration updates must reuse the existing single per-page EventSource.
- Shared WordPress cannot reach another host's loopback event ingress, so a
  separate dev Astro cannot receive a WordPress event the way production does.
- Reading preferences store a personal primary color on `<html>` inline; a
  festival palette must not overwrite it permanently.

## Decision

### 1. Pack + schedule + display segment domain in @maltose/core

`packages/core/src/decorations` owns the pure domain: pack manifest/settings,
schedule validation and normalization, occurrence generation, timezone/DST
wall-clock resolution, lunar date conversion, priority selection, display
segment identity and public snapshot construction.

- Packs are declared in `packages/core/src/decorations/packs.json`; a byte-identical
  copy is shipped in `wordpress-theme/includes/decorations-packs.json` and a
  parity test guards drift. A pack declares typed fields (`toggle`, `select`,
  `range`), defaults, descriptions and a renderer key; arbitrary code is never
  accepted from config.
- The lunar engine is the pinned `tyme4ts@1.5.7` (MIT), used on the server and
  admin, never bundled into visitor client chunks. HKO 2025 leap-sixth-month and
  2027 New Year samples are covered by tests.
- Rules: `once`, `solar-annual`, `lunar-annual`, `every-days`. Annual ends at or
  before start wrap to the next year; every-days is anchored at first start,
  keeps a fixed elapsed duration, rejects self-overlap (`duration < interval`)
  and supports an inclusive start-date cutoff. A recurrence of start/end
  selects local wall times using the configured zone; gaps move forward over
  DST gaps and overlaps choose the earlier occurrence.
- Lunar endpoints choose common/leap/both independently; when both ends allow
  both kinds, same-kind pairing is preferred; missing days/leap months skip
  that occurrence (never extend to a later year), except nominal end-before-start
  wraps to the next lunar year.
- A display segment is the maximal continuous run of the same effective pack,
  keyed by `packId` + actual run start (`continuous` when no change exists in
  the horizon), or `packId:manual:<manualSince>` in manual mode. `manualSince`
  is preserved across unrelated saves and reset only when entering a different
  manual pack or after leaving manual mode.
- Public snapshots contain only the current pack view/settings/segment and the
  next transitions. Full rules and configs stay admin/server-side.

### 2. Separate environment configs, no new tables or GraphQL changes

WordPress options `maltose_decorations_dev` and `maltose_decorations_production`
hold independent schema-1 configs with a monotonic revision and timestamp;
missing options are off. Both are in DataRegistry (production exportable, dev
export-only cleanup/no export, preview transient prefix cleanup/no export).
No migration is needed. No SiteConfig/GraphQL field or existing cache TTL is
changed; a dedicated signed public read is used instead.

- Admin REST: `GET/PUT /wp-json/maltose/v1/decorations/{dev|production}` require
  `manage_options` + REST nonce; `POST/DELETE /decorations/preview` create or
  remove a 1-hour preview transient token bound to one environment and user.
  Writes validate pack IDs, typed settings, rule shapes, IDs, ranges, limits
  and mode/manual consistency. Only production saves emit an internal event.
- Signed reads (shared-secret headers, same scheme as document slots):
  `GET /decorations/published/{env}` and `GET /decorations/preview?token&env`.
  Preview GET requires exact env match; responses are `private, no-store`,
  `X-Robots-Tag: noindex`.
- `MaltoseDecorations::previewUrls()` defaults dev preview to
  `https://dev.styunlen.cn/`, production to `home_url('/')`, filterable with
  `maltose_decoration_preview_urls`. Dev origin is configurable with the
  `MALTOSE_DECORATION_DEV_URL` constant.
- Astro determines its trusted environment via `DECORATION_ENV`/`SITE_ENV` or
  the `dev.styunlen.cn` hostname fallback; visitor query parameters never
  select an environment.

### 3. Public state + shared SSE + local boundary timers

- `/api/decorations/state` (no-store) builds snapshots from a short-lived
  (4s) in-process config cache with in-flight coalescing; it never serves HTML
  cache. A `v=<fingerprint>` parameter from an SSE event bypasses a mismatched
  cached revision (fetch coalescing still applies).
- All visible Astro pages subscribe to the fixed public `decorations` SSE
  channel through the existing single EventSource. The stream allows
  `decorations` anonymously (still 20-channel cap and `post:<id>` validation),
  sends heartbeats every 10s, cleans subscriptions/heartbeat/poller on
  disconnect/abort, and keeps existing post/user auth semantics. SSE client
  dispatches `decoration` events.
- Production saves post signed `{type:"decoration",env:"production",revision,
  fingerprint,at}` to the loopback ingress; Astro validates shape/env/
  fingerprint, invalidates the production source cache, and publishes on
  `decorations`. WordPress timezone option changes also emit a version event.
- While any dev visitor holds the channel, dev Astro polls the signed dev
  config every 10s, updates its cache and broadcasts a version event only when
  the fingerprint changes. No cross-host ingress is opened.
- Clients advance from the snapshot's `upcoming` timeline at the next boundary
  locally (core `advanceSnapshotTo`), then revalidate in the background; no
  polling during normal operation. EventSource error starts a visibility-gated
  30s state check; reconnect/open and tab visibility change revalidate and stop
  the fallback. The existing nginx SSE location already has buffering/cache off
  and 1h read timeout; actual deployment/reload of nginx is tracked separately.
- This adopts the necessary SSE stability portion of stage 5 (10s heartbeat,
  abort cleanup, tests, real stream checks) without WebSocket work or rewriting
  the transport.

### 4. Front-end visual and visitor controls

- `DecorationHost` lives in `LayoutShell`; it applies `<html>` data attributes,
  attaches static snow caps, mounts `SnowfallCanvas` only when effective
  snowfall is enabled, and handles preview/public state. `astro:after-swap` /
  `page-load` reapply attributes after ClientRouter root-attribute swaps.
- `decoration-store` resolves the visitor preference only when the stored
  segment key matches the current display segment; otherwise it defaults to
  follow. Choices: follow / static (no snowfall, keep caps+palette) / off.
  Storage is local (not account synced), scoped to one segment; a new segment
  defaults to follow without erasing earlier keys prematurely.
- `ReadingSettingsPanel` shows the current pack's preference control and a note
  when the festival palette is active. Reading preference updates still save
  the visitor's personal color; palette CSS uses `!important` token overrides
  so personal color remains unchanged and becomes visible when the palette
  becomes inactive (opt-out, no active palette, or end of segment).
- `SnowfallCanvas` is a single fixed, pointer-transparent canvas with two
  depth layers, light/medium/heavy densities, mobile reduction, 30–32fps cap,
  tab-hidden pause, off-home reduction, occlusion checks for visible inputs and
  dialogs, DPR cap, cleanup of rAF/listeners, and reduced-motion unmount.
- Static hand-drawn snow caps are injected only on `data-decoration-cap`
  targets: desktop/mobile site title, `PostCard`, and sidebar cards; no article
  body, comment, input, dialog or bottom nav targets.
- Preview renders `MainLayout` privately through a token: SSR fetches the
  env-bound draft with signed headers, optionally evaluates a simulated local
  `decor_sim` wall time and/or forced `decor_pack`, and embeds a snapshot into
  the normal page with an explicit preview badge. Expired/unavailable/wrong-env
  tokens show an error notice and no decoration; preview pages preserve their
  query via internal link rewriting, skip post-view recording, and never save
  visitor preferences or touch published options. Admin iframes can fall back
  to opening the preview in a new window if embedding is restricted.

### 5. Independent release boundary and compatibility baseline

This feature is delivered as an accelerated feature from historical
`develop@40e07a2` (tree-identical to `main@1f27811`/v1.4.1), not as a hotfix
for a production defect and not from current `develop` (which carries other
unaccepted Web work). The feature branch is merged both into current `develop`
for dev validation and (after user acceptance) into a release branch cut from
that same baseline; release verification compares the candidate tree
explicitly. Shared production WordPress compatibility changes already synced
from later fixes are preserved as an explicit baseline subset (admin IIFE
wrapper, media library enqueue/Pexels/close-order fixes, reaction pack pixel
size fields and migrations, moments cache repair/migration; admin assets are
rebuilt from that base plus the new page). Existing dev migrations are not
run, reordered or prematurely consolidated; any future WP file/data/migration
changes must be added to the roadmap ledger and consolidated before a final
release.

## Consequences / risks

- Adds `tyme4ts` (MIT, pinned) to core; admin bundle grows ~260KB because it
  evaluates schedules locally; visitor client chunks stay free of the lunar
  engine (verified in build output).
- No new database tables or migration. Config writes are versioned and last
  known config survives transient WordPress failures; cold starts with no
  config fail safe to no decoration.
- Snowfall is an explicit exception to the "no local decorative loops" rule,
  bounded by fps/density/visibility/reduced-motion and occlusion rules.
- SSE public channel adds a small anonymous connection per visible page even
  when decorations are off; single shared EventSource and hidden-tab close keep
  cost bounded. Dev sync has up to ~10s latency; production push is real-time
  when online, with reconnect/visibility/30s fallback reconciliation.
- Display segments for manual mode rely on persisted `manualSince`; changing
  inactive settings does not reset the segment, while switching packs or
  leaving manual mode does.
- PHP authentication/permission/integration behavior can only be syntax
  checked locally when no PHP runtime exists; real WordPress REST/event checks
  remain a dev-sync acceptance gate.

## Verification

- Core: 63 tests covering manifest parity, HKO lunar samples, leap-month
  pairing, missing day, timezone DST gap/overlap, validation/rejection,
  solar cross-year, every-N-days/until, priority/manual, segment continuity and
  local timeline advancement.
- Web: unit tests for decoration store preference/segment/reduced-motion/
  preview isolation, server source cache coalescing/fingerprint bypass/failure
  fallback/preview expiry, SSE client decoration dispatch, stream public
  channel/heartbeat/cleanup and internal signed event validation; full suite
  and build.
- Local mock-WP Playwright: off→manual realtime via dev poller; palette/caps/
  snowfall; ReadingSettingsPanel static/off persistence; reload; new segment
  resets to follow; personal color deferred until palette ends; reduced motion
  static fallback; dark/mobile layouts and pointer transparency; ClientRouter
  navigation cleanup; local boundary timer firing while revalidation is
  delayed; preview iframe, expired preview banner/no decoration/private
  headers; admin draft validation, schedule preview, copy-to-production without
  publish, publish confirmation; SSE heartbeat ~10s and signed event frames.
- PHP syntax via `bun run check:php` (46 files); local PHP runtime unavailable,
  so WordPress REST/Admin/Event behavior is recorded as a dev acceptance item.
