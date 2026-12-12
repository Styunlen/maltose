# ADR-0053: Route Page Bundles and Shared Client Comment Refresh

- Status: Accepted
- Date: 2026-12-02
- Supersedes nothing; extends ADR-0052 (observability) and ADR-0051 (comment UI).

## Context

The article route issued seven SSR GraphQL operations on a cold cache
(`GetNodeByURI → GetPost` serial, `AdjacentPosts`, `RandomPosts`,
`CommentUiBundle`, `ArticleMediaOriginals`, `LayoutBundle`); the homepage
issued `HomePosts + Mega + Timeline×2 + PagesComment + Layout` in parallel.
Measured cold post TTFB was 10.5s and homepage 4–7s.

At the same time the two comment islands (`CommentSection` and
`ParagraphComments`) each fetched the full comment list after
`maltose:comment-posted`, and the virtualized footer rendered **no comment
HTML** on the server (TanStack Virtual has no measurements during SSR), so
crawlers saw an empty comments section.

## Decision

### Route bundles (SSR)

- `ArticleBundle` (`src/lib/article-bundle.ts`) — one operation for
  `post-[id].html.astro`: `nodeByUri` + `editorBlocks` fragments + first
  **20** comments + group/block/reply counts + `adjacentLinks` + a related
  pool (`mostViewedPosts(first: 12)`) + layout.
  `Post` and `Page` inline fragments use separate field sets: `Page` has no
  `excerpt`, `viewCount`, `categories`, or `tags`, and querying them on the
  `Page` fragment invalidates the whole operation.
- `HomeBundle` (`src/lib/home-bundle.ts`) — one operation for `/` and
  `/page/*`: home post cards, sticky carousel, link-level sidebar data,
  tags/categories, `archiveMonths`, layout. `stickyPosts` is included for
  every UA (mobile shows the same carousel); `mostViewedPosts` stays
  desktop-only behind `@include(if: $includeDesktop)`.
- `/api/home-sidebar` — one client request after hydration upgrades the
  homepage rail to full widget data (recent comments, stats, etc.). The
  request is skipped below 1280px where the rail is not reachable.
- Theme `Post/Page.adjacentLinks` and `RootQuery.archiveMonths`
  (`wordpress-theme/includes/class-post-links.php`) replace the date-query
  adjacency lookup and the full-post archive scan.
- Related cards are the bundle's most-viewed pool shuffled down to two in
  SSR; the separate `RandomPosts` operation is gone from both routes.
  Popular posts on mobile no longer render a hidden section that would
  trigger `PopularPosts`' own fallback query.

### Shared client page data

- `src/stores/page-data-store.ts` owns `refreshPageComments(uri)`:
  single-flight per URI, one `ClientPageData` request returning the latest
  100 comments, group meta, block counts and reply counts. Both comment
  islands listen to `maltose:comment-posted` and await the same promise, so
  a create/update/delete/rebind costs one refresh instead of two.
- The atoms (`pageCommentsStore`, `pageGroupMetaStore`,
  `pageBlockCountsStore`) hold the latest window/group data for islands that
  need it; the paragraph panel still runs its own block-filtered query when
  a block panel is open (different GraphQL filter, not a duplicate).
- Media originals are no longer an SSR query. `Single.astro` only collects
  attachment ids; `ArticleImageLightbox` resolves them after hydration
  through a cached single-flight module (`article-media-originals-client`).

### SEO

- The first 20 comments are server-rendered as a static chat list
  (`StaticCommentList`) in `#chat-scroll`; the virtualized list replaces it
  after the scroll container mounts. The article body, editor blocks,
  title/description/canonical meta, adjacent links, homepage cards and
  link-level sidebar remain in the HTML.
- No JSON-LD was added in this change.

## Consequences

- Local built-server measurements (mobile UA, warm): post 27–59ms TTFB with
  one `ArticleBundle`; home 23ms with one `HomeBundle`. Cold (fresh process,
  warm cache finished): post 3.46s (bundle 2.19s), home 0.90s — versus 10.5s
  post / 4–7s home before.
- Group/block/reply counts deliberately stay inside the SSR bundle: they
  ride the same operation at no measurable extra cost, and moving them to
  the client would make the member header/counts flash after hydration.
  Revisit if the resolver cost grows.
- Theme deployment is a prerequisite; missing fields fall back to the legacy
  fetch path. `article.bundle.fallback` is logged when that happens.
- Remaining work: deduplicate the `article-comment-data` JSON script, move
  the remaining comment window/pagination into the client store if the
  refresh payload becomes a problem, and keep the mobile comment viewport
  bounded (ADR-0054) so the virtualizer stays effective.
