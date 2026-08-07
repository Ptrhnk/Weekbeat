# Calendizer — the empty-slot suggester

**Date:** 2026-08-07
**Branch:** `main`
**Status:** approved, ready for plan

A bare click on an empty desktop slot opens an activity suggester anchored at
that slot, with its search field already focused. The list is ranked by when the
activity is usually done, learned from the placements already in the routine —
no new field on `Template`. Typing a name that matches nothing offers to create
it. The phone's existing `SlotSheet` is rebuilt on the same shared component and
inherits all of it.

Decisions were made interactively; this spec records the resolved form only.

---

## 1. What the gestures do

| gesture | behaviour |
| --- | --- |
| click an empty slot | suggester popover opens at that slot, input focused |
| ⌘/Ctrl-click an empty slot | New Activity dialog + sketch — **unchanged** |
| ⌘/Ctrl held | crosshair cursor, `week-grid--creating` — **unchanged** |
| drag an activity from the palette | places it — **unchanged** |
| click while a panel is open or a selection is live | dismisses that, no suggester — **unchanged** |

The dismiss-first rule stays exactly as `App.tsx` implements it today via
`emptyPress`: a click that finds an open editor or a live selection spends
itself closing that, and only a clean click on a placeable slot opens the
suggester.

The toast that read *"Drag and drop an activity from the list — or ⌘-click an
empty slot to create one here"* is removed. Its whole job was to explain a dead
click, and the click is no longer dead.

---

## 2. Inside the suggester

Opens with the search input focused, so the user can type immediately.

- Typing filters by name, case-insensitive.
- `↑` / `↓` move a highlight through the visible rows, including the create row.
  The highlight starts on the first row.
- `Enter` places the highlighted activity at the slot and closes.
- Clicking a row does the same.
- `Esc` or a click outside closes without placing.

While the popover is open the grid draws the target slot as an outline (the
existing `pendingPlacement` sketch), and **the outline's height follows the
highlighted activity's `defaultDurationMin`** — arrowing down the list previews
each block at its real length before anything is written.

**Duration clamp.** A slot near the end of the day may not have room for the
activity's default length. Clamp the placed duration down to what fits, with a
floor of `SLOT` (30m), rather than letting `repo.addInstance` reject the write.
30m always fits: `slotStarts` only emits a start with a full slot left before
the day's end, and `useLasso`'s `slotOf` refuses a cell marked
`day-column__slot--out-of-bounds`. The error paragraph the current `SlotSheet`
renders stays as a last-resort fallback.

**Overlaps place normally.** `canPlace` already permits them — two activities
may share a slot and the grid lanes them side by side. The suggester adds no
overlap check of its own.

**The create row.** Whenever the query is non-empty, the last row is
`+ Create "<query>"`. Choosing it opens `NewTemplateDialog` with the name
pre-filled and `at` set to the slot — the same dialog ⌘-click opens, now
reachable without the modifier. With an empty query there is no create row.

---

## 3. Ranking — `rankForSlot`

New pure function in `src/domain/library.ts`, alongside `byOrder` and
`sortByUsage`.

```ts
rankForSlot(templates: Template[], instances: Instance[], slot: { weekday: Weekday; startMin: Min }): Template[]
```

Preferred start hours are **observed, not declared**. For each template, sum
over its own live instances in the routine:

```
WINDOW = 120  // minutes; past two hours, the time of day says nothing

score(t) = Σ  max(0, 1 - |i.startMin - slot.startMin| / WINDOW)
              × (i.weekday === slot.weekday ? 1.5 : 1)
```

Sort by `score` descending. Ties break on total live instance count descending,
then `name.localeCompare`. Instances with `deletedAt !== null` are skipped, as
`sortByUsage` already does; archived templates are excluded from the list.

An empty routine gives every template a score of 0, so the order degrades
exactly to `sortByUsage` — the same list the phone sheet shows today.

**Filtering with a query.** Match quality outranks affinity: rows whose name
starts with the query come first, then rows that merely contain it, each group
internally ordered by the score above. A single pass, no separate fuzzy matcher.

**Why not a `preferredStartMin` field on `Template`.** It is a second source of
truth for something the instances already record, it needs upkeep per activity,
and it goes stale when the routine changes. If an explicit pin is ever wanted,
it enters as an override inside `rankForSlot` and nothing else moves.

---

## 4. Components

- **`src/domain/library.ts`** — add `rankForSlot`. Pure, no React, unit-tested.
- **`src/ui/suggester/ActivitySuggester.tsx`** — new shared component: the
  input, the ranked list, the create row, the keyboard handling, the write.
  Knows nothing about where it is drawn. Props: `routineId`, `weekday`,
  `startMin`, `templates`, `instances`, `onClose`, `onCreate(name)`, and an
  optional `onHighlightChange(template | null)` so a host can drive the sketch.
- **`src/ui/suggester/SlotPopover.tsx`** — new desktop shell. Anchors off the
  slot element's rect (`[data-testid="day-column-N"] .day-column__slot[data-slot-start="M"]`,
  attributes that already exist), flips left and/or up near the viewport edges,
  and handles click-away plus `Esc`.
- **`src/ui/suggester/SlotSheet.tsx`** — becomes a thin phone shell around
  `ActivitySuggester`, keeping its `.sheet` bottom-sheet CSS in `phone.css`. The
  phone gains the ranking, the create row and the focused input for free.
- **`src/ui/suggester/suggester.css`** — new: the shared list/row/input styling
  and the popover shell. The `.sheet` rules stay where they are.
- **`src/app/store.ts`** — the `editing` union already carries
  `{ kind: 'slot'; weekday; startMin }`; reuse it rather than adding a variant.
  `{ kind: 'new-template' }` gains an optional `name` for the create hand-off.
- **`src/app/App.tsx`** — the bare-click branch of `useLasso` opens
  `{ kind: 'slot', … }` instead of showing the toast; `Overlays` renders
  `SlotPopover` for `editing.kind === 'slot'`; and the `pendingPlacement`
  arrow-key effect gains `if (editing.kind === 'slot') return`.
- **`src/ui/palette/TemplateEditor.tsx`** — `NewTemplateDialog` accepts an
  initial `name`.

**The arrow-key guard matters.** The sketch effect deliberately does *not* bail
when focus is in an input — it `preventDefault`s so the New Activity modal can
be nudged while its name field is focused. Without the guard, arrows inside the
suggester would move the sketch and the list highlight at the same time.

---

## 5. Tests

**Unit — `src/domain/library.test.ts`**

- proximity falls off with distance and hits zero outside the 120m window
- the same weekday outranks an equal-distance instance on another day
- equal scores break on total usage, then alphabetically
- an empty routine returns the same order as `sortByUsage`
- deleted instances and archived templates are ignored
- with a query, prefix matches precede substring matches

**Component — `src/ui/suggester/ActivitySuggester.test.tsx`**

- the input holds focus on mount
- `↑`/`↓` move the highlight; `Enter` writes the instance at the slot
- clicking a row writes the same instance
- the create row appears only with a non-empty query and calls `onCreate`
- a default duration that overruns the day's end is clamped
- `Esc` closes without writing

**E2E — `e2e/empty-slot.spec.ts`, rewritten**

- a bare click opens the popover with the input focused
- typing and pressing `Enter` puts a block on the grid
- ⌘/Ctrl-click still opens New Activity, and the crosshair test survives
- the create row opens the dialog with the name pre-filled
- the two toast tests are deleted

The phone suite (`e2e/phone.spec.ts`) must keep passing unchanged — the sheet's
markup and testids stay put through the refactor.
