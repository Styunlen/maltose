# Maltose — Domain Context

Headless WordPress blog built with Astro 7 (SSR, Node adapter) + React + Tailwind v4 + shadcn-style components. Data flows: browser → Astro SSR → `/api/graphql-proxy` (signature-verified) → WPGraphQL on `styunlen.cn`.

## Reading this repo

- **ADRs** live in `docs/adr/` (numbered `0001-…` – `0072-…`). Read the ones touching the area you're working in. The most load-bearing: `0024` (in-process LRU cache / SWR), `0025` (hover link preview), `0026` (site stats dashboard + comment geo), `0030` (mutation auth), `0032` (cache driver), `0033` (CI/CD deploy), `0034` (runtime env), `0035` (friends data cache), `0036` (paragraph comments + image placeholders + theme data management), `0040` (homepage banner scroll model; supersedes the ADR-0038 Welcome Gate paradigm), `0041` (homepage native CSS Scroll Snap; Lenis removed 2026-12-27), `0042` (banner backdrop random image carousel), `0045` (mobile WebApp shell), `0046` (comment discussion presentation + edit history), `0048` (global reading tools), `0050` (Base UI message menu), `0051` (comment group chat + virtualized pagination + block panels), `0052` (SSR performance observability), `0053` (route page bundles + shared client comment refresh), `0054` (mobile comment virtual viewport), `0055` (mobile reading tools offset above the docked composer), `0056` (idle CPU budget: parked hero effects, offscreen shimmer, 30fps Live2D), `0057` (Bun + workspace monorepo direction), `0058` (uni-app mini-program), `0059` (uview-plus), `0060` (shared block model), `0061` (mini-program comment auth), `0062` (mini-program block rendering), `0063` (shared shortcode parser + mini block coverage), `0064` (cross-platform design tokens), `0065` (block coverage, style delivery, alignment, plugin blocks), `0066` (block asset baseline, post delta, transport isolation), `0067` (document slots + content-filter compatibility), `0068` (comment notifications, message center, SSE and unified toast), `0069` (theme customization: head HTML, footer, modular left sidebar and headless Customizer preview bridge), `0070` (seasonal decoration packs), `0071` (UI language), `0072` (moment tags).
- **Glossary** lives in `docs/glossary/` (e.g. `lru-cache.md`, `comment-message.md`, `hydration.md`, `stale-content.md`, `paragraph-comment.md`, `welcome-banner.md`, `block-style-delivery.md`, `comment-notifications.md`).
- **Workspace layout**: `apps/web` (Astro SSR site), `apps/admin` (React/Vite WP admin), `apps/mini-program` (uni-app Vue 3 + WeChat, ADR-0058), `packages/core` (framework-agnostic domain: comment model/grouping, GraphQL comment documents, time/UA/site-config/search), `packages/blocks` (shared WordPress block model/fragments/tree, ADR-0060), `packages/shared` (`cn()` helper), `wordpress-theme/` (PHP, outside JS workspaces). Root scripts use `bun --filter`; each app/package owns its dependencies.
- **Source aliases** (inside `apps/web`): `@/` → `apps/web/src/`, `@api` → `apps/web/src/api`, `@components` → `apps/web/src/components`, `@lib` → `apps/web/src/lib`.

## Core architecture

- **Interface language** (ADR-0071): public UI defaults to Chinese. Explicit
  `?lang=zh|en` overrides a host-only `maltose_lang` preference. Web and React
  admin share the `@maltose/shared` translation runtime, not their dictionaries.
  Request-scoped SSR and browser islands use the same language. WP's own locale,
  saved content, user-defined names and notification templates are independent.
  See `docs/glossary/ui-language.md` for the boundary.

