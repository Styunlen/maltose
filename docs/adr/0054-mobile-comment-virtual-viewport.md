# ADR-0054: Mobile Comment Viewport Keeps the Virtual List

- Status: Accepted
- Date: 2026-12-02
- Relates to ADR-0045 (mobile shell), ADR-0051 (comment virtualization).

## Context

ADR-0045 removed the footer's 600px inner scroll box below 768px so the page
would scroll naturally:

```css
#comments-section #chat-scroll {
  max-height: none !important;
  overflow: visible !important;
}
```

ADR-0051 then virtualized the footer list. On a page with 757 comments
(`/分页测试`, mobile 390×844) the two decisions combined into a failure:

- `#chat-scroll` had `clientHeight === scrollHeight` (112,617px) and
  `scrollTop === 0`, so TanStack Virtual treated every loaded row as visible
  and rendered all of them (300 nodes after 2s, 757 after 10s).
- `VirtualCommentList` computes `nearTop = scrollTop < 240`; with a
  non-scrollable container this was permanently true. Each completed
  `OlderComments` page re-ran the effect and immediately loaded the next one:
  13 requests of 50 comments until `hasOlder` became false.

## Decision

Restore a bounded scroll container on mobile instead of disabling it:

```css
@media (max-width: 767px) {
  #comments-section #chat-scroll {
    max-height: min(60svh, 600px) !important;
    overflow-y: auto !important;
    overflow-x: hidden !important;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
  }
}
```

- The de-carded mobile look stays (transparent section, no border/padding).
- The virtualizer gets a real viewport again: only rows near the viewport are
  mounted, and `nearTop` only becomes true when the reader scrolls up, so
  older pages load one at a time on demand.
- `overscroll-behavior: contain` prevents the inner scroll from chaining into
  the page at the boundaries.
- Desktop keeps its existing 600px box (the inline style) and behavior.

## Consequences

- Mobile comments now use an inner scroll again. This is the cost of keeping
  virtualization; a page that can hold hundreds of comments cannot render the
  whole history in normal flow without jank.
- `60svh` is the initial responsive cap (≈506px on an 844px viewport),
  leaving room for the section header and composer; adjust the value only if
  small-screen testing shows the composer pushed too far down.
- If nested scrolling proves unacceptable, the alternative is a non-virtual
  mobile mode with an explicit “load earlier” button (not chosen because it
  still grows the DOM with every click and loses the desktop-consistent
  interaction).
