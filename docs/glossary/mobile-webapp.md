# Mobile WebApp

The same-URL phone surface of the site, enabled below 768px (ADR-0045). It is
not a separate app or build: desktop and mobile share routes, data and one
server render; only the chrome switches by CSS breakpoint.

## Terms

- **App shell** — `MobileChrome`: fixed AppBar + bottom Tabbar + Splash. It is
  a persistent island, so ClientRouter navigation does not remount it.
- **Tabbar** — four real routes: 首页 `/`, 文章 `/archives/`, 搜索 `/search`,
  我的 `/me`. Active state is derived from `pathname`, not local state.
- **Splash** — 2s dark green brand screen shown once per *full document load*
  (including refresh), never on in-app navigation: seal pop, then title /
  slogan / skip staggered fade-up. It is a plain Astro element with an inline
  script; the ClientRouter `astro:after-swap` listener removes the swapped-in
  copy so tabs never replay it. Tapping, Enter/Escape, or reduced motion skips
  it.
- **A-variant feed** — the approved content-first card row: category chip,
  two-line title, two-line excerpt, meta left, 96×76 thumbnail right.
- **Mobile comments** — the article comment section below 768px is
  intentionally de-carded (no outer padding/background/border; inner scroll
  removed) while the header/composer dividers and chat bubbles stay.
- **我的 (Me)** — the account surface: login/user card (fetched from
  `/api/auth/me`), site card (avatar, name, slogan, posts/categories/since),
  and entries: 时间轴 `/timeline`, 分类 `/categories`, 标签 `/tags`, 友链,
  关于, 设置, RSS.
- **Term indexes** — `/categories` renders the full category tree (recursive
  nesting, direct WP post counts, every node kept) and `/tags` renders a chip
  cloud (zero-post tags hidden); both are Astro pages built from
  `termsIndexQuery`, and each term links to its WordPress archive under
  `/archives/post-category/` or `/archives/post-tag/`.
- **Page entries** — the 友链 and 关于 targets are configurable in the custom
  admin (站点配置 → 页面入口, options `maltose_friends_page_url` /
  `maltose_about_page_url`), exposed as `siteConfig.friendsPageUrl` /
  `aboutPageUrl`. Defaults: `/warp-gate` and `/me-comments`; `/me` falls back
  to them when the fields are empty or the theme deploy lags behind.
- **Archive index** — `/archives/`, built from `getTimelineStats()` and grouped
  year → month. It replaces the non-existent WP page `/archives/post-tag/`.
- **Announcement bar** — mobile-only home bar fed by the layout's SSR
  announcement payload; opens a bottom sheet timeline. The desktop rail card
  and centered dialog are unchanged.
