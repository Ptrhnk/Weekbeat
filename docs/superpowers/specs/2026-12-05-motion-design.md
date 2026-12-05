# Motion: panels, the board and the activity column

## Why

Nothing in the planner moves. A session's panel appears in one frame, the
larger view and the activity settings replace it in one frame, a dragged block
jumps a whole slot at a time, and the activity column snaps between its widths.
In the user's words: "There's no animation so there's nothing better or worse,
it's just not natural." The goal is a natural, physical feel: things grow out of
where they come from, travel to where they go, and settle.

A throwaway prototype (outside the repo) settled the feel with the user: what
moves, how, the spring, and the glitches to avoid. This document records it.

## Goals

- Opening a session grows its panel out of the block; closing shrinks it back
  into the block. The same for an activity's settings and its card in the list.
- Changing the panel's look (larger view, smaller view, edit activity, discard,
  switching to another session) reshapes the panel in place.
- Moves on the board glide: arrow keys, undo and redo, Cmd+D, delete, Repeat
  every day, lanes reflowing.
- A dragged block follows the pointer freely and glides into its slot when let
  go. A resized edge follows the pointer and settles when let go.
- The activity column animates between full, rail and hidden; the week widens
  and narrows with it.
- With Reduce motion on, or where the browser lacks View Transitions, everything
  is instant, as today.

## Non-goals

- Reversing a morph mid-move. Closing a panel that is still opening finishes
  the open at once, then closes. Accepted as the cost of the approach.
- Gestures (flicking a panel away).

## Anti-goals

From the prototype rounds, things the user rejected or reported:

- Anything drawn under or around a dragged block: no ghost, no landing outline,
  no shadow, nothing dimmed.
- Corners that jump at either end of a morph.
- An outline that loses a side, or blinks, during a morph.
- Text blown up or stretched by the zoom; two copies of one icon at different
  sizes.
- A lazy feel. The first spring the user tried (tension 320) was too slow.

## Approaches

- **Browser View Transitions, with the spring baked into CSS curves (picked).**
  `document.startViewTransition` around a `flushSync` state update; the browser
  morphs between snapshots of the old and new DOM. The spring the user tuned
  becomes a CSS `linear()` easing, so the app moves exactly as the prototype
  did. No new dependency. The panel lives in a portal and the block in the
  grid; snapshots do not care. Costs: a running morph cannot reverse, and only
  one View Transition runs at a time.
- Motion (framer-motion) with a shared `layoutId`. Real springs that can
  reverse mid-move, but a new dependency, and it morphs by scaling, so the
  separate handling of names, times and icons below would be redone its way.
- react-spring with a hand-made morph. The same physics, but measuring the
  block, a stand-in and the cross-fade are ours to write and keep. The most
  code.

## Design

### Timing

- Opening and closing a panel use a spring with a little bounce (mass 1):
  - Open: tension 450, friction 26.1. Reaches the panel's size in 134 ms,
    overshoots about 8.6%, settled by 475 ms.
  - Close: tension 387, friction 30.9. Reaches the block in 203 ms, overshoots
    about 1.9%, settled by 401 ms.
  - Each becomes a `linear()` curve: 64 samples of the spring's step response
    `x(t) = 1 − e^(−ζωt)·(cos ω_d t + (ζω/ω_d)·sin ω_d t)`, with ω = √tension,
    ζ = friction / (2ω), ω_d = ω·√(1 − ζ²), taken over t = 6.2 / (ζω) (the
    wobble is then under 0.2%), last sample forced to 1. That time is the
    transition's duration.
- Everything else uses `cubic-bezier(.2, .8, .2, 1)`: reshape 280 ms, switching
  session 180 ms, board glides 200 ms, a dropped or resized block settling
  160 ms, a new block appearing 180 ms. A removed block leaves in 160 ms
  (`ease-in`).

### Opening and closing a panel

