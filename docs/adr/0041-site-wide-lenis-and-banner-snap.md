# ADR-0041: Site-Wide Lenis Inertia and the WelcomeBanner Full-Screen Snap

- Status: Accepted
- Date: 2026-10-14

## Context

The owner asked for the reference blog's interaction feel (blog.xhja.cn): on
the WelcomeBanner, a light scroll should automatically complete a full-screen
switch into the content; at the content top, a light upward scroll should
switch back to the WelcomeBanner. The owner explicitly asked for the
reference's Lenis inertia site-wide, and for the same snap behavior on touch
devices.

Reference measurements (consistent across sessions): Lenis defaults with
`duration: 1.2s`, `smoothWheel: true`, `syncTouch: false`, `wheelMultiplier:
1`, default easing; the reference itself is continuous scrolling with no snap
— the snap is an owner-requested enhancement on top of the same feel.

Existing constraints: ClientRouter swaps the body on navigation; several
inner scrollables exist (settings dialogs, drawer, mobile sidebar sheet, code
blocks/editors, tables); `prefers-reduced-motion` is honored across the site;
programmatic smooth scrolls exist across the comment, article, and sidebar
surfaces.

## Decision

### 1. Lenis site-wide (desktop smoothing, native touch)

`lenis` runs on every page with reference-like defaults (`duration: 1.2`,
default easing, `smoothWheel`), and `syncTouch: false` so touch keeps native
scrolling. One instance per full page load; exposed as `window.__lenis` for
the snap controller and tests. Skipped entirely under
`prefers-reduced-motion` (native scroll; snap completes instantly without
animation). Inner scrollables are marked `data-lenis-prevent`; programmatic
scrolls go through a shared helper that prefers `lenis.scrollTo`.

### 2. The WelcomeBanner snap model (release-to-snap, "松手吸附")

Rest positions are `0` (WelcomeBanner) and `≥ H` (content, where `H` is the
banner height):

- Banner → content: any downward intent completes a full-screen switch to
  `H` on release. A light scroll alone is enough.
- Content top → banner: any upward intent at `H` completes a full-screen
  switch back to `0` on release.
- Deep content → top: upward scrolling is absorbed at `H` (stops there); a
  further deliberate upward gesture at `H` returns to the WelcomeBanner
  ("到顶后再滑" — momentum pass-through was explicitly rejected).
- Mid-gesture reversal cancels; during a completion animation,
  same-direction input is ignored and opposite input cancels/reverses.
- Keyboard PageUp/PageDown follow the same rules. Touch follows the same
  rules via scroll-idle settle so native inertia is respected.

### 3. Transition visuals unchanged

The existing dissolve (backdrop opacity/blur driven by scroll progress) is
the transition visual; the snap only drives the scroll position. The
Reference backdrop carousel (ADR-0042) is an independent backdrop layer.

## Consequences

- The scroll feel changes site-wide (smoothed wheel). Comment jump links,
  anchor jumps, back-to-top, and page-transition scroll resets are routed
  through or verified against Lenis.
- The `html.smooth-scroll` navigation hack is disabled while Lenis is active
  to avoid double-smoothing.
- Touch keeps native scrolling; the snap on touch is settle-based and may
  feel slightly softer than desktop.
- `docs/glossary/welcome-banner.md` defines the domain terms; DESIGN.md §5/§6
  describe the implemented states and timings.

## Alternatives considered

- **fullpage-style pager** — rejected: only the first screen snaps; content
  must scroll freely.
- **CSS scroll-snap** — rejected: cannot express absorb/cancel/direction
  rules, and conflicts with Lenis smoothing.
- **Custom inertia without `lenis`** — rejected: the owner asked for the
  reference's Lenis feel specifically.
- **`syncTouch: true` (Lenis-managed touch)** — deferred: keeps the native
  mobile baseline; revisit if the touch snap feels too soft.
- **Momentum pass-through at the content top** — rejected by the owner
  ("reach the top, then swipe again").

## Update — 2026-11-18: speed-threshold page switch

The release-to-snap interaction above was replaced after an owner review. Slow
wheel gestures now scroll freely and may rest anywhere in the banner; only
gestures whose measured wheel speed crosses the threshold (default 1200px/s,
computed over the last ~250ms with an 80ms minimum span and at least two wheel
events) switch whole pages, and only when the gesture began in the banner.
Gestures that begin in the content never switch; deep-origin upward gestures
still absorb at H and need a fresh gesture to switch back. The completion
animation keeps the velocity-matched Hermite curve with a distance-scaled
duration (0.3–1.2s). Touch page switching is deferred until the mobile web-app
rewrite. Implementation: `switchTarget()` in `src/lib/banner-snap.ts`, speed
tracking in `src/scripts/banner-snap.ts`; `?snapvelocity=` and `?snapfeel=` are
temporary tuning switches.

