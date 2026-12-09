# ADR-0063: Shared shortcode parser + mini-program block coverage

- Status: Accepted
- Date: 2026-12-09
- Related: ADR-0060 (shared block model), ADR-0062 (mini-program block rendering)

## Context

After the block renderer was split (ADR-0062) five block types still fell back to
`Unsupported` (raw `renderedHtml`): `CoreVideo`, `CoreEmbed`, `CoreButton`
(+`CoreButtons`), `CoreFile`, `CoreShortcode`. Real content exercises them:
article 1797/1469 carry direct-mp4 videos, 1469 carries site + external button
links, 1656/1551 carry three `[collapse]` shortcodes each.

Three platform constraints shape the design:

1. **No iframe / no arbitrary URL opening.** Mini-programs cannot embed an
   iframe and cannot open an external URL from content. `web-view` is a
   full-page jump and needs a whitelisted business domain, so it cannot sit in
   an article flow.
2. **`uni.openDocument` only handles office/pdf files**; `uni.downloadFile`
   additionally needs a `downloadFile` domain whitelist on real devices.
3. **The native `<video>` component cannot be skinned.** It renders on the
   native layer, so `cover-view` overlays are fragile; Artplayer's picture-in-
   picture, screenshot, mirror, aspect-ratio and subtitle-shift features have no
   mini-program equivalent. `VideoContext.playbackRate()` exists but has no
   native UI entry.

The shortcode parser lived only in the web app
(`apps/web/src/lib/shortcodes/parser.ts`) even though it is pure string
processing, so the mini-program had no way to reuse it.

## Decision

- Move the parser to `packages/core/src/shortcodes/` (exported as
  `@maltose/core/shortcodes`) with its own vitest coverage. The web renderer and
  the mini-program renderer share one implementation; the web-only shortcode
  *registry* (React components) stays in `apps/web`.
- `CoreShortcode.vue` renders `[collapse title]…[/collapse]` as a tap-to-expand
  panel; code segments inside are split with `parseContentWithCode` and rendered
  through the existing `CodeBlock`. Any other shortcode, or mixed content, falls
  back to raw `renderedHtml`.
- `CoreEmbed` / `CoreButton` render as cards/pills that **copy the link** to the
  clipboard (toast feedback) — the platform cannot open it. `CoreFile` tries
  `downloadFile` + `openDocument` for doc/docx/xls/xlsx/ppt/pptx/pdf and falls
  back to copying the link on any failure or unsupported extension.
- `CoreVideo` uses the native `<video>` with the platform's full capability set
  (controls, fullscreen, progress gesture, center play button,
  `object-fit=contain`) plus a resume position stored per `src` hash. Custom
  skins, playback-rate menus, PiP and screenshots are out of scope; see
  ADR-0062 for why `cover-view` overlays are rejected.
- `CoreButtons` reuses the container path with a new `layout: "buttons"`
  (flex-wrap row) instead of the default stacked layout.

## Consequences

- One shortcode implementation instead of two; a parser change now needs
  `packages/core` tests, and the web build picks it up through the workspace
  export.
- Link-copying is a deliberate UX compromise: readers leave the mini-program by
  pasting the URL in a browser. A future H5 hand-off page could replace it
  without touching block components.
- `downloadFile`/`openDocument` still requires the production domain whitelist
  and real-device verification; the dev build relies on the DevTools
  "skip domain check" switch.
- Verified in WeChat DevTools: 1469 shows the button row and the copy toast,
  1797/1469 render their videos, 1656 expands the Dockerfile collapse with
  highlighted code; console error/warn filter and the network 4xx/5xx filter are
  both empty.