- **Caching**: all GraphQL queries flow through an in-process LRU cache link (`LruLink`, `src/lib/lru-link.ts`) with stale-while-revalidate. Strong-consistency queries (`GetNodeByURI`/`GetPost`) wait for the network; comment mutations invalidate affected cache prefixes (`GetNodeByURI:` / `TimelineStats:` / `HomePosts:` …).
- **WP theme** (`wordpress-theme/`): a "pure function" theme exposing custom GraphQL fields (post views, sticky posts, comment geo `commentGeo`, agent public UA, OTP email, geo stats). IP → geography via offline CIDR tables (`MaltoseIpResolver`); WPGraphQL's native `authorIp` is capability-gated so geo is exposed server-side only.
- **Auth**: Authentik OIDC → WP token (`wp_token` cookie) → `Astro.locals.user` / `wpUserId`. Passwordless OTP + password flows.
- **Comments**: React client components sharing one bubble implementation in `src/components/comment/` (ChatBubble/InlineEditBox/ReplyPopupModal/types). The footer comment section (`CommentSection.tsx`) and the paragraph popup (`ParagraphComments.tsx`) both render chat-bubble UI with Markdown (Cherry editor), reply popups, owner badge (`BLOG_OWNER_USER_IDS`, comma-separated, default `1`), UA/geo chips, and orphan-rebind (author or owner only). `CommentDiscussion` is the shared discussion shell (one root comment plus its replies), and `comment-ui-store` carries the reply stack and edit mutual-exclusion state across the two Astro islands; viewer data/actions stay in each surface's `CommentUiProvider`, and only the initiating surface renders the reply modal. Grouping is by author + device/geo + calendar day: only the first message shows the header, every bubble carries its time, and sticky date pills separate days (ADR-0046). The footer is now an article group chat (ADR-0051): latest 100 comments first, a virtualized bidirectional timeline (`@tanstack/react-virtual`), cursor-window jumps for `#comment-<id>` and parent/root menu actions, a member panel and inline OTP join card, site-configured group-chat copy, and replies that keep their real parent (WP depth is display-only); paragraph panels query their `maltoseBlockClientId` directly and use theme counts, falling back to the footer window before the theme is deployed. The footer, paragraph panel and reply popup all virtualize their lists and share `CommentComposerGate` (closed / inline OTP / composer), with the popup's bubble reply action targeting the popup composer. Comment edit history lives in own comment meta (`maltose_comment_edit_history`; latest version stores no body) with a site-default + author-level visibility policy; Argon's legacy history is read-only and lazily imported. Implemented (ADR-0036): **paragraph comments** anchor comments to blocks via `blockReference` (comment_meta, `{ clientId, snippet }`); `clientId` is stabilized by a theme filter (persisted `attrs.clientId` UUID → content-hash fallback) that also rewrites `parentClientId` so the flattened block tree rebuilds correctly; block-level anchoring covers quote/html/table/code/preformatted.
- **Comment notifications** (ADR-0068, implemented): every comment subscribes its author and the post author to that post (two independent email toggles: reply / new post comment); registered recipients always get an in-site row, email-only guests get mail only and are linked on login. Email is queued on the notification row and coalesced per recipient/post/type in a 5-minute WP-Cron window into one Argon-style HTML mail with a signed one-year unsubscribe link (confirmation page). `/me/notifications` is the message center (read/unread, trash with 7-day sweep), `/me/notification-settings` re-subscribes, `/me` shows the unread badge. WordPress posts signed recipient events to `/api/internal/events` (loopback only); `/api/events/stream` fans them out over SSE with a 30s summary-polling fallback, and the front end raises animate-ui toasts (suppressed inside the message center / bell popover). The admin app shares the same toast manager.
- **Seasonal decorations** (ADR-0070, implemented locally): reusable decoration packs are declared in `packages/core/src/decorations/packs.json` (mirrored to `wordpress-theme/includes/decorations-packs.json`, guarded by a parity test). The schedule engine lives in `packages/core/src/decorations` (timezone/DST, Gregorian/lunar annual, once, every-N-days, priority and display segments). Development and production configs are separate versioned WordPress options (`maltose_decorations_dev` / `maltose_decorations_production`), edited in the React admin "节日装饰" page through admin-only REST and read by Astro through signed endpoints; short-lived preview drafts are bound to one environment and simulate a wall time/pack. The first pack `ice-snow` renders a temporary 晴雪/雪夜 palette, static hand-drawn snowcaps and an opt-in 30fps canvas snowfall; visitor choices (“跟随站点/仅静态/关闭”) persist only for the current display segment and personal colors chosen during the palette apply after the segment ends. Public `/api/decorations/state` (no-store) plus the shared SSE `decorations` channel deliver version updates; boundaries advance locally from the snapshot timeline without polling. Dev Astro polls the dev config every 10s while SSE subscribers exist, while production gets signed WordPress events on save.
- **Theme customization** (ADR-0069, implemented on `feat/theme-customization`): WordPress options `maltose_head_html` (raw HTML before `</head>`), `maltose_footer_copyright` + `maltose_footer_start_year` + `maltose_footer_html` (composable copyright + badge/ICP or custom HTML; empty string hides the HTML block), `maltose_left_sidebar` (ordered JSON list of built-in `author` / `announcement` / `tools` / `copyright` modules plus `custom` title+HTML modules), and `maltose_nav_menu` (`primary` location / `0` hide / menu term ID; shared with the React admin). Both the React admin “外观自定义”“站点配置” pages and WP Customizer (sections for head/footer/left sidebar/top navigation) edit the same options; only the Customizer edits left-sidebar modules, and React admin links there. The theme registers only the `primary` nav menu location. GraphQL exposes `customHeadHtml` / `footerCopyright` / `footerHtml` / `leftSidebarModules` / `navMenu` on `MaltoseSiteConfig`; `SiteFooter` and desktop `SidebarLeft` render them (mobile sheet unchanged, footer/head apply to both desktop and mobile). Customizer live preview posts sanitized drafts (including the selected menu snapshot from `wp.customize` menu settings, with debounce and unrelated-menu filtering) to `maltose_customize_preview_<token>` transients via `/customization/preview`, reloads the preview iframe with the token, and Astro overrides the customization fields plus `primaryMenu` from the signed `/customization-preview` endpoint with `Cache-Control: private, no-store`; old drafts without `navMenu` keep the published menu; drafts are cleaned by DataRegistry but never exported or saved over menu data.
- **Moment detail lightbox**: `MomentDetail.astro` mounts the shared `ArticleImageLightbox`; its body selector includes `article.moment-detail .moment-content`, so moment detail body images (and its comment/paragraph-comment surfaces) share the article/page lightbox behavior; `/moments` list cards stay without a lightbox.
- **Moment tags** (ADR-0072, implemented locally): the `moment` post type owns a dedicated `moment_tag` taxonomy (GraphQL `MomentTag` / `MomentTags`, no WP rewrite routes). Gutenberg taxonomy terms and trailing body hashtags are synchronized without rewriting post content: `MaltoseMomentTags` parses the bottom consecutive `#tag` segment (Unicode letters/numbers/`_`/`-`, ignoring code/link text) and compares content/taxonomy snapshots on save (content wins when both change; panel-only edits are kept). Astro links trailing hashtags inline in cards/detail, appends panel-only tags below content, exposes `/moments/tag/[slug]` and `/moments/tags`, and includes `moment` in site search. Idempotent migration `moment-tags@1` is registered and not run automatically.
- **Interactions, moments & API layering** (implemented; release 1.4.0): reactions live in `maltose_reactions` (post/comment/moment; guest + user actor keys) with unified SSE event fan-out (WordPress → loopback Astro `/api/internal/events` → browser `/api/events/stream`), reaction notification preferences/email aggregation, moments CPT (`moment`, legacy `shuoshuo` migration), custom reaction packs (`maltose_reaction_packs` / `maltose_reaction_emojis`, per-pack `pickerScale` 80–200%, favorites/recent), and a tabbed emoji picker (builtin / custom packs / recent / favorites). Post/moment pages render an inline article-end reactions bar; public reaction summaries for posts, moments and initially rendered comments are fetched during SSR with viewer `reacted` stripped and hydrated client-side. Astro API code is split into `src/api/ssr` (server Apollo), `src/api/web` (`browserClient`), and `src/api/shared` (pure types/helpers), guarded by `api/boundaries.test.ts`.
- **Article page** (`Single.astro`): Long-Document hero, stale-content notice (>90 days), tag chips, copyright card, prev/next nav, author card, comments, related posts. Blocks render via `WordPressBlocks` (React island) keyed by `clientId`; images use `LazyImage` (article, blur-up placeholder) vs vanilla-lazyload `.lazy-img` (cards, spinner).
- **Theme data management** (ADR-0036, implemented): `MaltoseDataRegistry` (`includes/class-data-registry.php`) registers all extra-data keys (medium/cleanup/export) for unified export/import/uninstall. Storage stays in native WP tables; OTP-created users get `maltose_otp_user` marker, reclassified as normal once they set a real password.
- **Pagination**: path-based `/page/N` for home / timeline / archive (SEO-friendly) with `rel="canonical"` (query params stripped).
- **Friends**: Legacy `friends.json` and AstraHub are complementary sources. A site appearing in both sources is one friend link, with AstraHub provenance shown as a badge; health is checked once per merged site.
- **Homepage search**: The primary content area exposes a search entry immediately after the hero and before featured content, linking to the full `/search` experience.

