# ADR-0069: Theme customization (head HTML, footer, modular left sidebar, header nav menu, Customizer preview)

- Status: Accepted (implemented; release 1.4.0)
- Date: 2026-12-18
- Related: ADR-0036 (DataRegistry), ADR-0043 (left rail / announcements),
  ADR-0044 (React admin), ADR-0067 (document slots / signed internal
  transport)

## Context

Three frequently edited parts of the site were hardcoded:

- `MainLayout.astro` had no global head injection point for third-party
  scripts, styles or verification meta tags.
- `SiteFooter.astro` hardcoded the copyright line, badges and ICP number.
- `SidebarLeft.tsx` hardcoded the desktop rail (author card, announcement,
  Tools group, copyright); there was no way to enable/disable or reorder
  modules or add custom HTML modules.

The site is headless: WordPress owns admin and options, Astro renders the
public pages. WordPress Customizer previews normally rely on
`customize-preview` WordPress scripts inside the preview document, which the
Astro front end does not load. Any live preview must therefore work without the
WordPress preview messenger handshake while still using the shared option
storage (React admin and Customizer must edit the same values).

## Decision

### 1. Five options, one sanitizer source

All values live in WordPress options, shared by the React admin REST screen and
the WordPress Customizer:

| option | purpose / default |
| --- | --- |
| `maltose_head_html` | raw HTML injected before `</head>` (default empty) |
| `maltose_footer_copyright` | copyright template, default `© {year} 九仞 版权所有` |
| `maltose_footer_start_year` | start year, default `2016`; `{year}` renders `start–current` (or just current when empty) |
| `maltose_footer_html` | footer custom HTML block; unset returns the existing badge/ICP markup, saving an empty string hides it |
| `maltose_left_sidebar` | JSON `{ modules: [...] }` ordered list of built-ins (`author` / `announcement` / `tools` / `copyright`) and `custom` modules (`id`, `title`, `html`) |
| `maltose_nav_menu` | header navigation choice: `primary` (theme primary location, default), `0` (hidden), or a menu term ID; owned by `MaltoseSiteConfig` and edited from both the React admin and the Customizer top-navigation section |

`MaltoseCustomization` (`wordpress-theme/includes/class-customization.php`) owns
all defaults, sanitizers, GraphQL payloads, Customizer registration and preview
drafts. `maltose_nav_menu` keeps `MaltoseSiteConfig::sanitizeNavMenu()` as its
single sanitizer; the Customizer passes the current menu settings as a preview
snapshot, which is normalized server-side by `MaltoseSiteConfig` before being
stored in a draft transient. Raw HTML is preserved only when the current user
has both
`manage_options` and `unfiltered_html`; otherwise `wp_kses_post()` filters it
and both admin surfaces warn the user. Left-sidebar normalization preserves
module order/disabled state, drops unknown types, enforces unique custom IDs
and re-adds missing built-in modules. No database migration is needed.

### 2. GraphQL and rendering

`MaltoseSiteConfig` gains `customHeadHtml`, `footerCopyright` (rendered
placeholders), `footerHtml` and `leftSidebarModules { id type enabled title html }`.
The Astro layout queries include these fields in the existing layout bundle /
site config / article bundle queries, so no extra request is added.

- `MainLayout.astro` injects `customHeadHtml` before `</head>` and passes
  `footerCopyright` / `footerHtml` to `SiteFooter.astro`.
- `SiteFooter.astro` renders face + optional copyright line + raw HTML block;
  default badge markup moves into the `maltose_footer_html` default option (and
  a fail-soft fallback when the GraphQL fields are absent). Raw HTML has no
  Astro scope attribute, so its default row/links styling uses `:global()`
  selectors keyed by `.maltose-footer-row`.
- `SidebarLeft.tsx` renders desktop rail modules from
  `siteConfig.leftSidebarModules` (falling back to the previous order) and reuses
  the rendered footer copyright for the `copyright` module. The mobile sheet is
  intentionally unchanged (left rail is desktop-only).

### 3. Two admin entry points, shared options

- React admin (`apps/admin`, “外观自定义” / `CustomizationPage`) edits head HTML,
  footer copyright, start year and footer HTML via
  `GET/PUT /wp-json/maltose/v1/customization`. It only links to the WordPress
  Customizer for left-sidebar editing; there is no duplicated React sidebar
  editor.
