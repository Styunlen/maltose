# ADR-0060: Shared WordPress block model package

- Status: Accepted
- Date: 2026-12-07
- Implementation: Phase 3d, `packages/blocks` + `apps/mini-program` article detail
- Related: ADR-0058 (uni-app), ADR-0059 (uview-plus), ADR-0036 (paragraph comments)

## Context

The web article renderer works on `editorBlocks` from WPGraphQL. Block types,
GraphQL fragments and tree/page helpers were spread across React components
(`wpBlocks[*].fragments`), `article-bundle.ts` and `Single.astro`. The
mini-program needs the same block data and query, but cannot import React/DOM
components.

We evaluated a unified UI:

- **Mitosis** has React/Vue/Taro targets but no uni-app target; the existing
  components use React Hooks, DOM, Tailwind and React-only helpers. A rewrite
  plus a custom generator is not justified.
- **Web Components/Stencil** are unsupported in mini-programs.
- **`web-view`** can reuse the web page exactly, but is not native and blocks
  native paragraph-comment interaction.
- **`mp-html`** can render HTML (including tables/code) and is a viable
  output-level fallback, but web block styling and comment anchors cannot be
  reused directly.

Component-level unified UI is therefore not feasible for this repository.
What *is* framework-agnostic is the block model, query fragments, tree/page
logic and commentable metadata.

## Decision

Add `packages/blocks` (`@maltose/blocks`) with:

- pure block interfaces and `SupportedBlock`;
- per-block definitions under `src/definitions/<block>.ts` containing type,
  aliases, GraphQL fragment, `commentable`/`inlineTail` metadata;
- a registry with `getBlockDefinition()` and `blockFragments()`;
- pure helpers: `normalizeEditorBlocks`, `buildBlockTree`, `splitBlockPages`,
  `collectClientIds`, `mergeBlockClasses`.

Web consumes the same registry for `article-bundle`/`Single.astro`; React
components remain the web renderer. The mini-program builds the same query and
renders a Vue block renderer; it does not import React components.

Fragment location trade-off: fragments are no longer literal properties inside
each React component. Each block's schema/fragment lives in its definition
file, while renderer code stays in the platform component. This is the minimum
shared boundary that prevents duplicate query fragments from drifting. The
block definitions are per-block files so edits stay localized.

## Consequences

- One source of truth for editor-block queries and tree behavior across web
  and mini-program.
- Two renderers (React web, Vue/uni mini) remain; UI is not shared.
- Adding a block requires a definition file plus platform renderers; adding a
  fragment only requires the definition file.
- Mini article detail uses native `rich-text`/`image`/`view` blocks; code
  blocks use `highlight.js` (web keeps Shiki). Paragraph-comment anchors,
  image lightbox and full web styling are deferred.
- `web-view`/`mp-html` remain fallback options if native rendering proves too
  costly, but are not the primary path.

## Alternatives

- Keep fragments in React components and duplicate a mini registry: rejected
  (drift risk).
- Generate the registry from React components at build time: brittle, requires
  importing UI code in Node and adds a codegen step.
- Unified Mitosis/Taro/Web Components UI: rejected for cost/risk/compatibility.
