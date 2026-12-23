# ADR-0071: Request-scoped interface language

- Status: Accepted for local implementation, 2026-12-23. Deployment is separate.
- Related: ADR-0044 (React admin), ADR-0067 (document slots), ADR-0069 (Customizer).

## Context

The site serves public HTML through a shared edge cache. A reader can use
English controls around a Chinese article without requesting a different
article. WordPress also hosts the administration UI; changing its global
locale would change other plugins and possibly outgoing mail.

## Decision

1. HTML requests resolve `lang=zh|en`, then the host-only `maltose_lang`
   cookie, then Chinese. Do not infer a preference from browser language.
   Explicit choices persist for one year on this host only. The documented
   English URL has `?lang=en`; switching back removes just that parameter.
   Stay on the same path, preserving filters, pagination and fragment.
2. Set `Astro.locals.lang` and render `zh-CN` or `en` on the document.
   Node request context makes the same choice available to independently
   rendered islands. In the browser their source is the rendered document,
   not a cookie that may have changed in another tab. No shared server-side
   mutable language or post-render text replacement.
3. Keep normal Chinese HTML cache policy. Explicit language requests and
   English redirects are private and not stored; merge `Cookie` into `Vary`.
   Use explicit English internal links. A bare page GET/HEAD with an English
   cookie redirects at the origin before expensive layout work. This does
   not apply to API calls, streams, static files or authentication callbacks.
   Post and moment `.html` paths are pages.
4. Share message interpolation and host-cookie semantics, not the dictionaries.
   Keep Web and React admin messages in their own bundles. Default WP menu
   labels may be translated only when the site route and label both match.
   Names, custom HTML, articles, comments and release-note bodies are content.
5. The React admin switches in place. PHP-rendered theme controls update on
   reload via the `maltose` text domain in wp-admin only. Neither the WP user
   locale nor saved options, API schemas or notification templates change.

## Consequences

English HTML trades shared cache hits for isolation. The origin cannot
redirect a bare URL already served by the edge: before production rollout,
verify that EdgeOne forwards language queries and bypasses cached default
HTML for English cookies. Test cold and warm URLs in both directions.
Do not claim edge isolation from local tests alone. No migration is needed;
the previous version ignores the preference cookie.
