# ADR-0051: Comment Group Chat, Virtualized Pagination and Block-Scoped Panels

- Status: Accepted
- Date: 2026-11-25

## Context

The footer comment section still rendered every comment in one flat DOM list and
the GraphQL query only asked for the first 100 comments in ascending order
(`TODO(comment-pagination)`). Two consequences:

- Once a post passed 100 comments, new messages were invisible: the oldest page
  won, the newest comments never loaded.
- Even with the right window, thousands of bubbles in the DOM cost layout and
  memory, and deep links to an old comment (or "open parent/root" from the
  message menu) could not be resolved when the target was outside the window.

The owner also wanted the comment area to read as an article group chat:
configurable title / OTP subcopy / join label, a member panel, an inline email
OTP join card, and a first-message-only "你已加入群聊" line.

Paragraph comment panels had the same completeness problem: they filtered the
footer's loaded window, so a block comment older than that window disappeared
from its own panel.

## Decision

### Latest-page timeline

- Fetch the **newest 100 comments** (`comments(first: 100, where: { order: DESC })`)
  plus `pageInfo`. `endCursor` is the oldest loaded message, `startCursor` the
  newest.
- Deeper history is loaded on demand in both directions:
  - **Older**: `first: 50, after: $endCursor, order: DESC` — the 50 messages
    immediately older than the window.
  - **Newer**: `first: 50, before: $newestCursor, order: ASC` — the 50 messages
    immediately newer than the window.
- `hasOlder` / `hasNewer` come from each page's `hasNextPage`; both directions
  fail independently and each status row has its own retry button.
- **WPGraphQL cursor quirk (verified against production)**: its cursor filters
  compare comment IDs (`after` = older, `before` = newer) while `order` only
  sorts the result. `last: n, before: X` therefore returns the *newest* slice,
  not the slice adjacent to X, and is not used. The ASC + `before` + `first`
  pairing is what yields adjacent newer messages.

### Reply counts and single-level discussion loading

- Opening a discussion never walks the whole descendant tree. It loads the
  target's **direct replies** once
  (`comments(first: 100, where: { parentIn: [$parentId] })`) and caches the
  page cursor per parent; a parent with more than 100 direct replies exposes a
  **加载更多回复** button. Deeper levels repeat the same one-level query.
- The `↳ N` chip reads `Post/Page.commentReplyCounts` (one `GROUP BY
  comment_parent` per post, cached for the request), so it renders even when
  the replies sit outside the loaded timeline window. The client falls back to
  the loaded `children.length` if the theme field is absent.
- The message menu's **打开根讨论** walks ancestors and fetches any missing
  parent by id (bounded depth), so a reply whose root is far behind the current
  window opens its real root instead of itself.
- Loading newer pages keeps the viewport in place; it no longer chases the
  newest page after every append. **回到最新** clears the `#comment-<id>` hash
  so refreshing returns to the live timeline.

### Virtualized row list

- `@tanstack/react-virtual` renders all three comment surfaces: the main
  timeline, the block-scoped paragraph panel and the reply popup. Each comment,
  day separator, join notice and loader is a row; rows are dynamically measured
  because markdown, images and inline edit boxes change height.
- `buildChatSections` still decides day grouping and first-in-group
  avatar/header; `buildCommentChatRows` flattens it into stable-key rows.
- Only the main timeline has bidirectional loaders, status rows and
  return-to-latest. Panel/popup are bounded (100 rows), use their own internal
  scroll containers, and keep the same `ChatMessage`, day rows and sticky-pill
  push behaviour without pagination chrome.

### Jumping, deep links and return-to-latest

- `#comment-<id>` / `#chat-comment-<id>` triggers `jumpToComment`:
  already-loaded rows scroll + highlight; otherwise a cursor window is fetched
  around the target (`first 50 after` + `first 50 before` + `comment(id)`) and
  replaces the list. The list is never paged through to find a target.
- The same window loader backs the message menu's **打开父评论 / 打开根讨论**
  when the parent is not loaded; the popup opens on the merged map.
- **Replies keep their real parent**: the timeline never rewrites a reply's
  parent to enforce `thread_comments_depth`. WordPress treats depth as a
  display concern (`Walker_Comment` flattens past `max_depth`), so storing the
  true parent means raising the option later reveals the original nesting of
  existing replies. The chat timeline is flat. The reply popup renders **one
  level at a time** (the direct replies of the current parent), matching the
  `↳ N` count; deeper levels are entered by clicking a row's chip. An explicit
  **展开全部讨论（M）** action loads the whole subtree of the thread root with a
  BFS loader (parentIn batches, capped) and shows it as a flat list; `M` is the
  server-computed `subtreeCount`. Replying to a child inside the popup pushes
  that child's level so the new reply stays visible.
- A floating **回到最新** chip appears when scrolled away from the bottom. If
  the list already sits on the latest window it only runs a short rAF
  interpolation to the bottom (no refetch); an old cursor window first reloads
  the latest page without the instant `latestToken` jump, then simulates the
  final approach from ~500px above the bottom. ReadingTools' "评论" action
  dispatches `maltose:comment-latest` first, then measures the last visible
  bubble so its landing position matches a hydrated list.
