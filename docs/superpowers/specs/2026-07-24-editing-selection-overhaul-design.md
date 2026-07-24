# Calendizer — editing / selection overhaul

**Date:** 2026-07-24
**Branch:** `feat/calendizer-v1`
**Status:** approved, ready for plan

A batch of UX changes to the desktop planner: richer colours, visible
edit/selection outlines, a stable drop indicator, multi-select group drag,
removal of pinning, autosaving edit panels, and a fix for a false-overlap
rendering bug caused by archived templates.

Decisions were made interactively; this spec records the resolved form only.

---

## 1. Colour palette — drop brown & gray, expand

`SWATCHES` in `TemplateEditor.tsx` currently includes `#78350F` (brown). Replace
the list with ~21 vibrant hues spanning the wheel, **no brown, no gray**:

```
green    #16A34A   emerald  #10B981   teal     #14B8A6   cyan     #06B6D4
sky      #0EA5E9   blue     #2563EB   indigo   #6366F1   violet   #7C3AED
purple   #9333EA   fuchsia  #D946EF   pink     #EC4899   rose     #F43F5E
red      #DC2626   orange   #F97316   amber    #F59E0B   yellow   #EAB308
lime     #84CC16   lavender #B388FF   coral    #F87171   skylight #38BDF8
mint     #34D399
```

`seed.ts` seeds Breakfast/Lunch/Dinner as brown (`#78350F`). Re-seed them to
non-brown colours so fresh installs never start brown. **Existing DB rows keep
their stored colour** until the user re-picks — no migration.

---

## 2. Edit outline

The store (`app/store.ts`) already holds `editing`. Thread the active id down so
the edited item shows a visible outline:

- `TemplatePalette` derives the editing template id from the store (or via prop)
  and passes an `editing` flag to `TemplateCard` → `template-card--editing`.
- The grid path (`WeekGrid` → `DayColumn` → `InstanceBlock`) receives the
  editing instance id → `instance-block--editing`.

Outline colour is **distinct** from the selection outline (§4) so the two states
never read as the same thing.

---

## 3. Drop indicator — anchor to block top, render on top

Today the landing feedback is the slot cell's `day-column__slot--over`, chosen by
`pointerWithin` (cursor slot). Because the dragged ghost is offset from the
cursor, the highlighted slot is not where the block's top lands → it appears to
jump, and it sits *under* the ghost.

Fix, instance drags only:

- **Custom collision detection** that selects the droppable by the dragged
  block's **top edge** (`event.active.rect.current.translated.top`), choosing the
  slot in the pointer's column whose top is nearest. Landing slot == shown slot,
  and the drop lands where the indicator shows.
- Render a **slot-sized (30-min) rectangle** at that slot as a
  `position: fixed` element with `z-index` above the `DragOverlay`, so it is
  always visible on top of the ghost. Position comes from the chosen droppable's
  rect (`event.over.rect`), tracked in `onDragMove`.

Template (new-placement) drags keep the existing `--over` cell highlight.

---

## 4. Multi-select + group drag

### Selection state
Add to `app/store.ts`:

```ts
selection: string[]          // instance ids
toggleSelect(id): void       // shift-click adds/removes
clearSelection(): void
```

- **Plain click** an instance → open its editor (existing) **and clear
  selection**.
- **Shift-click** an instance → toggle it in `selection`, do **not** open the
  editor. Selected blocks get `instance-block--selected` (distinct outline).
- A small badge — `N selected · Clear` — appears while ≥1 selected, for
  discoverability. `Escape` or a plain click also clears.

### Group drag
- Grabbing a block that is in the selection (with ≥2 selected) drags the **whole
  group**. The grabbed block renders the active ghost; the other selected blocks
  dim in place (`instance-block--moving`). (Single ghost + in-place dim is chosen
  over multi-ghost geometry for robustness.)
- On drop, compute `(Δweekday, Δstart)` from the grabbed block's block-top
  landing (§3) vs its origin, and apply the same delta to **every** selected
  instance.
- New repo function, **atomic / all-or-nothing**:

  ```ts
  moveInstances(ids: string[], deltaWeekday: number, deltaStartMin: number): Promise<void>
  ```

  In one `rw` transaction: for each id compute the new `(weekday, startMin)`,
  validate every placement with `assertPlaceable` (ignoring the whole moving set,
  not just the one id), and if **any** fails — out of bounds, unaligned — throw
  and commit nothing. Selection is preserved on success; the group stays selected
  so it can be nudged again.

- Grabbing a **non-selected** block → normal single-instance drag (and clears
  selection).

---

## 5. Remove pinning

- `InstanceBlock`: remove the lock button, remove `disabled: instance.pinned`
  from `useDraggable`, always render the resize handles.
- `InstancePopover`: remove the Pin/Unpin button.
- `repo.moveInstance` / `repo.reshapeInstance`: remove the
  `if (instance.pinned) throw` guards.
- The `pinned` field **stays** in the `Instance` type and DB (sync-model compat);
  it is simply unused by the UI. `repo.setPinned` may remain (dead) or be removed
  — remove if nothing references it after the UI change.

