# ADR-0061: Mini-program comment auth (email OTP + Bearer)

- Status: Accepted
- Date: 2026-12-08
- Implementation: Phase 5a, `feature/mini-comment-auth`
- Related: ADR-0030 (mutation auth), ADR-0058 (uni-app), ADR-0060 (block model)

## Context

The web app authenticates with HttpOnly cookies (`wp_token`, `wp_refresh`,
`session`). Mini-programs cannot rely on browser cookie jars, and
`/api/comments/create` only read the `wp_token` cookie. The mini-program needs
its own login and a token-based comment path.

WPGraphQL exposes `sendEmailOtp` and `verifyEmailOtp` as public mutations;
`/api/graphql-proxy` already allows them and returns `authToken` +
`refreshToken`. The web wrapper's `email_otp_state` cookie is only a UX guard;
the WP mutation verifies the code itself, so the mini-program can call the
mutations directly through the proxy.

## Decision

- Mini-program login uses **email OTP** for the first phase:
  `sendEmailOtp` → `verifyEmailOtp`, storing `authToken` / `refreshToken` in
  `uni.setStorageSync`. `refreshToken` mutation handles silent renewal.
- `/api/comments/create` accepts either `Authorization: Bearer <wp_token>` or
  the existing `wp_token` cookie via a shared request-token helper; web
  behavior is unchanged.
- Replies (`parent`), edit, delete and edit-history now work from the
  mini-program: `/api/comments/create|update|delete|history` all accept the
  same `Authorization: Bearer <wp_token>` through the shared request-token
  helper, so web cookies and mini-program tokens stay interchangeable.
  Ownership (`author.node.databaseId`) decides which actions the UI offers; the
  server still re-checks it, and history visibility is server-decided.
- Rich text is Markdown, not WYSIWYG: a toolbar inserts Markdown and a preview
  toggle reuses `renderCommentMd`. Images are Markdown URLs only — there is no
  upload endpoint on the web side either, so no storage was invented.
- Mentions match the web implementation: the reply quote renders `@author` and
  scrolls to the parent comment; there is no autocomplete or notification
  chain.
- Paragraph anchors (`blockReference`) and WeChat login remain deferred.
- Tokens are treated as credentials: no logging, no display, cleared on logout.
- A dev-only CORS layer answers `localhost` / `127.0.0.1` and
  `servicewechat.com` origins for `/api/*`: WeChat DevTools runs its request
  context on `https://servicewechat.com` (newer tools) or
  `http://127.0.0.1:<random>` (older tools) and enforces both Astro's dev
  sec-fetch guard and Vite's CORS preflight. Native mini-programs send no
  `Origin` and production excludes these hosts from `security.allowedDomains`.

## Consequences

- The mini-program no longer depends on browser cookies for comment posting.
- Bearer support is limited to the comment create route for now; future
  edit/delete/history routes can adopt the same helper.
- OTP delivery and rate limits depend on the WP mail plugin and the proxy's
  per-IP throttle; staging/production must verify with a real mailbox.
- WeChat login would need an additional identity binding and AppID setup; it
  is not a prerequisite for email OTP comments.