- WordPress Customizer registers a `Maltose 主题自定义` panel with sections for
  head, footer, left sidebar and top navigation. Standard controls cover
  head/footer and the `maltose_nav_menu` select (`primary` / `0` / menu term ID);
  a custom `MaltoseLeftSidebarControl` plus
  `assets/customizer/customizer-controls.js` renders enable toggles, up/down
  ordering, add/remove and custom title/HTML fields. Settings use
  `transport => postMessage` and save through the same option names/sanitizers.
- The theme registers only the `primary` nav menu location; the unused `footer`
  location is no longer offered in Appearance → Menus. Existing menus and items
  are not deleted.

### 4. Headless Customizer preview draft bridge

Because WordPress Customizer's preview script is not present in Astro, the
standard `previewer.refresh()` handshake cannot be relied on (its new iframe
would stay hidden waiting for `synced`). Instead:

1. On any of the settings changing (head/footer/sidebar, `maltose_nav_menu`, or
   menu settings relevant to the selected/primary menu), the Customizer JS
   debounces (400 ms), collects current control values plus the resolved menu
   snapshot (menu name and items with label/url/position; unsaved menus use
   their negative placeholder IDs), and `POST`s them to
   `/wp-json/maltose/v1/customization/preview` (admin cookie + REST nonce).
   WordPress sanitizes them with the same rules and stores a payload under
   `maltose_customize_preview_<token>` transient for 3600 seconds. Published
   options are untouched. Edits to unrelated menus do not refresh the preview.
2. The bridge reloads the visible preview iframe directly with
   `?maltose_customize_preview=<token>` (plus a timestamp cache-buster),
   preserving the path/query the admin is currently viewing (e.g. an article).
   It falls back to `previewer.previewUrl` when the iframe is not mounted yet.
3. Astro SSR sees the token and calls the internal signed endpoint
   `GET /wp-json/maltose/v1/customization-preview?token=…` (same
   `X-Maltose-Timestamp` / `X-Maltose-Signature` scheme and secret as document
   slots, via `MaltoseDocumentSlots::canRead()`), then overrides the four
   customization fields on `siteConfig` for that response and, when the draft
   carries `navMenu`, overrides `primaryMenu` (`null` hides the header menu).
   An older draft without the `navMenu` key leaves the published menu intact.
   The response is sent with `Cache-Control: private, no-store` and
   `X-Robots-Tag: noindex`; the draft is never cached in Astro and never
   touches published options or menu data.
4. The signed endpoint returns `private, no-store`, and preview token format is
   restricted to `[A-Za-z0-9_-]{16,96}`.

DataRegistry registers the five options as `clean` + `exportable`, and the
preview transient prefix as `clean` + `exportable => false`, so exports/imports
exclude drafts and uninstall/cleanup removes them.

## Consequences / risks

- GraphQL now queries the new fields in core layout queries: release order must
  be WordPress theme first, then Astro web. (The theme change is additive and
  backward compatible for the old front end.)
- Raw head/footer/sidebar HTML is trusted administrator content; capability
  checks gate unfiltered storage, but a compromised admin can still inject
  scripts for all visitors.
- Preview drafts are passwordless in the browsing session: anyone holding the
  random token within the TTL and with the shared secret can read the draft
  endpoint only from Astro; the token is regenerated per Customizer page load,
  so two tabs use separate drafts.
- Preview uses full iframe reloads (debounced) rather than partial DOM patching;
  acceptable as the first step, with the existing SSR event/notification path
  as a future upgrade option.
- The Customizer preview iframe preserves the current path via
  `contentWindow.location` only when same-origin; cross-origin navigation falls
  back to the last known iframe `src` / `previewer.previewUrl`.
- Published option changes may still wait for normal GraphQL/HTML cache TTLs on
  the public site; the Customizer preview bypasses those caches.

## Verification

- `bun run check:php` (37 files), `bun --filter @maltose/web test`,
  `bun --filter @maltose/web build`, `bun run build:admin`.
- Pure PHP harness for sanitizers, JSON normalization, copyright rendering,
  preview draft save/read/delete and atomic admin option validation.
- Real Customizer UI / WP-CLI option + DataRegistry E2E still require syncing
  the theme to production/staging and are tracked as release approval steps.
- Stage 3 (header nav menu preview) was verified in the real production
  Customizer on 2026-12-23 by temporarily uploading the current `develop` Web
  build to the production Web directory (because the customizer preview iframe
  targets the production Web, which was still `v1.5.0` and lacked the
  `navMenu` override); after verifying title/order/hide updates, the production
  Web was restored from backup to `v1.5.0` (`eab1dca`) and verified healthy.
  Production preview will use the stage 3 override automatically after the
  unified release deploys the new Web build.