---

## 6. Autosaving edit panels

Both panels share a header row: **`[icon preview] [name input]`** — the icon is
rendered to the left of the name; there is **no text input for the icon**.

Closing: a `pointerdown` **outside** the panel that is **not** on another
editable item (card/block) closes the panel. Clicking **another** card/block
**switches** the panel to that item (the store's single `editing` slot is
replaced). Editable targets are marked (e.g. `data-editable`) so the
click-away handler can distinguish them.

Both panels also carry a single **`×` close control at the top-right** — an icon
button, not a labelled "Close"/"Cancel" button. The old labelled close/cancel
buttons are removed.

### Template panel (`TemplateEditor`)
- **Name** — save on the name input's `blur` (`updateTemplate({ name })`).
- **Icon** — `IconChoices`; save on click (`updateTemplate({ icon })`).
- **Colour** — swatches; save on click (`updateTemplate({ color })`).
- **Duration** — the ±30m controls change **local** state only. The existing
  propagation prompt (all / unmodified / template-only) fires **on panel
  blur/close** if the duration changed — **not** per click. Switching away from a
  template with a dirty duration triggers the prompt first; once resolved
  (`changeTemplateDuration`), the pending navigation (close, or open the newly
  clicked item) completes. Track the pending action so the prompt can resume it.
- Archive / Delete actions remain. No explicit Save button (autosave). Closing is
  the `×` top-right control (no labelled Cancel button).

### Instance panel (`InstancePopover`)
Instances have **no own** name/icon/color — those belong to the template — so the
instance panel does **not** edit identity. On desktop an instance is fully
editable by dragging (move) and by its resize handles (duration), so the panel
is stripped to essentials — a lightweight info + destructive-action popover.

- Header: `[icon] name` rendered **read-only** (from the template), with the
  `×` close control at the top-right.
- Meta: weekday + time range (read-only).
- **Remove** — the former "Delete" action, **renamed to "Remove"** (an instance is
  cheap to re-place, so the softer word fits). Calls `deleteInstance`.
- **Reset duration** — kept when `customDuration` (a template-default restore is
  not reachable by dragging).
- **Removed from the panel:** the duration ±30m controls, the day `select`,
  Earlier / Later, Pin/Unpin, and the labelled Close button.
- Blur closes; the `×` also closes.

**Phone note:** `InstancePopover` is shared with the phone layout, which has no
drag. Removing the move/duration controls leaves the phone without a move path.
Phone rework is deferred (§Out of scope); the phone will get its own move UI in
that later track. For this change the desktop panel is the target.

---

## 7. False-overlap bug (archived templates)

**Symptom:** a lone instance renders at half width and shifted, as if overlapped,
when nothing overlaps it (observed: Tuesday 13:00 Lunch).

**Root cause:** archiving a template sets `archived: true` but does **not** delete
its placed instances (only `deleteTemplate` cascades). `useRoutineData` filters
`!t.archived` and feeds that same list to the grid's `templatesById`. So a live
instance whose template is archived:
1. is still counted by `assignLanes` (it filters only `deletedAt`) → reserves a
   lane, and
2. has no entry in `templatesById` → `DayColumn` renders `null`.

An invisible ghost holds a lane; the real block shrinks and shifts.

**Fix:** the **grid** must see all non-deleted templates, including archived —
placed events of an archived template are still real scheduled events and should
render. Keep the **palette** filtering `archived` for its own list.

- `useRoutineData`: return **all** `deletedAt === null` templates (drop the
  `!archived` filter from the grid-facing list), or expose a second
  archived-inclusive list for the grid.
- `TemplatePalette`: filter `archived` out of what it displays (it already has a
  separate archived query for the "Show archived" section).
- Net: `templatesById` always resolves a placed instance's template, so no lane
  is ever reserved for an unrendered block.

---

## 8. Testing

Gate: **`npx vitest run && npm run typecheck`**, both green (jsdom cannot drive
pointer-capture, so drag/resize interactions stay e2e/Playwright).

- **Delete** pin-related tests.
- **Rewrite** popover/editor tests for autosave (name-on-blur, icon/colour-on-click,
  instance panel stripped to header + Remove + Reset), blur-to-close, and
  switch-on-click.
- **New unit tests:**
  - `moveInstances` — happy path (all move), atomic reject (one out of bounds →
    none move), delta math, ignore-whole-set collision.
  - `assignLanes` / grid — an archived-template instance no longer reserves a
    ghost lane once the grid receives archived templates.
  - Store — `toggleSelect` / `clearSelection`, plain-click clears, shift-click
    accumulates.
  - Swatches — new list contains no brown/gray and expected count.
- **e2e (Playwright):** shift-select two blocks → group drag → both move; drop
  indicator anchors to block top; edit panel autosaves and closes on blur.

---

## Out of scope

- Phone-specific rework (SlotSheet etc.) — postponed per prior decision.
- Supabase sync / auth — separate v2 track.
- Multi-ghost group-drag geometry (dim-in-place is the chosen v1).
