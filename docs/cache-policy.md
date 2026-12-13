# HTML cache policy

Public content HTML (post, page, archive, home) can be cached at the CDN edge.
The policy is configured in **Admin → 站点配置 → HTML 缓存策略** and exposed to
Astro as `siteConfig.htmlCache`.

User-specific or noindex pages (`/me`, `/login`, `/search`, 404) are always
`Cache-Control: no-cache, must-revalidate` and ignore this setting.

## Options

### 短 TTL + SWR (default)

```
Cache-Control: public, s-maxage=30, stale-while-revalidate=120
```

- The CDN stores the page for `s-maxage` seconds (default 30, editable 1–3600).
- After it expires, the CDN may serve the stale copy for up to
  `stale-while-revalidate` seconds (default 120, editable 0–86400) while it
  refreshes in the background.
- A post edit becomes visible after roughly `s-maxage` seconds, and at the
  latest after the stale window plus one request.
- Origin load is lowest; this is the recommended default for a public blog.

### no-cache (Argon-style)

```
Cache-Control: no-cache, must-revalidate
```

- The CDN may store the response, but it must revalidate with the origin before
  every use. In EdgeOne this shows up as `eo-cache-status: MISS`, i.e. every
  request reaches Astro.
- There is no HTML CDN acceleration; the origin SSR cost (roughly 300–500 ms
  on this site) is paid per request.
- Choose this when correctness matters more than origin load, or while
  debugging content freshness.

## Important: two cache layers

`no-cache` only removes the **CDN** HTML cache. The Astro origin still has an
in-process LruLink cache:

- `ArticleBundle` has a 60 s TTL and serves stale while revalidating.
- WordPress admin edits do not currently invalidate that origin cache; only
  Astro-side mutations call `deleteByPrefix`.
- Therefore, even with `no-cache`, an edit can take up to the origin TTL plus
  one request to appear. True "edit → next refresh" freshness needs a
  `save_post` invalidation hook (planned follow-up) or strong consistency for
  `ArticleBundle`.

Static assets (`/_astro/*`) are separate: set a long `max-age`/`immutable`
cache at nginx/EdgeOne; the HTML policy does not affect them.

## How to verify

```bash
curl -sSI https://<site>/archives/post-1469.html | grep -iE 'cache-control|eo-cache-status'
```

- `swr`: `Cache-Control: public, s-maxage=30, stale-while-revalidate=120`;
  repeated requests should show `eo-cache-status: HIT` within the TTL.
- `no-cache`: `Cache-Control: no-cache, must-revalidate`;
  `eo-cache-status` should be `MISS` (or a revalidation) on each request.
- After changing the setting, allow up to 60 s for the Astro policy query
  (`HtmlCachePolicy`) to refresh, then purge the EdgeOne cache once.
