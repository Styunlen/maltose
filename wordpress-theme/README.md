# Maltose WordPress theme

Standalone headless backend theme for the Astro front end.

## What it provides

- GraphQL signature verification and custom fields;
- document slots and front-end head/asset capture endpoints;
- content-filter policy and admin compatibility page;
- block asset resolution and shortcode-only block HTML;
- theme customization options + WordPress Customizer panel (head HTML, footer
  copyright/HTML, modular left sidebar) with tokenized draft preview;
- comment geo/OTP/edit history and the Maltose admin app.

The public front end is Astro. This theme intentionally renders only a minimal
WordPress preview/fallback page; it does not ship the site UI.

## Deploy

Copy the theme into `wp-content/themes/maltose/`:

```bash
rsync -a --delete wordpress-theme/ \
  <user>@<host>:<wordpress-root>/wp-content/themes/maltose/
```

Then activate it:

```bash
wp --path=<wordpress-root> theme activate maltose
```

Do **not** activate this theme while WordPress is still serving the public
front end. The public domain must already be routed to Astro (or the WordPress
front end must be hidden); otherwise visitors will see the minimal fallback
page.

## Verify

- `wp theme list` shows `maltose` active;
- WordPress admin → Maltose page loads and its admin assets return 200;
- GraphQL queries still return menus, featured images and site config;
- `/?maltose_document=<id>` and `/?maltose_document_uri=1` return the signed JSON document slots;
- comments, OTP login and the document-slot endpoints still work.

## Rollback

```bash
wp --path=<wordpress-root> theme activate <previous-theme>
```

Keep the previous theme installed until the Astro front end has been stable.
