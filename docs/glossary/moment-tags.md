# Moment tags

- **Moment tag / 说说标签** — a term in the dedicated `moment_tag` taxonomy on
  the `moment` post type (never `post_tag`). Stored by WordPress, edited from
  the Gutenberg taxonomy panel and rendered as links to `/moments/tag/<slug>`.
- **Trailing hashtag segment / 底部话题段** — the consecutive `#tag` tokens at
  the end of a moment body after ignoring trailing whitespace/empty blocks and
  text inside `pre`, `code`, `a`, `script` or `style`. It is parsed without
  rewriting the body; both the WordPress PHP parser and the Astro TypeScript
  parser follow the same grammar.
- **Sync snapshots / 同步快照** — post meta values storing the last parsed
  content tags and the last taxonomy terms. On save, whichever side changed is
  propagated; if both changed, content tags win; if only the editor panel
  changed, its terms are kept.
- **Tag archive / 标签归档** — `/moments/tag/<slug>` (paginated via `after`) and
  `/moments/tags` for the index. WordPress registers no rewrite/query var for
  the taxonomy; Astro owns the public routes.
