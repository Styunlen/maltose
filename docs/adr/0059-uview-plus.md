# ADR-0059: uview-plus as the mini-program UI library

- Status: Accepted
- Date: 2026-12-07
- Implementation: Phase 3b-2, `apps/mini-program` (`mini-program` branch)
- Related: ADR-0058 (uni-app), `docs/research/mini-program-ui-libraries.md`

## Context

The WeChat-first uni-app scaffold needs article lists, forms, settings rows,
popups/toasts, skeleton/empty states, runtime dark mode, and a mint-green
primary colour. The component-library survey (see the research document)
compared uni-ui, uview-plus, wot-design-uni, nutui-uniapp, uv-ui, tuniao-ui,
FirstUI, ThorUI and uView Pro.

## Decision

Use **uview-plus 3.8.138** as the primary UI library.

- Version rationale: npm `dist-tags.latest` is `3.8.138` (published
  2026-11-05) and it is the newest version installable from npm. The DCloud
  plugin market currently lists `3.8.167` (2026-12-03), but that is the
  uni_modules/HBuilderX distribution channel; `uview-plus@3.8.167` is not
  present on npm (404). Pin the npm version for Bun lockfile/CI reproducibility
  and record the market gap as an upgrade item.
- MIT; runtime theming via `--up-*` CSS variables plus
  `setTheme`/`setThemePreference`; per-component `.d.ts` types; wide WeChat
  component coverage.
- Integrate via easycom (`up-` prefix preferred), `app.use(uviewPlus)`,
  `uview-plus/index.scss` in `App.vue`, and `uview-plus/theme.scss` in
  `uni.scss`.
- Pin `sass@1.63.2` to avoid Dart Sass 3 API/`@import` deprecation noise with
  this package.
- Mint tokens: `--up-primary` / `--up-light-primary` = `#00f0a0` at the page
  level; dark mode is available through uview-plus' runtime theme but the
  toggle UI is deferred.
- Comments stay custom (`view`/`text`/`scroll-view` + `@maltose/core`); no
  library ships the existing group-chat presentation.

## Consequences

- uview-plus is large (≈3.5 MB unpacked) and has known WeChat rough edges
  (wxss selector warnings, popup nesting bugs, docs churn); easycom keeps the
  runtime bundle scoped to used components, and the app should smoke-test
  popups/forms.
- npm releases lag the plugin market; upgrades must be deliberate and verified
  against the npm package, not the market zip.
- A second UI stack remains (Vue mini-program vs React web/admin), accepted in
  ADR-0058 because the UI layers are platform-specific.
- wot-design-uni was not chosen: its npm v1 has been slow and its default
  branch carries an open malicious-files report (#1495), even though the
  1.14.0 tarball itself is clean.

## Alternatives

- **wot-design-uni** — best TS/theming, but maintenance and repo-security
  risk; npm-only use would be required.
- **nutui-uniapp** — good design and CSS vars, but only WeChat/H5 tested and
  known `vue-tsc` 3.x type issues.
- **uni-ui** — official but no TypeScript declarations and no runtime
  dark-mode theming.
- **uv-ui / tuniao-ui / FirstUI / ThorUI / GraceUI** — stale or closed-source.