## Homepage introduction

- **Homepage entry sequence**: The first homepage page lands directly on the
  brand banner — no welcome gate, no entry click. Scrolling down dissolves the
  banner into the content shell (`progress = scrollY / innerHeight` drives
  backdrop opacity); scrolling back to the top restores it. On desktop
  (`min-width: 768px`) page 1, native CSS Scroll Snap makes `0` (Hero) and `H`
  (content top) the two rest points; no JS wheel/keyboard interception or
  programmatic page scroll is used, so the browser owns snapping (slow
  scrolling no longer rests mid-Hero; a large wheel may overshoot `H`, and
  deep-content upward momentum may pass into the Hero). Content below `H`
  scrolls freely; mobile `≤767px`, `/page/2+` and browsers without CSS Scroll
  Snap fall back to plain native scrolling (ADR-0041 updates, 2026-12-27).
- **Site-wide scrolling**: all routes use native browser scrolling; Lenis and
  the old manual snap controller were removed site-wide on 2026-12-27.
  Programmatic scrolls, anchors, back-to-top and comment jumps use
  `src/lib/scroll.ts` native `window.scrollTo({ behavior: "smooth" | "auto" })`,
  respecting `prefers-reduced-motion`; ClientRouter navigation temporarily adds
  `html.smooth-scroll` for its scroll-to-top reset. Reading settings no longer
  expose a scroll frame-rate cap (ADR-0041).
