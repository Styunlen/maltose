# ADR-0055: Mobile Reading Tools Rise Above the Docked Composer

- Status: Accepted
- Date: 2026-12-02
- Relates to ADR-0045 (mobile shell), ADR-0048 (global reading tools),
  ADR-0054 (mobile comment viewport).

## Context

The mobile reading-tools column (<768px) is fixed to the bottom-right corner,
just above the Tabbar. While the comment section is on screen, the comment
composer docks in the same area, so ADR-0045 avoided a collision by hiding the
whole column:

```css
body:has(.comments-composer-dock.is-docked) [data-mobile-reading-tools] {
  opacity: 0;
  pointer-events: none;
}
```

That made the column unusable exactly where readers need it most: inside the
comments. 目录, 阅读设置 and 回到顶部 all disappeared as soon as the dock
appeared, and the dock height is not constant — the logged-out join card
measured 237px at 390×844, while the logged-in composer and the reply banner
are shorter or taller depending on content.

## Decision

- **Keep the column visible.** The `:has()` hiding rule is removed; the tools
  stay at `opacity: 1` and remain clickable while the composer is docked.
- **Offset by the real dock height.** `CommentSection` publishes the docked
  composer's `offsetHeight` to `:root` as `--maltose-dock-height`. A
  `ResizeObserver` on the dock follows content-driven height changes and a
  `MutationObserver` (`attributeFilter: ["class"]`) follows the
  `is-docked` toggle; the variable is removed when the dock leaves or the
  section unmounts. The mobile column's inline `bottom` becomes:

  ```css
  calc(4rem + env(safe-area-inset-bottom, 0px) + 1rem + var(--maltose-dock-height, 0px))
  ```

  With the variable unset it keeps the ADR-0045 position. The dock's own
  style, position, width and composer logic are unchanged.

- **Short-screen fallback.** At viewport heights ≤640px, while the composer is
  docked, the mobile reading-progress block is hidden
  (`html:has(.comments-composer-dock.is-docked) .reading-progress--mobile`)
  so the four action buttons still fit above the composer.
- The desktop capsule (`[data-reading-tools]`, ≥768px) is untouched.

## Consequences

- Readers can open the TOC and reading settings, jump back to the top or to
  the latest comment while the composer is docked; the two surfaces never
  overlap, with a 0.65rem visual gap (dock position minus the tools' 1rem
  offset) on top of the measured height.
- The tools column can reach high on tall docks; on 375×667 the progress
  block drops out so the buttons stay fully on screen.
- `--maltose-dock-height` is a document-level variable set by the comment
  island. Any future fixed element above the Tabbar can reuse it, but it is
  owned and cleared by `CommentSection` — writing to it elsewhere would fight
  that effect.
- The offset is measured, not hard-coded, so future composer variants (join
  card, reply banner, editor growth) follow automatically; a hard-coded value
  would break on each one.

## Alternatives considered

- **Keep hiding the column** — simplest, but removes the reading tools inside
  the comments, the exact context where the reader wants them.
- **A fixed offset (e.g. 260px)** — works for the join card, overlaps or
  leaves a hole for the logged-in composer and the reply state; rejected
  because the dock height is content-dependent.
- **Merge the tools into the dock** — the dock belongs to the comment island
  and its height must stay stable for the jump target (ADR-0045); moving four
  buttons inside would change that shape and couple two unrelated surfaces.
