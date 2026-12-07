# ADR-0058: uni-app (Vue 3) for the WeChat Mini-Program

- Status: Accepted
- Date: 2026-12-07
- Implementation: Phase 3b-1 scaffold on branch `mini-program` (`apps/mini-program`, build-only verification).
- Related: ADR-0057 (Bun + workspace monorepo), ADR-0059 (uview-plus), ADR-0060 (shared block model), `docs/research/mini-program-ui-libraries.md`

## Context

ADR-0057 moved framework-agnostic domain code into `packages/core`
(comment model/grouping, GraphQL comment documents, time/UA/site-config/search)
and deferred the mini-program framework. The first target is **WeChat only**.

The candidates evaluated (December 2026):

- **Taro 4.3.3** — React 18, official `@tarojs/react` peer `react ^18`, Vite
  plugin peer `vite ^4`; React 19 support still open upstream. Stable, MIT,
  ~44k weekly CLI downloads, WeChat-first history.
- **uni-app (Vue 3)** — compile-time Vue→WXML, `@dcloudio/*@vue3` packages
  currently publish as `3.0.0-alpha-*`; Vite pinned to **5.2.8**, Vue 3.4.21.
  Apache-2.0, ~62k weekly downloads for the Vite plugin, strongest plugin
  market/multi-platform coverage.
- **VPT** — community Taro fork (Vite 8 + React 19 + Tailwind 4), created
  2026-06, ~1.3k weekly downloads / 67 GitHub stars; too young for production.
- **Native WeChat** — best raw performance, but no TypeScript/React reuse.

The web app and admin are React 19; the mini-program UI is a separate platform
layer per ADR-0057, so a different framework/runtime does not force a React
version change in the web app.

## Decision

Use **uni-app with Vue 3 + TypeScript + Vite (CLI, no HBuilderX dependency)**
for `apps/mini-program`, targeting `mp-weixin` first.

- Toolchain: Vue 3.4.21, `@dcloudio/*@vue3` pinned to the template build,
  Vite **5.2.8** (the plugin's peer requirement), Node 18+/20+ for the CLI.
- `packages/core` remains the shared domain layer; the mini-program consumes
  its TypeScript source through the Bun workspace and bundles it at build time.
- UI is **reimplemented** as Vue SFCs with uni built-in components
  (`view`/`text`/`image`/`scroll-view`); React/DOM components and Tailwind
  classes are not reused. Styles use SCSS/rpx for now.
- State: `nanostores` core (vanilla, framework-agnostic) is reused. The official
  `@nanostores/vue` `useStore` only subscribes when `window` exists, and
  uni-app non-H5 has no `window`, so `apps/mini-program` ships a small adapter
  that always subscribes and disposes with the component scope.
- Transport: a `uni.request` GraphQL adapter; the web `/api/graphql-proxy`
  endpoint is configurable. Auth/OTP/WeChat login is deferred (the web cookie
  session does not carry into mini-programs).
- Tooling: Bun installs/links the workspace; the `uni` CLI still runs on Node.
  A dedicated `mini-program.yml` workflow typechecks and builds `mp-weixin`
  on path-filtered changes; it does not upload to WeChat.

## Consequences

- The repository now maintains two UI stacks (React web/admin, Vue mini-program).
  This is accepted because the mini-program UI is platform-specific and the
  shared logic lives in `packages/core`.
- uni-app's Vue 3 CLI packages are published under alpha tags and pin Vite 5.2.8;
  upgrades must be tested against the mini-program build, not just npm versions.
- WeChat runtime validation still requires WeChat DevTools, an AppID, and
  whitelisted request domains; CI validates typecheck + build only.
- Component-library choice is separate; see the research report and ADR-0059.
- The `@nanostores/vue` window guard is a reusable caveat: do not assume web
  bindings work in mini-program runtimes without checking their SSR guards.

## Alternatives considered

- **Taro 4.3.3** — strongest React fit, but official React 18 / Vite 4 and
  React 19 support still missing; would not change the separate-UI conclusion.
- **VPT** — matches React 19/Vite 8, but too new and single-maintainer.
- **Native WeChat** — best performance, but no TypeScript/React reuse and a
  separate domain implementation.