- **Banner backdrop carousel**: The fixed backdrop carries a random image
  carousel (runtime `public/banner-urls.json` remote URLs first, bundled
  `src/assets/banner/` placeholders as fallback, shuffled per request, ~5.5s
  per slide, 1.2s crossfade) under a brand-gradient veil; it pauses while
  hidden and stays static under reduced motion (ADR-0042).
- **Full-bleed brand introduction**: The homepage brand introduction is a
  fixed, `aria-hidden` backdrop (`z-index:-1`) carrying the brand gradients
  and effect layer, with the document scrolling over it. Site navigation and
  sidebars begin after the first viewport rather than covering it; other
  routes keep the normal content-shell relationship.
- **Approved visual effects**: Homepage effects are Aceternity components
  installed through the official component registry. Dotted Glow and
  Background Beams are explicitly approved for this site; the site's settings
  can disable them, and reduced-motion preferences take precedence. The
  effect layer mounts at load and unmounts while the banner is scrolled out
  of view.
- **Homepage chrome states**: On the first homepage page, the desktop Header
  remains visible while scrolling. It has a transparent Banner state only at
  zero document scroll over the full viewport introduction. Any positive
  desktop document scroll changes it to a slightly more compact Content state,
  while the Content background tint strengthens progressively through the
  introduction range. The desktop Header is approximately 80px in Banner state
  and 64px in Content state. Content state uses an opaque theme background
  with light blur and no bottom shadow or border. This is a visual state
  change, not a hide-on-scroll interaction.
