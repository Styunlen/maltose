# ADR-0068: Comment notifications, in-site message center and realtime toasts

- Status: Accepted (implemented on `feat/comment-notifications`, pending release)
- Date: 2026-12-14
- Related: ADR-0044 (React admin), ADR-0045 (me page), ADR-0051 (migrations),
  ADR-0067 (document slots / signed internal transport), ADR-0033 (pm2),
  ADR-0032 (cache driver)

## Context

Comments are the main interaction surface, but the existing stack only relied
on WordPress core:

- `comments_notify = 1` sent the post author a plain-text “new comment” email
  for every approved comment; there was no reply-specific notification.
- Commenters had no way to learn that someone replied to them, no in-site
  message list, and no unsubscribe path (other than turning the global option
  off for everyone).
- The front end had no toast system at all (`AuthErrorToast` was a one-off),
  and the admin had a per-page `setToast` state duplicated across ~8 pages.
- Comments are approved automatically (`comment_moderation = 0`), so a
  notification pipeline can run on `comment_post` without moderator loops, and
  email volume needs coalescing.

## Decision

### 1. Two tables own subscriptions and messages

- `{prefix}maltose_comment_subscriptions` — one row per subscriber × post:
  `subscriber_key` is `u:<user_id>` for registered users or `e:<sha256(email)>`
  for email-only guests, plus independent `email_reply` / `email_post`
  toggles. `UNIQUE (subscriber_key, post_id)`.
- `{prefix}maltose_notifications` — one row per recipient × comment:
  `type` (`reply` / `post`), read/trash timestamps, email queue fields
  (`email_sent_at`, `email_attempts`, `email_eligible`). `UNIQUE
  (subscriber_key, comment_id)` makes repeated approval hooks idempotent.

Both are created by the `comment-notifications` migration (version 2) via
`dbDelta`, and registered in the data registry as `table` entries so the
uninstall wizard can drop them.

### 2. Subscription semantics

- Commenting subscribes the commenter to that post; the post author is
  subscribed automatically when a comment arrives.
- Guests may subscribe with an email only; they receive email but no in-site
  rows. On login (`wp_login`, OTP verify) guest rows are re-keyed to
  `u:<id>` and their queued notifications follow; if the user already has a
  row for that post, the guest row is deleted.
- Recipient rules per comment:
  - parent-comment author gets **one** `reply` notification;
  - other post subscribers get `post`;
  - the actor is never notified (by subscriber key), and a reply recipient is
    excluded from the `post` loop;
  - the post author is a normal subscriber (in-site always, email per toggle).
- In-site delivery is always on for registered users. Email is only sent when
  the per-post/per-type toggle is still on at send time; unsubscribing one type
  never removes the subscription row or the in-site messages.

### 3. Email: one HTML template, coalesced queue

- `MaltoseMailTemplate` renders an inline-CSS card (Argon-inspired layout,
  Maltose mint `#00f0a0` accent); the OTP email now uses the same template.
- Delivery is a WP-Cron queue (`maltose_notification_email_cron`, every
  minute). Unsent eligible rows are grouped by `subscriber_key + post_id +
  type`; once the oldest row is at least 5 minutes old, all pending rows in
  that group are merged into a single email (`《文章》有 N 条新评论` /
  `你在《文章》的评论有了新回复`) and marked sent.
- Failed sends increment `email_attempts`; after 3 failures the rows are
  marked sent (dropped) and logged, so one broken address cannot loop forever.
- The core author email is disabled with `comment_notification_recipients →
  []`; `moderation_notify` stays untouched (admin moderation email still works).

### 4. Unsubscribe is confirmed, signed and expiring

- Email links point to `/unsubscribe?token=…`. The token is
  `base64url(payload).hmac_sha256(payload, maltose_secret_key)`, payload
  `{v, sub, post, type, title, exp}`; TTL is one year.
- The page renders a confirmation button (GET never mutates); the form POST
  goes to `/api/notifications/unsubscribe`, which verifies the token in Astro
  and then calls the signed WP REST route
  (`/wp-json/maltose/v1/notifications/unsubscribe`, same
  `X-Maltose-Timestamp` + `X-Maltose-Signature` scheme as document slots).
- That route flips exactly one toggle (`email_reply` or `email_post`).

### 5. In-site message center

- `/me/notifications`: tabs 全部 / 未读 / 回收站, cursor pagination by id,
  mark read/unread, move to trash, restore, empty trash, mark all read.
  Trashed rows are hard-deleted by a daily cron after 7 days.