## Update — 2026-12-27: pure CSS Scroll Snap on desktop homepage

The owner asked for a native pagination implementation to remove the manual
snap jank. A first attempt (CSS Scroll Snap + a wheel/keyboard guard that
called `scrollTo({ behavior: "smooth" })`) was rejected on review because tiny
reverse wheel input cancelled the switch and bounced from page 2 back to page
1, and the JS interception + CSS mandatory snap felt janky. That attempt was
rolled back completely.

The accepted replacement is **pure native CSS Scroll Snap with no JS guard**:

- **Scope**: only desktop (`min-width: 768px`) homepage page 1
  (`data-home-snap` on `<html>`). Mobile (`≤767px`), `/page/2+`, and every other
  route keep existing behavior; Lenis remains site-wide except desktop
  homepage page 1 (skipped/destroyed via `smooth-scroll.ts`). Browsers without
  CSS Scroll Snap fall back to plain native scrolling; no JS guard and no
  Lenis on desktop homepage page 1.
- **Snap model**: `html[data-home-snap] { scroll-snap-type: y mandatory }`;
  `.homepage-intro` (Hero, `0`) and `[data-slot="sidebar-wrapper"]` (content
  top, `H`) use `scroll-snap-align: start; scroll-snap-stop: always`. Content
  below `H` scrolls freely.
- **No JS interception**: the old `scripts/banner-snap.ts`/`lib/banner-snap.ts`
  controller and its tests are removed. No wheel/keyboard listeners, no
  programmatic page `scrollTo`, no reverse cancellation/absorb clamp/lock.
  Keyboard behavior is browser-native.
- **Accepted behavior differences**: only two rest points exist (slow scrolling
  no longer stops mid-Hero); a large wheel can land inside the content instead
  of exactly `H`; deep-content upward momentum with a large delta can pass into
  the Hero instead of being strictly absorbed at `H`.
- **Compatibility**: CSS Scroll Snap is supported by Chrome/Android Chrome
  69+ (2018), Edge 79+ (2020), Firefox 68+ (2019), Safari/iOS Safari 11+
  (2017), Opera 64+ and Samsung Internet 10.1+; old EdgeHTML/IE/Safari 9–10
  only have the older/partial spec and degrade to plain scrolling.
  `scroll-snap-stop` is progressive enhancement. The existing site already
  relies on `oklch()`/`color-mix()`/`100dvh` (≈Chrome/Edge 111+, Safari 16.2+,
  Firefox 113+), so browsers that fully render the current design all support
  CSS Scroll Snap. View Transitions API support is newer (Chrome/Edge 111+,
  Safari 18+, Firefox 144+).
- **Visuals**: Hero fade, SiteHeader/RailChromeBridge fade and ScrollProgress
  continue to read `window.scrollY`; visual behavior is unchanged.
- **Consequences**: the earlier “CSS scroll-snap rejected” note is superseded
  on desktop homepage page 1 now that Lenis is skipped there;
  `docs/glossary/welcome-banner.md`, `DESIGN.md`, `CONTEXT.md` and
  `docs/plans/homepage-pure-css-snap.md` record the current model.

## Update — 2026-12-27: Lenis removed site-wide

After Safari testing showed lower frame rate under Lenis’s main-thread rAF
wheel loop, the owner approved removing Lenis across the whole site:

- Deleted the `lenis` dependency, `src/scripts/smooth-scroll.ts`,
  `src/lib/nested-scroll.ts` + tests and `src/lib/reading-scroll-fps.ts`;
  removed `window.__lenis`, `data-lenis-prevent*` markers, the Lenis iframe CSS
  rule and the Reading Settings “scroll frame-rate limit” control.
- All routes now use native browser scrolling; desktop homepage page 1 keeps
  pure CSS Scroll Snap. Programmatic scrolling (`src/lib/scroll.ts`) uses native
  `window.scrollTo({ behavior: "smooth" | "auto" })` and honors
  `prefers-reduced-motion`; modals keep `body.style.overflow` scroll locks.
- `MainLayout.astro` no longer initializes a smooth-scroll script; its
  ClientRouter navigation still toggles `html.smooth-scroll` for the native
  scroll-to-top reset and removes it after settle.
- Legacy hourly/memory note: `scroll-activity.ts` remains for Hero/Live2D
  scroll-time pausing; it is driven by native scroll events only.
- `docs/plans/remove-lenis.md` records implementation and verification. The
  historical Lenis sections above are retained as decision history.