- **Desktop sidebar behavior**: Both sidebars are one unified fixed-rail model
  on every route (no per-page layout switching). On the first homepage page
  they are hidden over the full-viewport introduction and fade in linearly
  across the last 80px of it, fully visible at the content top; other routes
  show them immediately. The rails sit below the Header and follow its current
  height. Breakpoints:
  <1280 single column; 1280–1535 left rail + content (right rail hidden with
  no gap placeholder, openable as an overlay from the Header toggle);
  ≥1536 both rails. The right rail groups its widgets into collapsible
  sections (ADR-0043).
- **Left rail content**: Powered by `siteConfig.leftSidebarModules` (ADR-0069).
  Built-in modules are the author card (WP blog owner: avatar, display name,
  bio, social links), announcement card (latest announcement; click opens the
  full announcement timeline dialog), Tools group (RSS / about / settings) and
  the shared copyright line; custom title + HTML modules can be added, and
  each module can be enabled/disabled and reordered in WP Customizer →
  主题自定义 → 左侧栏模块. Default order matches the old rail. Navigation lives
  in the Header; the left rail carries no navigation group on desktop (mobile
  sheet keeps it and is not affected by module settings).
- **Announcements**: Managed as the `maltose_announcement` custom post type in
  WordPress — untitled (auto-generated title), publish date / modified date /
  content / sticky flag. The left rail shows the newest (sticky first) one;
  the dialog shows all announcements newest-first as a timeline. The post
  type and its meta are registered in `MaltoseDataRegistry` so the uninstall
  wizard can preview/clean them (ADR-0043).
- **Social links & blog owner**: Configured in WordPress options
  (`maltose_social_links` JSON: label / url / iconType "url"|"iconify" /
  icon; `maltose_owner_user_ids` user IDs) and exposed via
  `RootQuery.siteConfig`; the author card and the comment "blog owner" badge
  share the owner selection. Both options are registered in
  `MaltoseDataRegistry` (ADR-0043).
- **Theme admin app**: A top-level "Maltose" menu in the WordPress admin
  renders a React SPA (independent Vite bundle, committed to
  `wordpress-theme/assets/admin/`). All reads/writes go through the
  `maltose/v1` REST namespace (manage_options + `wp_rest` nonce): settings,
  announcements CRUD, data overview/export/import/cleanup/migration,
  uninstall wizard, orphan-comment overview, migration registry and test-data
  generation. The legacy "设置 → Maltose" pages and their admin_post handlers
  are gone; React admin + REST is the only admin channel. Admin styles use unlayered utilities plus id-scoped
  unlayered form/heading resets so WP core and third-party plugin styles
  (including Tailwind v3 preflights) cannot override them (ADR-0044).
- **Client surfaces**: Desktop and mobile share one URL but are distinct
  surfaces. Below 768px the desktop chrome (header, rails, banner hero) is
  hidden and a persistent WebApp shell renders a fixed AppBar, a four-item
  bottom Tabbar (首页 `/`, 文章 `/archives/`, 搜索 `/search`, 我的 `/me`),
  and a 2s launch Splash that plays only on a full document load (never on
  ClientRouter navigation; click or reduced motion skips it). Tabs are real
  routes; page content is rendered once and only the chrome switches by
  breakpoint. The mobile "我的" surface carries the login/user card, the site
  card and the entry list (时间轴 / 分类 / 标签 / 友链 / 关于 / 设置 / RSS);
  the 分类 and 标签 indexes are Astro pages (`/categories`, `/tags`) linking to
  WordPress term archives, while the 友链 and 关于 targets are admin-configurable
  page URLs with `/warp-gate` and `/me-comments` defaults (ADR-0045). The
  desktop Banner Header behavior applies only to the first homepage page.

## Design system

Mint-green theme (user's final choice): `--primary` / `--ring` = `#00f0a0`, `--accent` = `#90fadc`. Five accent ramps (mint / magenta / violet / coral / amber) drive postcard tag & category chips via a deterministic name→hue hash. Typography: Space Grotesk (display) + Nunito (body) + JetBrains Mono (code). `.dark` is scoped via `:global(.dark)` or `html.dark`; note Astro scoped CSS can't nest `.dark` selectors.

## Deployment

GitHub Actions `Deploy Staging` on `develop` push → rsync to server → `bun install` + pm2 delete/start. Push uses SSH port 443. `docs/blog/` is never committed.