- `/me/notification-settings`: per-post email toggles (reply / new comment),
  which doubles as the “resubscribe” path; site messages are unaffected.
- `/me` shows an unread badge on the message-center row. GraphQL adds
  `viewer.maltoseNotifications`, `maltoseNotificationUnreadCount`,
  `maltoseNotificationSubscriptions` and the mark/trash/restore/empty/settings
  mutations; Astro wraps them in `/api/notifications/*` routes.

### 6. Realtime: WordPress → Astro → browser

- WordPress posts `{type, recipients:[{userId, data}]}` to
  `http://127.0.0.1:8080/api/internal/events` (override with
  `MALTOSE_ASTRO_EVENT_URL` or the `maltose_astro_event_url` filter), signed
  with the shared secret.
- Astro accepts it only from loopback **and** with a valid signature; nginx
  additionally denies the public path. The route fans out to in-memory SSE
  subscribers (`GET /api/events/stream`, login required, 25s heartbeat,
  `X-Accel-Buffering: no`).
- The client keeps one EventSource while the tab is visible, closes it on
  hide, refetches the unread summary after every (re)connect, and falls back to
  30-second summary polling when SSE errors. New events raise per-item
  animate-ui toasts (max 3), suppressed inside the message center or while the
  bell popover is open.
- **Limitation:** the event bus is per-process. Production currently runs one
  pm2 worker, so this is correct; if `PM2_INSTANCES` is raised, the bus must be
  moved to Redis pub/sub (the `publish`/`subscribe` interface is already the
  seam). A missed event is still recoverable via the badge summary/polling.

### 7. One toast system

- Web: module-scoped `Toast.createToastManager()` +
  `<ToastProvider>`/`<Toaster>` in `LayoutShell`; `AuthErrorToast` was replaced
  by `AuthToasts` on the same manager. Viewport: top-center, below the mobile
  AppBar (`top-16`) and at `top-4` on desktop.
- Admin: the same animate-ui toast primitives back a global `toast()` API;
  page-level `Toast` state/components were removed.

## Consequences / risks

- Email and in-site delivery diverge by design; users can mute email but keep
  messages. There is no per-message mute.
- The notification table also acts as the email queue, so “sent” is a state on
  the message row. Deleting/emptying trash before the cron runs drops pending
  email for those rows (acceptable: the user no longer wants them).
- Guest email-only rows are invisible in any UI until linked; this is the
  intended parity with historical guest comments.
- Realtime depends on the WP process reaching the Astro loopback port; if Astro
  is down or the port changes without updating the URL, only polling remains.
  The badge summary keeps the feature usable.
- Toast reliability on `/me/notifications` is intentional suppression, not a
  bug.

## Verification

- `bun --filter @maltose/web test` — includes token/HMAC/secret tests for
  unsubscribe and internal event headers.
- `bun --filter @maltose/web build`, `bun --filter @maltose/admin build`,
  `bun run check:php`.
- Manual (staging): comment → reply mail coalescing, guest email-only link,
  unsubscribe confirmation, message-center read/trash/7-day sweep, SSE toast +
  polling fallback, dark mode/mobile /me badge, admin toast on every page.

## Deployment notes

- Apply `deploy/nginx/maltose-locations.conf` on the server (it is a manual
  reference config): `location = /api/internal/events { deny all; }` and the
  unbuffered `/api/events/stream` block. At EdgeOne, add a bypass/“no cache,
  no buffer” rule for `/api/events/stream` if the CDN buffers event streams.
- Run the `comment-notifications@1` migration once (Maltose admin → 数据管理 →
  迁移与版本, or let `init` run it); if WPGraphQL has a persistent schema cache,
  flush it so the new `User` fields/resolvers appear.
- Email delivery uses WP-Cron (`maltose_notification_email_cron`, every
  minute). Ensure `wp-cron.php` is reachable/triggered on the host (WP-Cron
  enabled, or a system cron hitting `/wp-cron.php`).
- WordPress must reach Astro on loopback. Production pm2 listens on
  `127.0.0.1:8080`; on a different port define `MALTOSE_ASTRO_EVENT_URL` in
  `wp-config.php` (or use the `maltose_astro_event_url` filter).
- The shared secret must match in both runtimes: WP option
  `maltose_secret_key` and Astro env `WP_GRAPHQL_SECRET_KEY` (the same pair
  already used by GraphQL/document slots). Unsubscribe tokens and internal
  event signatures both depend on it.

