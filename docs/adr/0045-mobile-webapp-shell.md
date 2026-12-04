# ADR-0045: Mobile WebApp Shell with Real-Route Tabs and Launch Splash

- Status: Accepted
- Date: 2026-11-20

## Context

The site was desktop-first with an intentionally deferred mobile surface
(CONTEXT: "Client surfaces"). Scaled-down desktop chrome — fixed header, a
hamburger sheet, the banner hero and two rails — made the site feel like a
compressed website on phones rather than an app. The owner reviewed three
interactive prototypes (A content-first, B magazine, C immersive reading) and
picked **A · content-first** as the baseline: a calm card feed, mint accents,
bottom tab navigation, and an app-style "我的" surface. The prototype also
settled Splash behaviour and the login module after two review rounds.

## Decision

- **Same URL, responsive app shell.** Below 768px the desktop chrome is hidden
  with `md:` utilities (`SiteHeader`, `SidebarTrigger`/breadcrumb, rails) and a
  persistent `MobileChrome` island renders a fixed AppBar, a four-item bottom
  Tabbar, and the launch Splash. Page content itself is rendered once (single
  `children` tree); only the chrome switches by breakpoint. No separate
  `/m/*` routes, no UA sniffing.
- **Tabs are real routes.** 首页 `/`, 文章 `/archives/`, 搜索 `/search`, 我的
  `/me`. `ClientRouter` keeps in-app navigation instant; the Tabbar highlights
  from `Astro.url.pathname`. SEO, refresh and deep links all stay correct.
- **Launch Splash plays once per document load.** 2s dark green brand screen
  (seal pop, then title/slogan/skip staggered fade-up; entrance motion runs
  0–1.6s) on a theme-independent backdrop, click/Enter to skip,
  `prefers-reduced-motion` removes it immediately. It is a plain Astro element
  with inline CSS/JS (not a React island) so it paints on the first frame
  before hydration. A document-level `astro:after-swap` listener removes the
  fresh copy that ClientRouter swaps in with each navigation, so tab switches
  never replay it while a real reload re-parses the document and plays it
  again. `sessionStorage` was rejected: it would also suppress the splash after
  a refresh.
- **New `/archives/` index.** The previously assumed WordPress archive page
  (`/archives/post-tag/`) does not exist and 404s in production. The Articles
  tab now opens a real archive index built from `getTimelineStats()`, grouped
  by year then month with day + title + comment/view counts.
- **New `/categories` and `/tags` indexes.** The "我的" entries need real
  landing pages, but no WordPress pages exist for them. Both are Astro-owned
  dynamic pages (`termsIndexQuery`): categories as a recursively nested tree
  (roots heavier, descendants hanging off a continuous rail, arbitrary depth,
  direct WP post counts, every category kept even with 0 posts), tags as a
  chip cloud (zero-post tags hidden). Each term links to its existing WordPress
  archive (`/archives/post-category/{slug}`, `/archives/post-tag/{slug}`) via
  the catch-all `[...uri].astro`.
- **New `/me` surface.** Login card (logged out) or user card (logged in:
  comments / profile / logout) above a site card (avatar, name, slogan, posts
  / categories / since) and entry list (时间轴 `/timeline`, 分类 `/categories`,
  标签 `/tags`, 友链, 关于, 设置, RSS). `MePage` is its own Astro island
  outside `LayoutShell`'s React tree, so it queries `/api/auth/me` directly
  instead of consuming `AuthProvider` context; login uses the existing
  `/login?redirect=/me` flow and logout hits `/api/auth/logout`.
- **Configurable friend/about entries.** 友链 and 关于 are WP pages that may be
  renamed, so their URLs live in the custom admin (站点配置 → 页面入口):
  options `maltose_friends_page_url` / `maltose_about_page_url`, exposed as
  `siteConfig.friendsPageUrl/aboutPageUrl`, defaulting to `/warp-gate` and
  `/me-comments`. Values may be site paths or absolute http(s) URLs; invalid
  input is rejected by REST, empty values fall back to the defaults. The
  fields are registered in DataRegistry. The Astro side queries them through a
  separate fail-soft `sitePageLinksQuery`, so the rest of the chrome keeps
  working while a WordPress deploy lags behind the frontend. Scope is the
  "我的" surface only; the desktop header menu stays WordPress-menu driven.
- **Mobile home feed = A variant.** The hero, StickyCarousel, PopularPosts and
  CategoryTabs are `hidden md:block`; the feed keeps `PostCard` but switches at
  `<768px` to a compact row: category chip, two-line title, two-line excerpt,
  meta on the left, 96×76 thumbnail on the right; tags stay desktop-only.
  Announcements arrive as a `md:hidden` bar above the feed (SSR data already
  fetched by the layout) and open a bottom sheet timeline — no extra query and
  no change to the desktop rail card / centered dialog.
- **Mobile article comments de-card.** Below 768px `#comments-section` drops
  the desktop card chrome (no background/border/radius/padding, 2.5rem top
  margin) so comments align with the article text; the header bottom divider
  and composer top divider stay, the chat bubbles are unchanged. The 600px
  inner scroll box is **kept** as a responsive `min(60svh, 600px)` viewport
  (ADR-0054): a full-height list defeated the virtualizer and continuously
  loaded older comment pages. Desktop keeps the card and bounded scroll.
