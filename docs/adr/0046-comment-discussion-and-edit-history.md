# ADR-0046: Comment Discussion Presentation and Edit History

- Status: Accepted
- Date: 2026-11-22

## Context

The comment UI repeated author name, badges, browser/OS, geography and a
relative timestamp on every bubble, even when the same person posted several
echoes from the same device. The owner asked for a Slack-style discussion:
metadata once per author/device run, only the send time in each bubble, a
floating date indicator, and a wider bubble on phones.

Editing also had no visible trail. The database still carries Argon theme
metadata (`comment_edit_history`, `edited`, `comment_content_source`,
`use_markdown`, `private_mode`, `enable_mailnotice`), but the Astro/WPGraphQL
edit path never maintained it. The owner wants persistent `edited HH:mm`,
viewable/deletable versions (except the first and latest), and both a site-level
default and per-comment author control over whether history is public.

## Decision

### Discussion presentation (desktop + mobile)

- **One grouping key**: consecutive comments are grouped by author identity +
  browser + OS + device + country/province + calendar day. The first message of
  a group shows avatar, author, badges and UA/geo; later messages show only the
  bubble and its time. A changed device/geo or a new day starts a new group.
- **Time inside the bubble**: every bubble shows `HH:mm` bottom-right; the
  section date comes from a sticky pill. Reply/edit/delete actions sit on the
  same row on the left (time + edited stamp on the right; mobile hides action
  labels for edited stamps so the row stays single-line). Same-day edits show
  `edited HH:mm`; cross-day edits add `MM-DD`; cross-year edits add
  `YYYY-MM-DD`.
- **Sticky date sections**: comments are split into calendar-day sections with
  a sticky `今天 / 昨天 / N 天前 / YYYY-MM-DD` pill (relative for the last 6
  days, absolute from 7 days). Desktop sticky within the 600px comment scroll;
  mobile sticky below the AppBar. The paragraph-comment panel uses the same
  sticky pill and mobile offset (its pill is confined to the panel's own day
  section).
- **Sticky composer on phones**: while the comment section intersects the
  viewport, the composer is pinned above the Tabbar (`bottom: tabbar +
  safe-area`), with a spacer so the last comments can scroll clear; it returns
  to the document flow when the section leaves the viewport. Desktop keeps the
  inline form.
- **Same treatment on all three chat surfaces**: footer comment section, reply
  popup, and paragraph-comment panel share the grouping/time logic via
  `CommentDiscussion` (a discussion = one root comment + its replies; not an
  OS thread).
- **One reply-navigation model**: `comment-ui-store` (nanostores) holds two
  independent slices — `commentEditingStore` (edit mutual exclusion) and
  `commentDiscussionStore` (reply stack) — across the two independent Astro
  islands. The initiating surface (footer or paragraph panel) is recorded, and
  only that surface renders the store-driven `ReplyPopupModal`; opening replies
  from the footer or panel starts the root level, clicking the reply-count chip
  inside the modal enters the next level, and the breadcrumb returns to an
  ancestor. Viewer data and action callbacks stay in each surface's
  `CommentUiProvider` (local React context, inherited by the portal) instead of
  global function atoms. Composer replies route back through that context.
- **Bubble width**: desktop keeps the 80% cap; phones use 88% (was 72%).

### Ordering contract

`/api/comments/history` returns versions **newest first** (descending `time`).
WP emits them oldest-first; the bridge normalizes the order so both clients
share one contract.

- The newest entry stores no body — its content is the live comment. Both the
  web dialog and the mini-program substitute `comment.content` for it via the
  shared `resolveHistoryEntries` model (`packages/core/src/comment/history.ts`).
- The oldest entry is the original version. Only the snapshots in between can
  be deleted; the two ends are immutable.
- Both UIs display newest first (current version on top), matching the document
  revision-history convention.

### Edit history data model

- Own comment meta `maltose_comment_edit_history` is the single write source:
  `[{ id, time, content?, initial? }]`. The last entry represents the current
  version and deliberately stores no content — `comment_content` is the live
  body. On the next edit, the previous last entry receives the content it had
  before the edit, then a new content-less entry is appended.
- The original version (`initial: true`) and the current version cannot be
  deleted; middle versions are removed by stable entry `id`. `editedAt` is
  derived from the last entry's `time` (no separate timestamp meta).
- Visibility: site option `maltose_comment_history_public` is the default;
  per-comment `maltose_history_visibility` (`public | private`, absent =
  inherit) is an author-only override. Effective public = explicit override,
  else site default.
- Permissions: public history is readable by everyone; otherwise only the
  author + blog owner/moderator. Deletion (middle versions) and per-comment
  visibility changes are restricted to author + owner/moderator (visibility:
  author only). Author matching uses WP user ID or the comment email against
  the logged-in user's email; owner IDs come from the site config and
  `moderate_comments`.
- **Argon compatibility**: `comment_edit_history` / `edited` remain read-only.
  `editedAt` falls back to Argon's last history time until conversion. The
  first authorized history open (author/moderator) lazily converts Argon's
  `[{content,time,isfirst}]` into our structure and persists it (idempotent);
  public readers only get an in-memory conversion. A future bulk SQL migration
  can be added with the same guard (only rows without the own meta).
- **Edited content snapshots** are raw comment source, rendered with the
  existing `renderCommentMd` + DOMPurify path. The current version reuses the
  already-rendered live comment content.

### APIs

- WPGraphQL: `Comment.editedAt/historyVisibility/historyPublic`,
  `RootQuery.commentEditHistory(commentId)`, and mutations
  `deleteCommentEditHistoryEntry` / `setCommentHistoryVisibility`.
- Astro bridge `/api/comments/history`: GET (list + visibility; public reads
  omit the token) and POST (`delete` / `visibility`; requires `wp_token`).
- `Comment` UI metadata is fetched by a separate fail-soft
  `commentUiMetaQuery(uri)` so an older WordPress theme cannot break article
  rendering; failures degrade to no edited labels, private history and the
  layout still works. The edit-history dialog is opened only when the payload
  has `editedAt` and the viewer may see it.

## Consequences

- Metadata noise drops sharply: a same-device burst renders one header and one
  avatar for the run; each message still exposes its own time.
- The latest history version stores no duplicate body; deleting the latest or
  original is impossible, so history cannot diverge from `comment_content`.
- The feature needs the WordPress theme deploy for edited times, visibility and
  history; until then the frontend fails soft (no edited labels, private
  default). The history API remains unavailable until the theme catches up.
- Argon metadata is never rewritten; switching back to Argon would still show
  its old history, while our own history lives independently.
- History snapshots can grow with repeated edits; there is no cap yet (comments
  are small). Export/cleanup follow DataRegistry (`comment_meta` + options).
- Public history is a site-policy choice plus an author override; readers never
  get delete controls, and anonymous history reads are read-only.

## Alternatives considered

- **Reuse Argon metas as the write source** — `addslashes` JSON and
  `content/time/isfirst` coupling, no stable entry IDs, risky for per-version
  deletion; rejected in favour of own meta + read-only import.
- **Store the latest version's content too** — duplicates the live body and can
  diverge; rejected. The current version is always `comment_content`.
- **Store only `editedAt` and no history** — cannot support viewing/deleting
  versions; rejected.
- **Always-public history** — exposes edited-away PII/old wording; made
  configurable (site default + author override).
- **JS-driven single floating date chip** — extra scroll listeners and harder
  to reuse in the popup/panel; sticky day sections are CSS-only.
- **Same-day-relative labels forever** — “3 个月前” inside a date pill is less
  precise than the absolute date; switch to `YYYY-MM-DD` at 7 days.