- Four parts travel, each with a `view-transition-name`:
  - `panel`: the panel ↔ the block (or the activity's card in the list).
  - `panel-badge`: the icon's `svg` alone, on both ends. The badge's coloured
    square comes and goes with the panel; the block has no square, and pairing
    the square with the bare icon showed two icons at different sizes.
  - `panel-name`: the title's text span ↔ the block's (card's) name.
  - `panel-meta`: the panel's meta line ↔ the block's time line (the card's
    length). Only when both ends have one: blocks of one slot have no time
    line, and the edit look has no meta line of the session's. Without a pair
    it stays in the panel's picture.
- The block lends these names just before its snapshot is taken and takes them
  back right after, so each name is on one element at a time: on open it gives
  them up in the update; on close it takes them in the update.
- The box's picture zooms with the box (`object-fit: cover`, centred at the
  top), so the block's colour grows into the panel and shrinks back. Name and
  meta are drawn at their real size, anchored left (`object-fit: none;
  object-position: left center`), never stretched. Name, meta and badge swap
  early, while the box moves fastest: the old one fades out over the first 30%,
  the new one fades in from 10% to 45%.
- The moving box (`::view-transition-group(panel)`) gets `corner-shape:
  squircle` and `overflow: clip`, and animates on the same spring, with the Web
  Animations API on the pseudo-element once the transition is ready: its corner
  radius (the block's ↔ the panel's), its shadow (none ↔ the panel's), and its
  fill (transparent ↔ the panel's surface; in by 30% on open, held until 70% on
  close). Without this the corners and shadow jumped at both ends.
- No snapshot ever contains an outline. While a transition runs, the block's
  own outline is off; the moving box draws the outline the block will have at
  the end, so it shows on every side the whole way. On open, an outline the
  block had (selected) leaves with the box by 30%, and the editing outline
  appears on the block itself, live, as the panel grows out of it. On close,
  the box arrives with the block's end outline: none, or the dashed selection
  outline if the block is selected.
- When the block is not on screen (scrolled out of view, in the hidden list,
  or the panel opens without one, as after an undo), the panel fades in and
  out in place instead of flying from off-screen. Removing a session from its
  panel fades the panel out in place while the block leaves the board.
- Only the named parts are captured: `:root { view-transition-name: none }` and
  `::view-transition { pointer-events: none }`, so the week stays live and
  clickable under a running transition.
- The blurred backdrop of the modal looks becomes one persistent element in
  App, shown by the existing `panelModal` flag, fading its opacity and blur on
  the panel's timing. Today it mounts and unmounts with the look, so it can
  only appear and vanish. The activity editor uses the same backdrop.

### Reshaping a panel

Larger view, smaller view, edit activity, discard, and switching panels while
one is open: another session, another activity, or a session's panel to an
activity's settings.

- The box keeps the panel's surface, squircle corners and shadow throughout.
- The content appears at its real size (`object-fit: none`, top left), never
  stretched: the old layout is gone by 45%; the new one fades in from 15% to
  the end.
- Badge (the whole badge here), name, note and rail travel as their own parts
  (`panel-badge`, `panel-name`, `panel-note`, `panel-rail`). The rail carries
  the panel's right-hand corners itself (squircle), because it travels outside
  the panel's clip.

### The board

- Blocks glide when they move (FLIP with the Web Animations API, keyed by
  instance id): arrow keys, undo and redo, Cmd+D (the copy slides out of its
  source), Repeat every day (the copies fan out from the source), and lanes
  reflowing when blocks start or stop overlapping. A new glide starts from
  wherever the running one has the block.
- A move to another day remounts the block in another day column, so the first
  position is measured by instance id, not by element.
- Glides follow changes to a session's day, time, length or lane, never layout:
  resizing the window or the activity column, or scrolling the week, must not
  set blocks gliding.
- Delete: the block fades and shrinks to 90% as it leaves. A block that comes
  back (undoing a delete) fades in from 90%.

### Drag and resize

- While dragged, the block (every selected block, in a group drag) follows the
  pointer exactly, not slot by slot, kept inside the week. Nothing under it, no
  shadow. It paints above other days' blocks as it crosses them. Its time line
  shows where it will land.
- Let go, it glides from where it was dropped into its slot (160 ms). The
  glide starts on release, not when the write lands. A cancelled drag glides
  back.
- Resizing: the edge follows the pointer exactly, the time line shows the
  snapped time, and on release the block settles to the slot (160 ms).

### The activity column

- Full (the seam's width, 140 to 420 px), rail (74 px) and hidden animate their
  width on the close spring. The week widens and narrows with it, live.
- Collapsing, the list reflows into the rail: names fade out and cards tighten
  to the rail's padding. Names stay in the DOM for that (today the rail does not
  render them). Expanding is the reverse.
- Hiding, the rail slides out to the left under the column's clip; showing, it
  slides back in. The hidden list stays mounted at zero width with `inert`
  (today it unmounts, which leaves nothing to animate).
- Dragging the seam to resize never animates.

### Reduce motion and fallback

- With `prefers-reduced-motion: reduce` (the existing `useReducedMotion`), or
  without `document.startViewTransition`, every update applies at once: panels
  appear, the board jumps, the column snaps, as today.
- On the phone layout, updates apply directly (the phone is out of scope).
- Unit tests see the instant path: jsdom has neither View Transitions nor
  `Element.animate`.
- Playwright runs with `reducedMotion: 'reduce'`, so the existing tests see
  today's instant UI. A few tests run with motion on (open and close a panel,
  a reshape, a drag, the column) and check the end state and that no
  `view-transition-name` is left behind.

## Left to the builder

Where the code lives and how it is split (a transition helper, the spring
curves, a FLIP helper), how the store's `open` and `close` and the panel's look
changes route through the helper, whether a dragged block moves itself or is
drawn in the drag overlay with the original hidden, and the CSS details.

## Calls made (correct any)

- The phone stays as it is: the session sheet and the phone's activity editor
  do not animate in this round.
- Dragging an activity from the list onto the week keeps its ghost and landing
  outline; only blocks already on the week drag freely.
- Reshaping stays on the smooth curve: an 8% overshoot on a panel nearly as
  wide as the window would look heavy.
- The other dialogs (new activity, routine settings, overview, about, the
  batch panel) do not animate in this round.
- Board glides use FLIP, not View Transitions, so they can run while a panel
  morphs.
- A block's editing outline still shows only while its panel is open, as today:
  after closing, it has no outline unless selected. (The prototype kept the
  block outlined after closing, which is why its close drew an outline.)
- `corner-shape` is Chrome-only; other browsers get round corners, as today.