- **Touch and platform polish.** Targets ≥44px, `:active` press feedback,
  `-webkit-tap-highlight-color: transparent`, tab links prefetch on
  `data-astro-prefetch="tap"`, `viewport-fit=cover` + `env(safe-area-inset-*)`
  padding on the AppBar/Tabbar/content. The former standalone desktop
  `BackToTop` has been retired; back-to-top now lives in the global
  `ReadingTools` (ADR-0048), which renders the mobile column below `md` and the
  desktop capsule above it. Desktop effects (banner, 3D avatar) already mount
  only on desktop widths.
- **Reading tools (extended by ADR-0048).** `ReadingTools` is now mounted
  globally and adds settings + reading progress; article pages keep the
  original mobile column below `768px`: a fixed right-edge column with
  目录 / 评论 / 回到顶部. 目录 opens a
  body-portal bottom sheet fed by the same `useArticleToc` hook as the desktop
  rail (h1–h6, active highlight, 「暂无目录」 fallback); 评论 jumps to the
  latest comment, keeping the last bubble above the docked composer (or the
  section header when there are no comments). Article image placeholders
  reserve their real aspect ratio, so the jump target is normally exact; a
  300ms post-scroll correction only runs when an image still lacks a ratio and
  shifts the layout by more than 8px. 回到顶部 appears after 400px and whenever
  the comments are in view. The column rises above the docked composer instead
  of fading out (ADR-0055). The AppBar hosts the shared
  `ThemeToggle`, backed by `theme-store`, so the mobile and desktop toggles
  never diverge.
- **Return to reading position.** The comments jump and the TOC jump share one
  in-memory return point (`window.__maltoseCommentReturn` broadcast through
  `maltose:comment-return-change`, so the two islands cannot drift through
  duplicate module bundles). Comments jumps surface it as a chip inside the
  docked composer — the action row when logged in, beside the login button
  when logged out — which keeps the composer height unchanged and therefore
  does not disturb the jump target. TOC jumps use a fixed pill under the
  AppBar (and add its height to the heading offset). The point clears on
  return, on manual scrolling back within ±80px (after arming past 120px), or
  on navigation; every jump overwrites the previous one.

## Consequences

- One URL serves both surfaces; no redirects, canonical or SEO split. Desktop
  behaviour is unchanged above 768px.
- The splash is static chrome: it must stay a plain Astro element so the
  ClientRouter `astro:after-swap` removal keeps working. Moving it into a React
  island reintroduces the ~80ms SSR flash + hydration mismatch on every tab
  switch. Its backdrop is intentionally dark in both themes (brand screen), so
  it does not follow the page theme.
- The configurable page links require the WordPress theme to be deployed before
  the values can be edited/read; until then `sitePageLinksQuery` fails soft and
  the "我的" page uses the coded defaults.
- `/categories` and `/tags` are Astro routes, not WP pages: creating WP pages
  with the same slugs would be shadowed by the static routes.
- `/me` auth is fetched on the client, so the card shows a skeleton until
  `/api/auth/me` answers — this is intentional (single source of truth,
  includes the ghost-login guard). The site identity/stats are SSR props.
- Mobile pages still ship the desktop islands' markup (SSR) but not their
  visible chrome; the feed and archive lists are the same data, so no content
  divergence exists between breakpoints.
- The desktop nav sheet and banner interactions remain desktop-only; the
  reading tools are now global (ADR-0048), so article and non-article pages
  share one toolbar. Future mobile modules should extend
  `MobileChrome`/`MePage` rather than the desktop rails.
- **Comment pagination deferred.** The article/page comment queries still fetch
  only the earliest 100 comments (`comments(first: 100, where: { order: ASC })`
  in `src/api/api.ts`), so threads beyond 100 miss the newest replies. See
  `TODO(comment-pagination)` in `src/api/api.ts`.

## Alternatives considered

- **Separate mobile routes or subdomain** — breaks the single-URL requirement,
  duplicates data fetching and canonical handling.
- **Same-page tabs via React state** — loses deep links, refresh state and SEO;
  rejected during prototype review.
- **`sessionStorage` for the splash** — suppresses the splash on refresh, which
  the owner explicitly wanted to keep.
- **Double rendering both chromes with all page content** — rejected; the
  content tree stays single, only chrome visibility switches.
- **Keeping `/archives/post-tag/`** — verified 404 in production and WP; the
  archive index is built locally instead.
- **Creating WP pages for 分类 / 标签** — they would need manual content and go
  stale as terms change; Astro indexes follow GraphQL automatically.
- **Reusing WP menu labels for 友链 / 关于** — menu labels/order are editorial
  and changing them would silently break the "我的" entries; dedicated options
  keep the semantics stable.
- **Light-theme splash** — the approved prototype's splash is a dark brand
  surface in both themes; following the page theme made it look like a plain
  loading screen.
