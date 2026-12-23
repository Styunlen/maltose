# ADR-0072: Moment tags, tag archives and moment search

- Status: Accepted (implemented locally, pending dev verification and unified release)
- Date: 2026-12-23
- Related: ADR-0036 (DataRegistry), ADR-0051 (moments/comment group), ADR-0071 (UI language)

## Context

Moments (`moment` CPT) need their own tags without reusing post tags. Tags can
be entered from the Gutenberg taxonomy panel or written as trailing `#hashtags`
at the bottom of a moment body. Existing moment lists and detail pages render
their body as HTML/blocks, and site search only covers posts, pages, comments,
tags and categories.

## Decision

### 1. Dedicated taxonomy

Register `moment_tag` only for `moment` in `MaltoseMoments`:
non-hierarchical, `show_ui`, `show_in_rest`, `show_in_graphql`
(`MomentTag` / `MomentTags`), no rewrite/query var. Astro owns the public
routes (`/moments/tag/<slug>`, `/moments/tags`); WordPress only stores terms
and exposes them to the editor/GraphQL/REST.

### 2. Bottom hashtag parser and two-way sync

`MaltoseMomentTags` parses the trailing consecutive `#tag` segment after
ignoring trailing whitespace/empty blocks and excluding text in
`pre`/`code`/`a`/`script`/`style`. Allowed tag characters are Unicode letters,
numbers, `_` and `-`; `#` must be at start or preceded by whitespace. The
parser never rewrites the post body.

On `wp_after_insert_post` (after terms/meta are saved), compare current
trailing tags and current taxonomy terms against snapshots stored in post
meta (`_maltose_moment_tag_content_snapshot`,
`_maltose_moment_tag_terms_snapshot`):

- content changed, taxonomy unchanged → sync taxonomy to parsed content tags;
- taxonomy changed, content unchanged → keep the panel selection;
- both changed → content wins (keeps body hashtags linked to real terms);
- neither changed → no write.

Saves skip autosave, revisions and auto-drafts. A re-entrancy guard prevents
recursive term writes. The front-end parser in `apps/web/src/lib/moment-tags.ts`
mirrors the same grammar and is locked to the PHP parser by shared test
vectors.

### 3. Frontend presentation and routes

- Moment list cards and detail pages keep trailing hashtag text verbatim and
  link tokens matching a taxonomy term to `/moments/tag/<slug>`; code/link text
  and mid-content hashtags stay untouched. Terms present only in the editor
  panel are appended below content as deduplicated links. `/moments` itself
  gets no top tag chips.
- `apps/web/src/pages/moments/tag/[slug].astro` renders a tag archive with the
  same card component and `after` cursor pagination, returning 404 for unknown
  slugs; `moments/tags.astro` lists all tags with counts. Both link back to
  `/moments` and to each other.
- `apps/web/src/lib/moments.ts` exposes `getMomentsByTag`, `getMomentTags` and
  `getMomentTag`; GraphQL moment lists include `momentTags` nodes. The tag
  archive uses `momentTag(id: $slug, idType: SLUG).contentNodes(first, after,
  where: { orderby: { field: DATE, order: DESC } })` after verifying that the
  installed WPGraphQL 2.x `where` args do not expose a generic `taxQuery` for
  custom post types.

### 4. Search

`SEARCH_TYPES` gains `moment` (after `post`/`page`). `siteSearchQuery` adds a
`moments(where: { search })` connection, normalized to the same search result
shape (auto-generated `说说 · …` titles fall back to the date/type label).
`search.astro` filters/groups moments alongside other types; dictionaries add
`browse.search.type.moment` and update descriptions.

### 5. Migration and data

Register idempotent migration `moment-tags@1`: scan existing moments, parse
trailing tags, assign `moment_tag` terms and write snapshots; clear caches by
post ID only (no global flush). The migration is registered, not run
automatically; execution on shared WordPress requires separate approval and is
recorded in the WP development ledger.

## Consequences / risks

- PHP and TypeScript parsers must stay in lockstep; shared fixtures cover
  Chinese/English/numeric/underscore/hyphen tags, empty blocks, code/links and
  mid-content `#`.
- Editing both the content hashtags and the taxonomy panel in one save treats
  content as authoritative; documented in the plan and tests.
- Taxonomy terms and the two snapshot post metas are additive; rolling back the
  feature can stop syncing/rendering without deleting terms or post bodies.
- WPGraphQL field names (`momentTags`, `momentTag.contentNodes`, `Moments`
  search) were verified against the real schema after syncing the theme;
  `momentTags` root/taxonomy fields come from the taxonomy registration,
  while custom-post-type filtering uses the term `contentNodes` connection
  rather than a generic `taxQuery` input arg.