- The quote chip's menu **跳到这条** targets the quoted parent; the bubble
  meta-row menu targets the current comment. Depth/menu semantics stay
  independent of the list's pagination window.

### Shared composer/auth gate

All surfaces with a composer (main timeline, paragraph panel, reply popup) use
`CommentComposerGate`, not per-surface branches. It owns the only state machine:
closed notice, guest OTP card, logged-in `CommentComposer`. Layout variants
change spacing/identity row only. The reply popup gets an inline composer and
its bubble reply action targets that composer without closing the modal; a
post is merged in place and does not force a scroll. OTP success uses a
sessionStorage return target so the panel/popup reopens after the SSR reload.

### Group-chat surfaces

- `GroupChatHeader` shows the configurable title, member/message counts, avatar
  strip and the member-panel trigger; `MemberPanel` is display-only this period
  (no fake presence or levels).
- `CommentAuthCard` embeds the email OTP flow plus the existing password /
  Authentik escape hatch; a successful OTP join reloads the page so the SSR
  comment data, WordPress cookie and viewer identity all agree.
- The first message posted by a viewer shows a local-only "你已加入群聊" row. It
  is never persisted and the member panel does not claim the viewer joined
  before `viewerHasCommented`.
- **Member identity**: registered authors use `User.databaseId`; guest authors
  have no WordPress user id. WPGraphQL's `Commenter.databaseId` resolves to the
  comment id for guests, so comment queries select it only inside
  `... on User { databaseId }`; guests are grouped by email when available and
  otherwise by display name. This keeps one guest's multiple comments as one
  member instead of one member per comment.
- Copy is site-configured in WP: `commentGroupTitle` /
  `commentGroupJoinCopy` / `commentGroupJoinLabel` (`siteConfig`), with the
  defaults 群聊 / 用邮箱验证码加入，和大家一起吐槽这篇 / 加入群聊. The ReadingTools
  entry keeps the label 评论.

### Paragraph comments are block-scoped

- Panels query their block directly (`where: { maltoseBlockClientId: $clientId }`,
  `first: 100, order: ASC`) instead of filtering the footer window. The theme
  maps that where-arg to a `LIKE` on the existing `maltose_block_ref` JSON meta
  (no new meta, no data migration).
- `Post/Page.blockCommentCounts` returns approved counts per `clientId`; the
  panel header uses it when present. If the theme is not deployed yet the
  panel falls back to the shared footer window and local counts.
- Replies created inside a panel reuse the block reference, so the block query
  returns the whole discussion for that paragraph.

### WordPress configuration and migration registry

- Group-chat copy and `threadCommentsDepth` live on `siteConfig`, editable in
  **Maltose → 主题设置 → 评论区**. Depth reads WP core's
  `thread_comments_depth` (default 5) and stays exposed for WP-native
  templates/other clients; the Astro comment UI does not consume it as a
  write-time cap.
- The block filter/counts need **no data migration**; this is recorded in
  `MIGRATIONS.md`. Registered migrations (including `block-client-ids@1`) are
  listed in **迁移与版本** with run status.
- Astro emits `<meta name="robots" content="noindex, nofollow">` for
  `/分页测试`; the WordPress `wp_robots`/sitemap filters only cover WP-native
  templates and simply remain as a fallback.
- The React admin **测试数据** page creates a noindex `/分页测试` page with
  120 or 500 top-level comments and optional 2–5 level nesting (default 5).
  Every 8th top-level comment (plus #5) starts a reply chain; #5 also gets a
  sibling so it has two direct children, and the tail of its chain is the
  newest comment for cross-window parent/root tests. The page can clean before
  generating, and its REST routes require both `manage_options` and a valid
  `wp_rest` nonce. Generation is split into 20-top-level-comment batches so a
  500-comment dataset never sits in one gateway request; cleanup deletes the
  marked comments with chunked SQL and recomputes `comment_count` instead of
  calling `wp_delete_comment` once per row.

## Consequences

- The timeline is complete: newest messages always load first, older pages
  stream in on scroll, and off-window deep links resolve in one round trip.
- DOM size stays bounded; the cost moves to per-row measurement and window
  replacement on jumps.
- Cursor logic is coupled to WPGraphQL's ID-based cursor behaviour. The two
  query shapes above are the contract; a future WPGraphQL upgrade must re-test
  the newer direction before changing `last/before` back.
- Block panels depend on the theme's where-arg; before deployment they degrade
  to the footer window instead of erroring.
- Anonymous commenting remains out of scope: joining means an OTP-verified
  WordPress account, and the member panel is informational only.

## Alternatives considered

- **Page the whole thread with a "load more" button** — simple, but the default
  view would still be the oldest page and the chat metaphor breaks.
- **Use `last/before` for newer messages** — the intended Relay shape, but
  WPGraphQL returns the newest slice instead of the adjacent one; rejected
  after direct production queries.
- **Keep a plain DOM list and rely on CSS `content-visibility`** — cheaper to
  wire, but does not bound node count, and jump/highlight still needs the target
  mounted.
- **Add a `maltose_block_client_id` comment meta with an index** — faster at
  scale, but requires a backfill migration; the existing JSON `LIKE` is enough
  for current block-comment volume and is recorded in `MIGRATIONS.md` as a
  future option.
