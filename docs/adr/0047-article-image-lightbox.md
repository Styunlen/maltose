# ADR-0047: Article Image Lightbox with Original-Resolution Toggle

- Status: Accepted
- Date: 2026-11-24

## Context

Article and page templates render images from WordPress blocks (`core/image`)
and raw HTML (`core/gallery` / `core/html`). Comments, reply popups and the
paragraph-comment panel can also contain images. The reading experience needs
a mobile-and-desktop image browser with zoom, navigation and captions, without
make each surface build its own viewer.

WordPress serves a resized intermediate image in the article body, while the
attachment's full-size `sourceUrl` is available through WPGraphQL. The viewer
should open the body URL and allow toggling to the original repeatedly, without
losing the current zoom level.

## Decision

- **Yet Another React Lightbox (YARL) 3.33.1**, MIT, React 19. YARL provides
  the Zoom and Captions plugins, keyboard/touch navigation, focus handling and
  an accessible dialog. Its JS is dynamically imported (idle prefetch or first
  click); the base CSS is bundled with the article-page island. Pages without
  an eligible image never load the YARL runtime.
- A custom `article-image` slide type renders the actual `<img>` inside YARL's
  zoom wrapper. The 原图/网页图 toggle changes the image `src` inside the same
  slide instead of rebuilding `slides`, so the current slide index and
  zoom/pan transform survive the source swap.
- **One viewer per surface.** The delegated click handler resolves the surface
  that owns the clicked image and builds its gallery only from that surface:
  the active article page, `#comments-section`, `.reply-popup`, or
  `.paragraph-comment-panel`. Galleries never mix article and comment images.
  Avatars, emoji, UI icons, comment editors/composers, the edit-history dialog,
  related/author cards, summaries and `data-no-lightbox` images are excluded.
- Linked images open the viewer too; the toolbar exposes an “打开链接” button
  for their http(s) or site-relative target.
- **Original-resolution map.** `core/image` blocks expose the attachment
  `attributes.id` (threaded to the DOM as `data-attachment-id`). Raw gallery /
  HTML and comment images are identified by their WordPress `wp-image-<id>`
  class. `Single.astro` collects those IDs from blocks and comments and issues
  one `mediaItems(where: { in: $ids })` query
  (`ArticleMediaOriginals`, TTL 86400). The resulting
  `{ id → { url, width, height } }` map is passed to the island; failures yield
  an empty map and simply hide the original toggle.
- The slide opens with the body (resized) URL. A toolbar button toggles between
  body and original, shows a loading state, falls back to the body URL on
  error, and remembers the per-image choice while the lightbox is open. No
  original URL guessing from filenames.
- Captions come from `figcaption` / `.wp-element-caption` via the Captions
  plugin; a custom control shows `current / total` when there is more than one
  image. Zoom supports wheel, double-click/tap, pinch and pan (`maxZoom: 4`,
  `scrollToZoom: true`). The overlay uses z-index 10000 (above the mobile
  AppBar/Tabbar and reply popup at 9999, below ConfirmDialog at 10001), pauses
  Lenis while open, and restores it on exit/unmount.

## Consequences

- A new MIT dependency (YARL) is added, but its runtime is split into a lazy
  chunk; only article/page detail pages mount the island.
- Article SSR gains one cached media query when images have attachment IDs.
  Comment images created after the page was rendered are viewable but may lack
  the original toggle until a reload.
- Images without an attachment ID (some raw HTML / external comment images)
  remain viewable but cannot switch to an original.
- The custom slide is tied to YARL's zoom wrapper API; upgrading YARL requires
  re-checking the source-swap-preserves-zoom behavior and the toolbar slots.
