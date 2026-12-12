# ADR-0056: Home Hero Effects Play Once, Then Park

- Status: Accepted
- Date: 2026-12-03

## Context

The homepage banner renders two decorative layers above the fold: a
canvas-based dotted glow (`DottedGlowBackground`, half resolution, 12fps) and
`BackgroundBeams` (24 SVG paths, each with its own infinitely sweeping
`linearGradient`). After the earlier density/resolution pass they still cost
about 11.8% `TaskDuration` while the page sits idle at 1600×900, because both
loops run forever: nothing tells them to stop when the visitor is just reading.

The effects are ambient decoration. They add no information, and a permanently
animating canvas + 24 attribute animations keep the main thread busy on every
idle homepage tab, competing with input latency and battery. Browsers do not
suspend them on a visible tab, and the hero stays mounted (it is only hidden by
the scroll observer once it leaves the viewport).

## Decision

- `HeroAceternityEffects` owns an `active` window (`PLAY_MS = 6000`):
  - plays on mount, whenever the hero re-enters the viewport
    (`IntersectionObserver` on `[data-maltose-home-hero]`) and on
    `pointerenter` over the hero;
  - auto-parks after 6s; every restart clears and re-arms the timer;
  - leaving with the pointer does **not** restart or pause early — the timer
    keeps running;
  - the timer is cleared when the effects are disabled (mobile / reduced
    motion / `data-maltose-home-effects="off"`), when the hero is off-screen,
    or on unmount, so a parked page cannot keep waking up.
- Both layers accept a `paused` prop and keep their last frame instead of
  unmounting (visuals must not go blank):
  - `DottedGlowBackground`: `paused` is handled through a ref so toggling never
    tears the effect down (a teardown clears the canvas). `schedule()`/`loop()`
    bail out while paused; resuming calls `schedule()` again. The existing
    off-screen / hidden-tab / hidden-backdrop pauses stay independent. A resize
    while paused repaints exactly one frame so the canvas is not left blank.
  - `BackgroundBeams`: the gradient sweeps are started imperatively with
    motion's `animate()` instead of declarative `<motion.linearGradient>`. On
    pause they are stopped (`stop()`, not `pause()` — see below), leaving every
    gradient at its current `x1/x2/y1/y2`; on resume the sweeps restart from
    those current values so the fan continues instead of snapping back. Intro
    delays are capped at 4s so all 24 beams are already mid-sweep when the 6s
    window ends.
- The static SVG (base fan path, `strokeOpacity 0.55` paths) is always mounted,
  so the hero keeps its texture while parked.

### Why `stop()` instead of motion `pause()`

`AnimationPlaybackControls.pause()` froze the gradients but kept motion's
frame loop alive at 60fps: parked idle still measured ~4.6% `TaskDuration` with
60 rAF callbacks/s, because animations still waiting on their delay kept the
loop polling. `stop()` drops the loop (0 rAF/s, ~0.7% idle) and leaves the
rendered attributes in place.

## Measurements (CDP `Performance.getMetrics`, 1600×900, Live2D hidden)

| State | TaskDuration (5s idle window) | rAF |
| --- | --- | --- |
| Before (infinite loops) | 11.8% | ~120/s |
| Playing (3s window at 1.5s) | 13–15% | 120/s |
| Parked (5s window at 8s, 3 runs) | **0.55–0.76%** | **0/s** |

The parked canvas keeps its final frame (pixel-identical over time, ~8.9% of
the canvas still inked) and the parked SVG still differs from the
effects-removed page on 1.8% of viewport pixels. `pointerenter` restores
playback for another 6s; a second park follows on schedule.

## Consequences

- The homepage now spends its idle time at roughly the same cost as a page
  without hero effects, while keeping the first 6s of motion and re-triggering
  on interest (pointer enters the hero).
- A visitor who never interacts sees the fan frozen after 6s. The frozen frame
  is a valid animation frame (gradients keep their last pose), but some beams
  can be dim at that instant because a sweep's highlight is a short segment.
- Resuming restarts motion with fresh random durations from the current pose;
  repeated hovers therefore do not replay the exact same choreography.
- `PLAY_MS`, the pause propagation and the delay cap are the tuning knobs if the
  effect should feel longer/shorter later.

## Alternatives considered

- CSS animation + `animation-play-state: paused` — not possible for this effect:
  the animation drives SVG gradient attributes (`x1/x2/y1/y2`), which are not
  CSS-animatable properties.
- Declarative `<motion.linearGradient>` with `pause()` — kept a 60fps frame loop
  alive (see above).
- Unmounting the effects when idle — cheapest, but the hero would lose the
  dotted texture and beam fan entirely (blank banner).
- Pausing only when the tab is hidden or the hero scrolls away — does not help
  the common case of an idle but visible homepage.
- Rendering the beams to a canvas — replaces the crisp SVG look and adds a new
  rendering path for a subtle decoration.
