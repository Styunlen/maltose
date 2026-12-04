# ADR-0050: Base UI Migration (message menu first)

- Status: Accepted
- Date: 2026-11-25

## Context

The comment UI uses two parallel primitive stacks for overlay/menu components:
`animate-ui/radix/*` (built on the consolidated `radix-ui` package) and
`animate-ui/components/*` (hand-rolled with `motion/react`). The group-chat
work (ADR-0051) needs a message menu — a portal-to-body dropdown with
Escape/arrow-key navigation, `aria-haspopup`/`aria-expanded`, and focus return
to the trigger — opened from both a comment's parent-quote chip and its meta
row "…" button.

`@base-ui/react` (Base UI) is already a dependency and provides a headless,
unstyled `Menu` that implements all of this natively, with the same
shadcn-style data-attribute contract (`data-open`/`data-closed`,
`data-highlighted`, `data-disabled`) the Tailwind tokens already target.

## Decision

- **Adopt Base UI as the target primitive stack** for overlay/menu components.
- **This period migrates only the message menu**: add
  `src/components/animate-ui/base-ui/dropdown-menu.tsx`, a thin wrapper over
  `@base-ui/react`'s `Menu` that mirrors the existing
  `animate-ui/radix/dropdown-menu.tsx` API (`DropdownMenu` / `Trigger` /
  `Content` / `Item` / `Label` / `Separator` / `Group` / `Shortcut`), so call
  sites swap imports without changing JSX shape. It exposes `aria-expanded` via
  an open-state context (Base UI only emits `data-popup-open` on the trigger),
  defaults `modal=false` (matching Radix dropdown behaviour), and portals to
  `document.body`.
- **Everything else stays on Radix for now** and is tracked by a
  `TODO(base-ui-migration)` marker in the new wrapper. Migration order follows
  dependency impact (tooltip, sheet, collapsible, sidebar) rather than a
  big-bang rewrite.
- The message menu is used in `ChatBubble` for: 跳到这条 / 打开父评论 / 打开根
  讨论 / 回复. Parent/root items are disabled when the comment has no
  `parentDatabaseId`.

## Consequences

- One menu component now depends on Base UI; the rest of the primitives keep
  their existing behaviour, so there is no regression surface outside the menu.
- Base UI's `Menu.Trigger` renders a native `<button>` by default; non-button
  triggers (the parent-quote `<span>`) pass `nativeButton={false}`, which adds
  `role="button"`, `tabIndex=0` and Enter/Space activation automatically.
- The `TODO(base-ui-migration)` markers give a grep-able trail for the
  remaining `animate-ui/radix/*` → `animate-ui/base-ui/*` conversion.

## Alternatives considered

- **Hand-roll the menu with `motion/react`** — re-implements focus traps,
  roving tabindex, typeahead and portal positioning; more code to maintain.
  Rejected in favour of a headless library already in the dependency tree.
- **Keep using Radix for the menu** — `radix-ui` already works, but it is the
  stack we plan to retire; introducing a new Radix surface pushes that cost
  forward. Rejected.
- **Migrate every Radix component now** — broad, risky, and out of scope for
  this period; deferred via the TODO markers.
