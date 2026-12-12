# ADR-0062: Mini-program block rendering (static branches + global styles)

- Status: Accepted
- Date: 2026-12-09
- Related: ADR-0060 (shared block model), ADR-0058 (uni-app), ADR-0061 (comments)

## Context

The mini-program rendered every WordPress block from a single 226-line
`components/block-renderer/block-renderer.vue`: one `v-else-if` chain mixing
type dispatch, markup for a dozen block types, and all block styles. Block
types were hard-coded in three places (dispatch, hidden list, container list),
`CorePullquote`/`CoreFreeform`/`CoreGallery` were handled by duplicating
comparisons, and `mergeBlockClasses()` (already shared in `packages/blocks`
and used by the web renderer) was ignored, so `cssClassNames` never reached the
mini-program DOM.

The web app splits this into `apps/web/src/components/wp-blocks/Core*.tsx` +
an `index.ts` map + a dispatcher, and the mini-program should mirror that
structure. Two platform constraints decide how far the mirroring can go:

1. **No dynamic components.** uni-app's platform matrix marks
   `<component :is>` as unsupported on WeChat (and every other mini-program
   target); dcloudio/uni-app#3469 answers "小程序端不支持动态切换组件，请调整为
   v-if 切换". The template compiler also refuses to emit dynamic components
   in some shapes. Any map-based dispatcher must therefore be a compile-time
   table, not a runtime lookup.
2. **Component style isolation.** Compiled components carry
   `addGlobalClass: true`, i.e. `app.wxss` reaches their inner nodes, but WXSS
   declared inside a component does not cross into another component. Block
   styles living inside one renderer component stop applying as soon as the
   blocks become separate components.

WeChat does allow a custom component to reference itself, but uni-app does not
emit a self-reference into the component's `usingComponents`; a
`<BlockRenderer>` inside its own template compiles to an unregistered tag. The
verified working shape is the two-node cycle `BlockRenderer → BlockChildren →
BlockRenderer`, which is what the codebase had before the refactor.

## Decision

- One component per block type under `apps/mini-program/src/components/wp-blocks/`
  (`CoreParagraph`, `CoreHeading`, `CoreImage`, `CoreList`, `CoreQuote`,
  `CoreCode`, `CorePreformatted`, `CoreSeparator`, `CoreSpacer`, `CoreHtml`,
  `CoreTable`) plus `Unsupported.vue` as the fallback.
- `wp-blocks/index.ts` is the single source of truth for
  `canonical type → renderer key`. Aliases (`CorePullquote`, `CoreFreeform`,
  `CoreGallery`, `CoreListItem`) are resolved through the shared registry
  (`getBlockDefinition` in `@maltose/blocks`) instead of being re-listed.
- `BlockRenderer.vue` keeps **explicit static `v-else-if` branches**, each
  comparing a computed `componentKey`. The table cannot drive the template
  (constraint 1); it drives the alias/container/hidden predicates so the
  branch list stays mechanical.
- Containers render through `BlockChildren.vue` (one `.block` wrapper,
  `.columns` only for `CoreColumns`). There is deliberately **no**
  `CoreGroup`/`CoreColumns`/`CoreColumn`/`CoreButtons` component: it would add
  a second wrapper and double the vertical margin.
- All block styles move to `apps/mini-program/src/styles/wp-blocks.scss` and
  are imported once from `App.vue`, so they land in `app.wxss` and reach every
  component through `addGlobalClass` (constraint 2). Class names and values are
  unchanged from the monolithic version.
- Each block root also carries `mergeBlockClasses(block)` (Gutenberg
  `cssClassName` + `cssClassNames` + `wp-block`), matching the web renderer.

## Consequences

- Adding a block now means: one `.vue` file, one entry in
  `COMPONENT_BY_CANONICAL_TYPE`, one static branch in `BlockRenderer.vue`.
  `index.ts` and the template must be kept in sync; `typecheck` catches type
  drift but not a missing branch — the ADR documents the rule.
- The `BlockRenderer ↔ BlockChildren` import cycle stays. It is required by
  the platform (no self-reference registration) and is proven to render; it is
  not an accidental dependency.
- Block behaviour is intentionally unchanged apart from the extra
  `cssClassName`/`cssClassNames`/`wp-block` classes and typed `attrs`
  narrowing per component.
- Verified with a dev build in WeChat DevTools: home page and article
  (paragraph/heading/list/quote/preformatted/separator/columns/table) render
  identically to the pre-refactor baseline, with an empty console error/warn
  filter and no 4xx/5xx in the network buffer.
