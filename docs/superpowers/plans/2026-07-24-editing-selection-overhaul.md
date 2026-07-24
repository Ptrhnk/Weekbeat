# Editing / Selection Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the editing/selection overhaul — expanded colours, edit/selection outlines, block-top drop indicator, multi-select group drag, pin removal, autosaving panels, and the archived-template false-overlap fix.

**Architecture:** Pure-domain changes (palette list, `moveInstances`, block-top collision) are unit-tested first (TDD). DnD/pointer interactions (group drag, drop indicator wiring, autosave-on-blur) are wired then verified by Playwright e2e, because jsdom cannot drive dnd-kit pointer capture. UI state (selection, editing) lives in the zustand store; reads flow through `useRoutineData`; writes go through the repo.

**Tech Stack:** Vite + React 19 + TypeScript, Dexie (IndexedDB), @dnd-kit/core + /sortable, zustand, Vitest + Testing Library, Playwright.

**Gate (every commit):** `npx vitest run && npm run typecheck` — BOTH green. e2e: `npx playwright test`.

**Spec:** `docs/superpowers/specs/2026-07-24-editing-selection-overhaul-design.md`

---

## File map

- `src/ui/palette/TemplateEditor.tsx` — SWATCHES list; full autosave rewrite (Task 1, 8).
- `src/data/seed.ts` — reseed brown → non-brown (Task 1).
- `src/app/useRoutineData.ts` — grid sees archived templates (Task 2).
- `src/ui/palette/TemplatePalette.tsx` — filter archived from its own list; editing outline (Task 2, 6).
- `src/app/store.ts` — `selection`, `toggleSelect`, `clearSelection` (Task 3).
- `src/data/repo.ts` — `moveInstances`; drop pin guards (Task 4).
- `src/ui/grid/InstanceBlock.tsx` — outlines, shift-select, always-resizable, no pin UI (Task 5).
- `src/ui/grid/WeekGrid.tsx`, `DayColumn.tsx` — thread editing id + selection (Task 6).
- `src/ui/palette/TemplateCard.tsx` — editing outline (Task 6).
- `src/ui/grid/SelectionBadge.tsx` — new, "N selected · Clear" (Task 6).
- `src/ui/grid/grid.css`, `instance.css`, `palette.css`, `src/ui/dnd/dnd.css` — styles (Task 7).
- `src/ui/instance/InstancePopover.tsx` — stripped read-only panel + x-close (Task 9).
- `src/app/App.tsx` (`Overlays`) — click-away + switch wiring (Task 10).
- `src/ui/dnd/collision.ts` — new, `topEdgeCollision` (Task 11).
- `src/ui/dnd/PlannerDnd.tsx` — collision, drop indicator, group drag (Task 11, 12).
- `e2e/*.spec.ts` — group drag, drop indicator, autosave (Task 13).

---

## Task 1: Expand colour palette, drop brown/gray, reseed

**Files:**
- Modify: `src/ui/palette/TemplateEditor.tsx` (SWATCHES)
- Modify: `src/data/seed.ts` (brown colours)
- Test: `src/ui/palette/TemplateEditor.test.tsx` (create if absent)

- [ ] **Step 1: Write the failing test**

Create/append `src/ui/palette/TemplateEditor.test.tsx`:

```tsx
import { describe, expect, it } from 'vitest'
import { SWATCHES } from './TemplateEditor'

describe('SWATCHES', () => {
  it('has no brown or gray tones and offers a broad choice', () => {
    expect(SWATCHES).not.toContain('#78350F') // the old brown
    // No gray: every swatch has meaningful hue spread (max-min channel gap large).
    for (const hex of SWATCHES) {
      const r = parseInt(hex.slice(1, 3), 16)
      const g = parseInt(hex.slice(3, 5), 16)
      const b = parseInt(hex.slice(5, 7), 16)
      const spread = Math.max(r, g, b) - Math.min(r, g, b)
      expect(spread, `${hex} is too gray`).toBeGreaterThan(40)
    }
    expect(SWATCHES.length).toBeGreaterThanOrEqual(20)
    expect(new Set(SWATCHES).size).toBe(SWATCHES.length) // no dupes
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/ui/palette/TemplateEditor.test.tsx`
Expected: FAIL — `SWATCHES` not exported / contains `#78350F`.

- [ ] **Step 3: Export and replace SWATCHES**

In `TemplateEditor.tsx` change `const SWATCHES` to `export const SWATCHES` and replace its value:

```ts
export const SWATCHES = [
  '#16A34A', '#10B981', '#14B8A6', '#06B6D4', '#0EA5E9', '#2563EB',
  '#6366F1', '#7C3AED', '#9333EA', '#D946EF', '#EC4899', '#F43F5E',
  '#DC2626', '#F97316', '#F59E0B', '#EAB308', '#84CC16', '#B388FF',
  '#F87171', '#38BDF8', '#34D399',
]
```

- [ ] **Step 4: Reseed brown**

In `src/data/seed.ts` replace every `'#78350F'` with `'#F97316'` (orange). Run `grep -n "#78350F" src/data/seed.ts` first to see how many; replace all.

- [ ] **Step 5: Run tests to verify pass**

Run: `npx vitest run src/ui/palette/TemplateEditor.test.tsx src/data/seed.test.ts && npm run typecheck`
Expected: PASS. If `seed.test.ts` asserts the old brown hex, update that assertion to `'#F97316'`.

- [ ] **Step 6: Commit**

```bash
git add src/ui/palette/TemplateEditor.tsx src/ui/palette/TemplateEditor.test.tsx src/data/seed.ts src/data/seed.test.ts
git commit -m "feat(palette): expand swatches, drop brown and gray"
```

---

## Task 2: Grid renders archived-template instances (false-overlap fix)

Archived templates are filtered out of the list feeding `templatesById`, so a live instance of an archived template renders as `null` yet still reserves a lane in `assignLanes` — a false overlap. Fix: the grid sees all non-deleted templates; the palette filters archived for its own display.

**Files:**
- Modify: `src/app/useRoutineData.ts`
- Modify: `src/ui/palette/TemplatePalette.tsx`
- Test: `src/ui/grid/WeekGrid.test.tsx`, `src/ui/palette/TemplatePalette.test.tsx`

- [ ] **Step 1: Write the failing grid test**

Append to `src/ui/grid/WeekGrid.test.tsx` (adapt to its existing render helper/seed pattern — it already seeds a routine + templates):

```tsx
it('renders an instance whose template is archived (no ghost lane)', async () => {
  const routine = (await db.routines.toArray())[0]!
  const template = (await db.templates.toArray())[0]!
  await db.templates.update(template.id, { archived: true, updatedAt: 2, dirty: true })
  const inst = {
    id: 'arch-1', routineId: routine.id, templateId: template.id,
    weekday: 1 as const, startMin: 780 as Min, durationMin: 60,
    customDuration: false, pinned: false, updatedAt: 1, deletedAt: null, dirty: true,
  }
  render(
    <WeekGrid routine={routine} templates={await db.templates.toArray()} instances={[inst]} />,
  )
  // The block renders (template resolved) and is full width (lanes === 1).
  const block = await screen.findByTestId('instance-arch-1')
  expect(block.style.width).toBe('100%')
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/ui/grid/WeekGrid.test.tsx`
Expected: FAIL — block not found (template filtered) OR width not 100%.

Note: this test passes `templates` directly to `WeekGrid`, so it already proves the grid renders archived templates when given them. The real fix is ensuring `useRoutineData` *supplies* them. Keep this test (documents grid contract) and add the data-layer fix below.

- [ ] **Step 3: Fix useRoutineData**

In `src/app/useRoutineData.ts`, drop the `!t.archived` filter from the grid-facing list (keep `deletedAt === null`):

```ts
  const templates = useLiveQuery(
    async () =>
      (await db.templates.toArray())
        .filter((t) => t.deletedAt === null)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [],
  )
```

- [ ] **Step 4: Filter archived in the palette**

In `src/ui/palette/TemplatePalette.tsx`, change the `ordered` memo to exclude archived (the palette already has its own `archived` query + "Show archived" section):

```ts
  const ordered = useMemo(() => byOrder(templates.filter((t) => !t.archived)), [templates])
```

- [ ] **Step 5: Write/adjust the palette test**

In `src/ui/palette/TemplatePalette.test.tsx` add:

```tsx
it('hides archived templates from the main list', async () => {
  // render with one archived + one active template, assert archived name is
  // NOT in the palette buttons (it only appears under "Show archived").
  // Follow the file's existing render helper.
})
```

Fill the body using the file's existing render helper and template fixtures.

- [ ] **Step 6: Run + typecheck**

Run: `npx vitest run src/ui/grid/WeekGrid.test.tsx src/ui/palette/TemplatePalette.test.tsx && npm run typecheck`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/app/useRoutineData.ts src/ui/palette/TemplatePalette.tsx src/ui/grid/WeekGrid.test.tsx src/ui/palette/TemplatePalette.test.tsx
git commit -m "fix(grid): render instances of archived templates, no ghost lane"
```

---

## Task 3: Store selection state

**Files:**
- Modify: `src/app/store.ts`
- Test: `src/app/store.test.ts` (create if absent)

- [ ] **Step 1: Write the failing test**

```tsx
import { beforeEach, describe, expect, it } from 'vitest'
import { useUi } from './store'

describe('selection', () => {
  beforeEach(() => useUi.setState({ selection: [], editing: { kind: 'none' } }))

  it('toggles ids and clears', () => {
    useUi.getState().toggleSelect('a')
    useUi.getState().toggleSelect('b')
    expect(useUi.getState().selection).toEqual(['a', 'b'])
    useUi.getState().toggleSelect('a')
    expect(useUi.getState().selection).toEqual(['b'])
    useUi.getState().clearSelection()
    expect(useUi.getState().selection).toEqual([])
  })

  it('opening an editor clears selection', () => {
    useUi.getState().toggleSelect('a')
    useUi.getState().open({ kind: 'instance', instanceId: 'x' })
    expect(useUi.getState().selection).toEqual([])
  })
})
```

- [ ] **Step 2: Run to verify fail**

Run: `npx vitest run src/app/store.test.ts`
Expected: FAIL — `toggleSelect` undefined.

- [ ] **Step 3: Implement**

Replace `store.ts` body:

```ts
import { create } from 'zustand'

type Editing =
  | { kind: 'none' }
  | { kind: 'template'; templateId: string }
  | { kind: 'new-template' }
  | { kind: 'instance'; instanceId: string }
  | { kind: 'slot'; weekday: number; startMin: number }
  | { kind: 'routine-settings' }

type UiState = {
  editing: Editing
  selection: string[]
  open: (editing: Editing) => void
  close: () => void
  toggleSelect: (id: string) => void
  clearSelection: () => void
}

export const useUi = create<UiState>((set) => ({
  editing: { kind: 'none' },
  selection: [],
  // Opening an editor is a single-item interaction; drop any group selection.
  open: (editing) => set({ editing, selection: [] }),
  close: () => set({ editing: { kind: 'none' } }),
  toggleSelect: (id) =>
    set((s) => ({
      selection: s.selection.includes(id)
        ? s.selection.filter((x) => x !== id)
        : [...s.selection, id],
    })),
  clearSelection: () => set({ selection: [] }),
}))
```

- [ ] **Step 4: Run + typecheck**

Run: `npx vitest run src/app/store.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/store.ts src/app/store.test.ts
git commit -m "feat(store): instance multi-selection state"
```

---

## Task 4: `moveInstances` repo function + drop pin move-guards

`canPlace` rejects only for out-of-bounds / unaligned / invalid-duration (overlaps are always allowed), so a group move only needs each new placement to be in-bounds and aligned. All-or-nothing via a single Dexie transaction (a throw rolls it back).

**Files:**
- Modify: `src/data/repo.ts`
- Test: `src/data/repo.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to `src/data/repo.test.ts` (follow its seed/fixture pattern; `WEEKDAYS`/`Min` already imported there):

```ts
describe('moveInstances', () => {
  it('moves every id by the same delta atomically', async () => {
    const r = (await db.routines.toArray())[0]!
    const t = (await db.templates.toArray())[0]!
    const a = await repo.addInstance({ routineId: r.id, templateId: t.id, weekday: 0 as Weekday, startMin: 540 as Min })
    const b = await repo.addInstance({ routineId: r.id, templateId: t.id, weekday: 0 as Weekday, startMin: 600 as Min })
    await repo.moveInstances([a.id, b.id], 0, 60)
    expect((await db.instances.get(a.id))!.startMin).toBe(600)
    expect((await db.instances.get(b.id))!.startMin).toBe(660)
  })

  it('rejects the whole group and moves nothing if one lands out of bounds', async () => {
    const r = (await db.routines.toArray())[0]!
    const t = (await db.templates.toArray())[0]!
    const a = await repo.addInstance({ routineId: r.id, templateId: t.id, weekday: 0 as Weekday, startMin: 540 as Min })
    const b = await repo.addInstance({ routineId: r.id, templateId: t.id, weekday: 0 as Weekday, startMin: 600 as Min })
    await expect(repo.moveInstances([a.id, b.id], 0, -100000)).rejects.toThrow()
    expect((await db.instances.get(a.id))!.startMin).toBe(540) // unchanged
    expect((await db.instances.get(b.id))!.startMin).toBe(600)
  })

  it('rejects a weekday delta that leaves the 0..6 range', async () => {
    const r = (await db.routines.toArray())[0]!
    const t = (await db.templates.toArray())[0]!
    const a = await repo.addInstance({ routineId: r.id, templateId: t.id, weekday: 0 as Weekday, startMin: 540 as Min })
    await expect(repo.moveInstances([a.id], -1, 0)).rejects.toThrow(/weekday/i)
  })
})
```

- [ ] **Step 2: Run to verify fail**

Run: `npx vitest run src/data/repo.test.ts -t moveInstances`
Expected: FAIL — `moveInstances` undefined.

- [ ] **Step 3: Implement moveInstances**

Add to `src/data/repo.ts` (after `moveInstance`):

```ts
/**
 * Move a set of instances by the same (weekday, start) delta, all-or-nothing.
 * Overlaps are legal, so only bounds/alignment are validated. A throw inside the
 * transaction rolls the whole batch back, so partial group moves never persist.
 */
export async function moveInstances(
  ids: string[],
  deltaWeekday: number,
  deltaStartMin: number,
): Promise<void> {
  if (ids.length === 0) return
  await db.transaction('rw', db.routines, db.instances, async () => {
    const moving = await Promise.all(ids.map((id) => requireInstance(id)))
    const routine = await requireRoutine(moving[0]!.routineId)
    const live = await liveInstances(routine.id)
    for (const instance of moving) {
      const weekday = instance.weekday + deltaWeekday
      if (weekday < 0 || weekday > 6) throw new Error('weekday out of range')
      const startMin = (instance.startMin + deltaStartMin) as Min
      assertPlaceable(routine, live, {
        weekday: weekday as Weekday,
        start: startMin,
        duration: instance.durationMin,
        ignoreId: instance.id,
      })
    }
    for (const instance of moving) {
      await db.instances.update(instance.id, touched({
        weekday: (instance.weekday + deltaWeekday) as Weekday,
        startMin: (instance.startMin + deltaStartMin) as Min,
      }))
    }
  })
}
```

- [ ] **Step 4: Drop the pin move-guards**

In `src/data/repo.ts`, remove these two lines (in `moveInstance` and `reshapeInstance`):

```ts
  if (instance.pinned) throw new Error('cannot move a pinned instance; unpin it first')
```
```ts
  if (instance.pinned) throw new Error('cannot resize a pinned instance; unpin it first')
```

Then delete the now-obsolete tests in `repo.test.ts`: `refuses to move a pinned instance` (~line 111) and `refuses to reshape a pinned instance` (~line 150). Keep the `setPinned` describe block and the duplicate-preservation test — `setPinned` stays as a data API.

- [ ] **Step 5: Run + typecheck**

Run: `npx vitest run src/data/repo.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/data/repo.ts src/data/repo.test.ts
git commit -m "feat(repo): moveInstances group move; drop pin move-guards"
```

---

## Task 5: InstanceBlock — outlines, shift-select, always resizable, no pin UI

**Files:**
- Modify: `src/ui/grid/InstanceBlock.tsx`
- Test: `src/ui/grid/InstanceBlock.test.tsx`

- [ ] **Step 1: Write the failing test**

Append to `InstanceBlock.test.tsx`. Extend the `Block` helper to accept the new props (`editing`, `selected`, `moving`, `onSelect`, `onToggleSelect`) and add:

```tsx
import { fireEvent } from '@testing-library/react'
// ...
it('plain click selects, shift-click toggles into the group', () => {
  const onSelect = vi.fn()
  const onToggleSelect = vi.fn()
  render(
    <DndContext>
      <InstanceBlock instance={brusle} template={template}
        bounds={{ start: routine.dayStart, end: routine.dayEnd }} lane={0} lanes={1}
        onSelect={onSelect} onToggleSelect={onToggleSelect} />
    </DndContext>,
  )
  const block = screen.getByTestId(`instance-${brusle.id}`)
  fireEvent.click(block)
  expect(onSelect).toHaveBeenCalledWith(brusle.id)
  fireEvent.click(block, { shiftKey: true })
  expect(onToggleSelect).toHaveBeenCalledWith(brusle.id)
  expect(onSelect).toHaveBeenCalledTimes(1) // shift did NOT open the editor
})

it('applies editing and selected outline classes', () => {
  render(
    <DndContext>
      <InstanceBlock instance={brusle} template={template}
        bounds={{ start: routine.dayStart, end: routine.dayEnd }} lane={0} lanes={1}
        editing selected />
    </DndContext>,
  )
  const block = screen.getByTestId(`instance-${brusle.id}`)
  expect(block.className).toContain('instance-block--editing')
  expect(block.className).toContain('instance-block--selected')
})
```

Add `import { vi } from 'vitest'` if not present.

- [ ] **Step 2: Run to verify fail**

Run: `npx vitest run src/ui/grid/InstanceBlock.test.tsx`
Expected: FAIL — props unknown / classes absent.

- [ ] **Step 3: Rewrite InstanceBlock**

Update `BlockProps` and the component. Key changes: new props `editing?`, `selected?`, `moving?`, `onToggleSelect?`; `useDraggable` no longer `disabled` by pin; class list adds editing/selected/moving; `onClick` branches on `shiftKey`; remove the lock button and the `!instance.pinned` gate on the resize handles (always render them); add `data-editable` for the click-away logic (Task 10).

```tsx
export type BlockProps = {
  instance: Instance
  template: Template
  bounds: Bounds
  lane: number
  lanes: number
  editing?: boolean
  selected?: boolean
  moving?: boolean
  onSelect?: (instanceId: string) => void
  onToggleSelect?: (instanceId: string) => void
}

export function InstanceBlock({
  instance, template, bounds, lane, lanes,
  editing, selected, moving, onSelect, onToggleSelect,
}: BlockProps) {
  const width = 100 / lanes

  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: encodeDrag({ kind: 'instance', instanceId: instance.id }),
    data: {
      label: `${template.icon} ${template.name}`,
      kind: 'instance',
      color: template.color,
      heightPx: heightFor(instance.durationMin),
      icon: template.icon,
      name: template.name,
    },
  })

  // ... preview/resize state and handlers unchanged from the current file ...

  const className = [
    'instance-block',
    lanes > 1 ? 'instance-block--overlapping' : '',
    isDragging ? 'instance-block--dragging' : '',
    editing ? 'instance-block--editing' : '',
    selected ? 'instance-block--selected' : '',
    moving ? 'instance-block--moving' : '',
  ].filter(Boolean).join(' ')

  return (
    <div
      ref={setNodeRef}
      className={className}
      data-instance-id={instance.id}
      data-editable="instance"
      data-testid={`instance-${instance.id}`}
      style={{
        top: `${topFor(bounds, (preview?.startMin ?? instance.startMin) as Min)}px`,
        height: `${heightFor(preview?.durationMin ?? instance.durationMin)}px`,
        left: `${lane * width}%`,
        width: `${width}%`,
        background: template.color,
      }}
      onClick={(event) => {
        if (event.shiftKey) onToggleSelect?.(instance.id)
        else onSelect?.(instance.id)
      }}
      {...listeners}
      {...attributes}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') onSelect?.(instance.id)
      }}
    >
      <span>{template.icon} </span>
      <span>{template.name}</span>
      <div
        className="instance-block__resize instance-block__resize--top"
        data-testid={`resize-top-${instance.id}`}
        aria-label="resize top"
        onPointerDown={beginResize}
        onPointerMove={onTopMove}
        onPointerUp={() => commitResize((p) => repo.reshapeInstance(instance.id, p.startMin as Min, p.durationMin))}
        onPointerCancel={cancelResize}
        onLostPointerCapture={cancelResize}
      />
      <div
        className="instance-block__resize instance-block__resize--bottom"
        data-testid={`resize-${instance.id}`}
        aria-label="resize"
        onPointerDown={beginResize}
        onPointerMove={onBottomMove}
        onPointerUp={() => commitResize((p) => repo.resizeInstance(instance.id, p.durationMin))}
        onPointerCancel={cancelResize}
        onLostPointerCapture={cancelResize}
      />
    </div>
  )
}
```

Keep the existing `preview`, `resizeStart`, `useEffect`, `beginResize`, `onBottomMove`, `onTopMove`, `cancelResize`, `commitResize` bodies exactly as they are now. Remove the `import * as repo` only if unused — it is still used by `commitResize`, so keep it. Remove the lock `<button>` and the `{instance.pinned && ...}` / `{!instance.pinned && ...}` wrappers entirely.

- [ ] **Step 4: Run + typecheck**

Run: `npx vitest run src/ui/grid/InstanceBlock.test.tsx && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ui/grid/InstanceBlock.tsx src/ui/grid/InstanceBlock.test.tsx
git commit -m "feat(instance): edit/select outlines, shift-select, always resizable, no pin"
```

---

## Task 6: Thread editing id + selection; TemplateCard outline; SelectionBadge

**Files:**
- Modify: `src/ui/grid/WeekGrid.tsx`, `src/ui/grid/DayColumn.tsx`
- Modify: `src/ui/palette/TemplateCard.tsx`, `src/ui/palette/TemplatePalette.tsx`
- Create: `src/ui/grid/SelectionBadge.tsx`
- Modify: `src/app/App.tsx`
- Test: `src/ui/grid/WeekGrid.test.tsx`, `src/ui/palette/TemplatePalette.test.tsx`

- [ ] **Step 1: Write the failing WeekGrid test**

Append to `WeekGrid.test.tsx`:

```tsx
it('marks the editing and selected instances', async () => {
  const routine = (await db.routines.toArray())[0]!
  const templates = await db.templates.toArray()
  const inst = { id: 'i1', routineId: routine.id, templateId: templates[0]!.id,
    weekday: 0 as const, startMin: 540 as Min, durationMin: 60,
    customDuration: false, pinned: false, updatedAt: 1, deletedAt: null, dirty: true }
  render(<WeekGrid routine={routine} templates={templates} instances={[inst]}
    editingInstanceId="i1" selection={['i1']} />)
  const block = await screen.findByTestId('instance-i1')
  expect(block.className).toContain('instance-block--editing')
  expect(block.className).toContain('instance-block--selected')
})
```

- [ ] **Step 2: Run to verify fail**

Run: `npx vitest run src/ui/grid/WeekGrid.test.tsx`
Expected: FAIL — props unknown.

- [ ] **Step 3: Thread props through WeekGrid → DayColumn → InstanceBlock**

`WeekGrid.tsx` — add to `WeekGridProps` and pass down:

```ts
export type WeekGridProps = {
  routine: Routine
  templates: Template[]
  instances: Instance[]
  showHalfHourLines?: boolean
  editingInstanceId?: string
  selection?: string[]
  onSelectInstance?: (instanceId: string) => void
  onToggleSelectInstance?: (instanceId: string) => void
}
```

Pass `editingInstanceId`, `selection`, `onSelectInstance`, `onToggleSelectInstance`, and (Task 12) a `movingIds` set to each `DayColumn`.

`DayColumn.tsx` — add the same props to `DayColumnProps` and to the `<InstanceBlock>`:

```tsx
<InstanceBlock
  key={instance.id}
  instance={instance}
  template={template}
  bounds={gridBounds}
  lane={lane}
  lanes={lanes}
  editing={editingInstanceId === instance.id}
  selected={selection?.includes(instance.id)}
  onSelect={onSelectInstance}
  onToggleSelect={onToggleSelectInstance}
/>
```

- [ ] **Step 4: TemplateCard editing outline**

`TemplateCard.tsx` — add `editing?: boolean` prop; add `data-editable="template"`; add class:

```tsx
export type TemplateCardProps = {
  template: Template
  editing?: boolean
  onEdit: (templateId: string) => void
}
// className:
className={`template-card${isDragging ? ' template-card--dragging' : ''}${editing ? ' template-card--editing' : ''}`}
// and add: data-editable="template"
```

`TemplatePalette.tsx` — accept `editingTemplateId?: string`, pass `editing={editingTemplateId === template.id}` to each `TemplateCard`.

- [ ] **Step 5: SelectionBadge**

Create `src/ui/grid/SelectionBadge.tsx`:

```tsx
export function SelectionBadge({ count, onClear }: { count: number; onClear: () => void }) {
  if (count === 0) return null
  return (
    <div className="selection-badge" role="status">
      <span>{count} selected</span>
      <button type="button" onClick={onClear}>Clear</button>
    </div>
  )
}
```

- [ ] **Step 6: Wire App**

In `App.tsx` desktop branch, read `selection`, `toggleSelect`, `clearSelection`, and the editing id from the store; pass to `WeekGrid` and `TemplatePalette`; render `<SelectionBadge count={selection.length} onClear={clearSelection} />` inside `<main>`. Derive `editingInstanceId`/`editingTemplateId` from `editing`:

```tsx
const editing = useUi((s) => s.editing)
const selection = useUi((s) => s.selection)
const toggleSelect = useUi((s) => s.toggleSelect)
const clearSelection = useUi((s) => s.clearSelection)
const editingInstanceId = editing.kind === 'instance' ? editing.instanceId : undefined
const editingTemplateId = editing.kind === 'template' ? editing.templateId : undefined
```

Pass `editingInstanceId`, `selection`, `onSelectInstance={(id) => open({ kind: 'instance', instanceId: id })}`, `onToggleSelectInstance={toggleSelect}` to `WeekGrid`; `editingTemplateId` to `TemplatePalette`. Add an `Escape` key handler on `<main>` (or a `useEffect` keydown listener) that calls `clearSelection()`.

- [ ] **Step 7: Run + typecheck**

Run: `npx vitest run src/ui/grid/WeekGrid.test.tsx src/ui/palette && npm run typecheck`
Expected: PASS. Update any WeekGrid/DayColumn/TemplateCard test call-sites for the new optional props (all optional, so existing calls compile).

- [ ] **Step 8: Commit**

```bash
git add src/ui/grid src/ui/palette src/app/App.tsx
git commit -m "feat(ui): edit/selection outlines wired through grid and palette"
```

---

## Task 7: Styles — outlines, moving, selection badge, drop indicator, panel ×

**Files:**
- Modify: `src/ui/grid/grid.css`, `src/ui/instance/instance.css`, `src/ui/palette/palette.css`
- Create: `src/ui/dnd/dnd.css` (import it in `PlannerDnd.tsx`)

- [ ] **Step 1: Add the styles**

`instance.css` (or grid.css where `.instance-block` lives — check which; add near it):

```css
.instance-block--editing { outline: 3px solid #FFFFFF; outline-offset: -2px; z-index: 3; }
.instance-block--selected { outline: 3px dashed #FACC15; outline-offset: -2px; z-index: 2; }
.instance-block--moving { opacity: 0.45; }
```

`grid.css`:

```css
.selection-badge {
  position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%);
  display: flex; gap: 12px; align-items: center;
  padding: 8px 14px; border-radius: 999px;
  background: #1E293B; color: #F8FAFC; z-index: 10000;
  box-shadow: 0 4px 16px rgba(0,0,0,0.4);
}
.selection-badge button { background: #FACC15; color: #0F172A; border: 0; border-radius: 999px; padding: 4px 12px; cursor: pointer; }
```

`dnd.css` (new):

```css
/* Landing indicator for a dragged instance — a 30-min rectangle anchored to
   where the block's top edge will drop, painted above the drag ghost. */
.drop-indicator {
  position: fixed;
  z-index: 100000;           /* above DragOverlay */
  border: 3px solid #FACC15;
  border-radius: 6px;
  background: rgba(250, 204, 21, 0.15);
  pointer-events: none;
}
```

Card outline in `palette.css`:

```css
.template-card--editing { outline: 3px solid #FFFFFF; outline-offset: -2px; }
```

`.popover__close` (× button) in `instance.css`:

```css
.popover { position: relative; }
.popover__close {
  position: absolute; top: 6px; right: 8px;
  background: transparent; border: 0; color: inherit;
  font-size: 20px; line-height: 1; cursor: pointer; padding: 2px 6px;
}
```

- [ ] **Step 2: Import dnd.css**

In `PlannerDnd.tsx` add `import './dnd.css'`.

- [ ] **Step 3: Verify build**

Run: `npm run typecheck` (CSS is not type-checked; this just confirms nothing broke). Visual verification happens in Task 13 e2e / manual.

- [ ] **Step 4: Commit**

```bash
git add src/ui/grid/grid.css src/ui/instance/instance.css src/ui/palette/palette.css src/ui/dnd/dnd.css src/ui/dnd/PlannerDnd.tsx
git commit -m "style: outlines, selection badge, drop indicator, panel close"
```

---

## Task 8: Autosaving TemplateEditor

Name saves on blur; icon/colour save on click; duration is deferred and, on panel close/switch, prompts (all/unmodified/template-only) only if it changed. Header row = `[icon] [name input]`. × closes.

**Files:**
- Modify: `src/ui/palette/TemplateEditor.tsx`
- Test: `src/ui/palette/TemplateEditor.test.tsx`

- [ ] **Step 1: Write the failing tests**

Append to `TemplateEditor.test.tsx` (follow the file/seed pattern; use `waitFor` for async repo writes — jsdom fires the click before the Dexie write resolves):

```tsx
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
// seed a template `t`, render <TemplateEditor template={t} onClose={vi.fn()} />

it('saves the name on blur', async () => {
  render(<TemplateEditor template={t} onClose={() => {}} />)
  const name = screen.getByLabelText(/name/i)
  fireEvent.change(name, { target: { value: 'Renamed' } })
  fireEvent.blur(name)
  await waitFor(async () => expect((await db.templates.get(t.id))!.name).toBe('Renamed'))
})

it('saves the colour on swatch click', async () => {
  render(<TemplateEditor template={t} onClose={() => {}} />)
  fireEvent.click(screen.getByLabelText('colour #2563EB'))
  await waitFor(async () => expect((await db.templates.get(t.id))!.color).toBe('#2563EB'))
})

it('prompts for duration propagation only on close', async () => {
  const onClose = vi.fn()
  render(<TemplateEditor template={t} onClose={onClose} />)
  fireEvent.click(screen.getByText('+30m'))
  expect(screen.queryByText(/Apply the new duration/i)).toBeNull() // not yet
  fireEvent.click(screen.getByLabelText(/close/i))                  // × triggers it
  expect(await screen.findByText(/Apply the new duration/i)).toBeTruthy()
})
```

- [ ] **Step 2: Run to verify fail**

Run: `npx vitest run src/ui/palette/TemplateEditor.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Rewrite the editor**

Replace the `TemplateEditor` component (keep `IconChoices`, `SWATCHES`, `ICON_CHOICES`, `NewTemplateDialog`, exports). The `prompting` view is reused; the difference is what triggers it. `requestClose` is the single close path: if duration changed, prompt (deferring the real close); else save nothing extra and close.

```tsx
export function TemplateEditor({ template, onClose }: TemplateEditorProps) {
  const [name, setName] = useState(template.name)
  const [icon, setIcon] = useState(template.icon)
  const [color, setColor] = useState(template.color)
  const [duration, setDuration] = useState(template.defaultDurationMin)
  const [prompting, setPrompting] = useState(false)
  const panelDrag = usePanelDrag()

  const placed = useLiveQuery(
    async () => (await db.instances.where('templateId').equals(template.id).toArray())
      .filter((i) => i.deletedAt === null),
    [template.id],
  ) ?? []
  const allCount = affectedInstances(placed, template.id, 'all').length
  const unmodifiedCount = affectedInstances(placed, template.id, 'unmodified').length

  // Duration is deferred: the prompt (below) is the only place it is applied.
  function requestClose() {
    if (duration !== template.defaultDurationMin) { setPrompting(true); return }
    onClose()
  }

  async function applyDuration(mode: PropagationMode) {
    const { clamped } = await repo.changeTemplateDuration(template.id, duration, mode)
    if (clamped.length > 0) window.alert(`${clamped.length} instance(s) were shortened to fit their day.`)
    setPrompting(false)
    onClose()
  }

  if (prompting) {
    return (/* the existing prompting <div> unchanged */)
  }

  return (
    <div className="popover" role="dialog" aria-label="Edit template"
      onPointerDown={panelDrag.onPointerDown} style={panelDrag.style} data-editable="panel">
      <button type="button" className="popover__close" aria-label="close" onClick={requestClose}>×</button>

      <label className="editor__field editor__identity">
        <span className="editor__icon-preview" aria-hidden="true">{icon}</span>
        <span className="sr-only">Name</span>
        <input
          aria-label="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => { if (name !== template.name) repo.updateTemplate(template.id, { name }) }}
        />
      </label>

      <IconChoices value={icon} onPick={(next) => { setIcon(next); repo.updateTemplate(template.id, { icon: next }) }} />

      <div className="editor__swatches">
        {SWATCHES.map((swatch) => (
          <button key={swatch} type="button" aria-label={`colour ${swatch}`} aria-pressed={color === swatch}
            className={`editor__swatch${color === swatch ? ' editor__swatch--on' : ''}`}
            style={{ background: swatch }}
            onClick={() => { setColor(swatch); repo.updateTemplate(template.id, { color: swatch }) }} />
        ))}
      </div>

      <div className="popover__row">
        <button type="button" onClick={() => setDuration(Math.max(SLOT, duration - SLOT))}>−30m</button>
        <span>{formatDuration(duration)}</span>
        <button type="button" onClick={() => setDuration(duration + SLOT)}>+30m</button>
      </div>

      <div className="popover__actions">
        <button type="button" onClick={async () => { await repo.updateTemplate(template.id, { archived: true }); onClose() }}>Archive</button>
        <button type="button" className="popover__danger" onClick={async () => { await repo.deleteTemplate(template.id); onClose() }}>Delete</button>
      </div>
    </div>
  )
}
```

Notes: the icon text `<input>` is removed. `data-editable="panel"` marks the panel so the click-away handler (Task 10) ignores clicks inside it. `requestClose` is exported behaviour via `onClose`, but the click-away in Task 10 must call the same deferred path — see Task 10 for how switching interacts with a dirty duration.

- [ ] **Step 4: Add `.editor__identity` / `.editor__icon-preview` / `.sr-only` CSS**

`palette.css`:

```css
.editor__identity { display: flex; align-items: center; gap: 8px; }
.editor__icon-preview { font-size: 22px; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
```

- [ ] **Step 5: Run + typecheck**

Run: `npx vitest run src/ui/palette/TemplateEditor.test.tsx && npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/ui/palette/TemplateEditor.tsx src/ui/palette/TemplateEditor.test.tsx src/ui/palette/palette.css
git commit -m "feat(template): autosave name/icon/colour, duration prompt on close"
```

---

## Task 9: Stripped InstancePopover (read-only header + × + Remove + Reset)

**Files:**
- Modify: `src/ui/instance/InstancePopover.tsx`
- Test: `src/ui/instance/InstancePopover.test.tsx`

- [ ] **Step 1: Rewrite the tests**

Replace `InstancePopover.test.tsx`'s body assertions: the panel no longer has duration ±, day select, earlier/later, or pin. It has the read-only title, meta, Remove, Reset (when custom), and a × close. Keep the file's seed pattern.

```tsx
it('shows a read-only header and removes on Remove', async () => {
  const onClose = vi.fn()
  render(<InstancePopover instance={instance} template={template} onClose={onClose} />)
  expect(screen.getByText(template.name)).toBeTruthy()
  expect(screen.queryByText('+30m')).toBeNull()
  expect(screen.queryByText(/earlier/i)).toBeNull()
  expect(screen.queryByText(/pin/i)).toBeNull()
  fireEvent.click(screen.getByText('Remove'))
  await waitFor(async () => expect((await db.instances.get(instance.id))?.deletedAt).not.toBeNull())
  expect(onClose).toHaveBeenCalled()
})

it('closes on ×', () => {
  const onClose = vi.fn()
  render(<InstancePopover instance={instance} template={template} onClose={onClose} />)
  fireEvent.click(screen.getByLabelText(/close/i))
  expect(onClose).toHaveBeenCalled()
})
```

Delete the old `toggles pinned` / nudge / move tests.

- [ ] **Step 2: Run to verify fail**

Run: `npx vitest run src/ui/instance/InstancePopover.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Rewrite the component**

```tsx
import * as repo from '@/data/repo'
import { add, format } from '@/domain/time'
import { WEEKDAY_LABELS, type Instance, type Template } from '@/domain/types'
import { usePanelDrag } from '@/ui/common/usePanelDrag'
import { formatDuration } from '@/ui/palette/TemplateCard'
import './instance.css'

export type InstancePopoverProps = {
  instance: Instance
  template: Template
  onClose: () => void
}

export function InstancePopover({ instance, template, onClose }: InstancePopoverProps) {
  const end = add(instance.startMin, instance.durationMin)
  const panelDrag = usePanelDrag()

  return (
    <div className="popover" role="dialog" aria-label={`${template.name} options`}
      onPointerDown={panelDrag.onPointerDown} style={panelDrag.style} data-editable="panel">
      <button type="button" className="popover__close" aria-label="close" onClick={onClose}>×</button>

      <p className="popover__title"><span>{template.icon}</span> <span>{template.name}</span></p>
      <p className="popover__meta">
        {WEEKDAY_LABELS[instance.weekday]} {format(instance.startMin)}–{format(end)} · {formatDuration(instance.durationMin)}
      </p>

      <div className="popover__actions">
        {instance.customDuration && (
          <button type="button" onClick={() => repo.resetInstanceDuration(instance.id)}>Reset duration</button>
        )}
        <button type="button" className="popover__danger"
          onClick={async () => { await repo.deleteInstance(instance.id); onClose() }}>
          Remove
        </button>
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Run + typecheck**

Run: `npx vitest run src/ui/instance/InstancePopover.test.tsx && npm run typecheck`
Expected: PASS. Fix any now-unused imports flagged by typecheck (`SLOT`, `WEEKDAYS`, `Min`, `Weekday`).

- [ ] **Step 5: Commit**

```bash
git add src/ui/instance/InstancePopover.tsx src/ui/instance/InstancePopover.test.tsx
git commit -m "feat(instance): strip panel to read-only header, remove, reset, close ×"
```

---

## Task 10: Click-away close + switch wiring

A `pointerdown` anywhere that is not inside the open panel and not on a `[data-editable]` card/block closes the panel. Clicking another card/block already calls `open(...)` (switch). For a template with a dirty duration, the panel's own `requestClose` prompt must run before it disappears — so the click-away must not force-close a template panel out from under an unsaved duration.

**Files:**
- Modify: `src/app/App.tsx` (the `Overlays` component)
- Test: covered by e2e (Task 13); a light jsdom test optional.

- [ ] **Step 1: Add a dismiss effect to Overlays**

In `Overlays`, add a `useEffect` that installs a document `pointerdown` listener while an editor is open:

```tsx
useEffect(() => {
  if (editing.kind === 'none' || editing.kind === 'new-template' || editing.kind === 'routine-settings') return
  function onDown(e: PointerEvent) {
    const el = e.target as HTMLElement
    if (el.closest('[data-editable="panel"]')) return          // click inside the panel
    if (el.closest('[data-editable]')) return                  // clicking another card/block: its onClick switches
    close()
  }
  // Defer attaching to the next tick so the click that OPENED the panel
  // doesn't immediately close it.
  const id = setTimeout(() => document.addEventListener('pointerdown', onDown), 0)
  return () => { clearTimeout(id); document.removeEventListener('pointerdown', onDown) }
}, [editing.kind, close])
```

For the template dirty-duration case: `close()` here resets the store to `none`, which unmounts `TemplateEditor` and would skip its prompt. To preserve the prompt, the template panel owns its close via the ×/click-away path. Simplest correct behaviour: when the click-away targets empty space, still route through the panel's deferred close. Implement by having `TemplateEditor` expose its dirty state is overkill; instead, keep the click-away close for the **instance** panel and let the **template** panel handle outside-clicks by rendering a full-viewport transparent backdrop behind it that calls `requestClose` on pointerdown. Add to `TemplateEditor`'s return, as the first element:

```tsx
<div className="popover-backdrop" onPointerDown={requestClose} />
```

and in `App.tsx`'s dismiss effect, early-return when `editing.kind === 'template'` (the backdrop handles it):

```tsx
if (editing.kind !== 'instance') return
```

Add CSS (`instance.css`):

```css
.popover-backdrop { position: fixed; inset: 0; z-index: -1; }
```

(The backdrop sits behind the panel via `z-index: -1` within the popover's stacking context but still catches outside pointerdowns because the popover is fixed-positioned; if the popover is not a positioned ancestor covering the viewport, place the backdrop as a sibling before the panel instead. Verify in e2e.)

- [ ] **Step 2: Typecheck + existing tests**

Run: `npx vitest run && npm run typecheck`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add src/app/App.tsx src/ui/palette/TemplateEditor.tsx src/ui/instance/instance.css
git commit -m "feat(panels): click-away closes, click another item switches"
```

---

## Task 11: Drop indicator — block-top collision + on-top rectangle

**Files:**
- Create: `src/ui/dnd/collision.ts`
- Test: `src/ui/dnd/collision.test.ts`
- Modify: `src/ui/dnd/PlannerDnd.tsx`

- [ ] **Step 1: Write the failing collision test**

`src/ui/dnd/collision.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { nearestByTop } from './collision'

const rect = (top: number, left: number) => ({
  top, left, right: left + 100, bottom: top + 28, width: 100, height: 28,
})

describe('nearestByTop', () => {
  it('picks the droppable whose top is closest to the dragged top, in the same column', () => {
    const droppables = [
      { id: 'a', rect: rect(0, 0) },
      { id: 'b', rect: rect(28, 0) },
      { id: 'c', rect: rect(56, 0) },
      { id: 'd', rect: rect(28, 200) }, // other column — ignored
    ]
    // dragged block top ≈ 30, left ≈ 10 → column 0, nearest top is 'b' (28)
    expect(nearestByTop(droppables, { top: 30, left: 10, right: 110 })).toBe('b')
  })

  it('returns null when nothing overlaps the column', () => {
    expect(nearestByTop([{ id: 'a', rect: rect(0, 0) }], { top: 0, left: 500, right: 600 })).toBeNull()
  })
})
```

- [ ] **Step 2: Run to verify fail**

Run: `npx vitest run src/ui/dnd/collision.test.ts`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement**

`src/ui/dnd/collision.ts`:

```ts
export type Rectish = { top: number; left: number; right: number; bottom?: number; width?: number; height?: number }
export type Droppableish = { id: string | number; rect: Rectish }
export type ActiveTop = { top: number; left: number; right: number }

/**
 * Choose the droppable whose TOP edge is nearest the dragged block's top edge,
 * restricted to droppables that horizontally overlap the block. This makes the
 * landing slot follow the block's top (not the cursor), so the indicator is
 * stable and the drop lands where the indicator shows.
 */
export function nearestByTop(droppables: Droppableish[], active: ActiveTop): string | null {
  let best: { id: string; dist: number } | null = null
  for (const d of droppables) {
    const overlapsX = d.rect.left < active.right && d.rect.right > active.left
    if (!overlapsX) continue
    const dist = Math.abs(d.rect.top - active.top)
    if (!best || dist < best.dist) best = { id: String(d.id), dist }
  }
  return best ? best.id : null
}
```

- [ ] **Step 4: Wire into PlannerDnd**

Add a dnd-kit `CollisionDetection` that uses `nearestByTop` for **instance** drags and falls back to `pointerWithin` for template drags. Track the landing droppable's client rect in state and render `.drop-indicator` at it for instance drags.

```tsx
import { pointerWithin, rectIntersection, type CollisionDetection } from '@dnd-kit/core'
import { nearestByTop } from './collision'

const collision: CollisionDetection = (args) => {
  const active = args.active.rect.current.translated
  const isInstance = String(args.active.id).startsWith('instance:') // match encodeDrag format
  if (isInstance && active) {
    const droppables = args.droppableRects
      ? [...args.droppableContainers].map((c) => ({ id: c.id, rect: args.droppableRects.get(c.id)! }))
          .filter((d) => d.rect)
      : []
    const id = nearestByTop(droppables, { top: active.top, left: active.left, right: active.right })
    if (id) return [{ id }]
  }
  return pointerWithin(args)
}
```

Confirm the instance id prefix by checking `encodeDrag` in `src/ui/dnd/ids.ts`; use the actual prefix. In `onDragMove`, set `dropRect` from `event.over?.rect` (client rect); clear on start/end/cancel. Render, for instance drags only, a slot-height rectangle:

```tsx
{activeDrag?.kind === 'instance' && dropRect && (
  <div className="drop-indicator" style={{
    top: dropRect.top, left: dropRect.left, width: dropRect.width, height: ROW_HEIGHT,
  }} />
)}
```

(`ROW_HEIGHT` from `@/ui/grid/geometry`. `event.over.rect` in dnd-kit is a client rect with `top/left/width/height`.)

- [ ] **Step 5: Run unit + typecheck**

Run: `npx vitest run src/ui/dnd/collision.test.ts && npm run typecheck`
Expected: PASS. Visual/behaviour verified in Task 13.

- [ ] **Step 6: Commit**

```bash
git add src/ui/dnd/collision.ts src/ui/dnd/collision.test.ts src/ui/dnd/PlannerDnd.tsx
git commit -m "feat(dnd): block-top drop indicator rendered above the ghost"
```

---

## Task 12: Group drag

When a dragged instance is in the selection (≥2 selected), drop moves the whole group by the grabbed block's delta via `moveInstances`; the other selected blocks dim (`--moving`) during the drag.

**Files:**
- Modify: `src/ui/dnd/PlannerDnd.tsx`
- Modify: `src/ui/grid/WeekGrid.tsx` / `DayColumn.tsx` (pass `movingIds`)
- Modify: `src/app/App.tsx` (pass `selection` into PlannerDnd context or WeekGrid)
- Test: e2e (Task 13); delta math already unit-tested via `moveInstances` (Task 4).

- [ ] **Step 1: Compute the group delta on drop**

`PlannerDnd` needs the current `selection` (read from the store: `const selection = useUi((s) => s.selection)`) and the grabbed instance's origin slot vs the landing slot. The landing slot is `event.over` (decoded via `decodeSlot`). The origin is the dragged instance's `(weekday, startMin)` — decode `active.id` to the instance id and look it up. Because `PlannerDnd` does not hold instances, pass an `instancesById` lookup or read from Dexie in `onDragEnd`.

In `onDragEnd`, after the existing template-reorder branch:

```tsx
const src = decodeDrag(activeId)
const tgt = over ? decodeSlot(overId) : null
if (src?.kind === 'instance' && tgt) {
  const moving = selection.length > 1 && selection.includes(src.instanceId) ? selection : [src.instanceId]
  if (moving.length > 1) {
    const origin = await repo.getInstance(src.instanceId)   // add a tiny repo getter, or read db.instances.get
    const dW = tgt.weekday - origin.weekday
    const dS = tgt.startMin - origin.startMin
    try { await repo.moveInstances(moving, dW, dS) }
    catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    return
  }
}
// else fall through to performDrop for the single-instance / template case
```

Add `export async function getInstance(id: string) { return requireInstance(id) }` to `repo.ts` if no read getter exists (or use `db.instances.get` directly inside PlannerDnd).

- [ ] **Step 2: Dim other selected blocks while dragging**

Pass the moving set to the grid so non-active selected blocks get `--moving`. Simplest: while `activeDrag?.kind === 'instance'`, the selected set minus the active id are "moving". Thread `movingIds` from a small piece of drag state through `WeekGrid`→`DayColumn`→`InstanceBlock` (`moving={movingIds?.includes(instance.id)}`). Since `PlannerDnd` wraps the grid, lift the active instance id into a context or into the store (`draggingId`), and compute `movingIds = selection.filter(id => id !== draggingId)` in `App`.

Add `draggingId` to the store:

```ts
draggingId: null as string | null,
setDraggingId: (id: string | null) => set({ draggingId: id }),
```

Set it in `onDragStart`/`onDragEnd`. In `App`, `const movingIds = draggingId && selection.length > 1 && selection.includes(draggingId) ? selection.filter(i => i !== draggingId) : []` and pass to `WeekGrid`.

- [ ] **Step 3: Typecheck + unit**

Run: `npx vitest run && npm run typecheck`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add src/ui/dnd/PlannerDnd.tsx src/ui/grid src/app/App.tsx src/app/store.ts src/data/repo.ts
git commit -m "feat(dnd): drag a shift-selected group of instances together"
```

---

## Task 13: Playwright e2e

**Files:**
- Modify/create: `e2e/` specs (match existing e2e naming). Reuse the existing pointer-dispatch helper (pointerdown → 8× pointermove → pointerup) noted in prior work.

- [ ] **Step 1: Shift-select + group drag**

New spec: seed two instances on one day, `Shift`-click both (assert both get `instance-block--selected`), drag one down by two slots, assert **both** moved by two slots (read block `style.top` or the persisted state via the app).

- [ ] **Step 2: Drop indicator anchors to block top**

Drag an instance; during the move assert a `.drop-indicator` exists and its `top` tracks the block's top slot (not the cursor), and that it renders above the ghost (z-order — assert it is present and positioned).

- [ ] **Step 3: Autosave + blur close + switch**

Open a template editor, change the name, click on the grid background → panel closes and the name persisted. Open one template, then click another card → panel switches to the second (assert its name shows).

- [ ] **Step 4: Run e2e**

Run: `npx playwright test`
Expected: PASS (headless). Fix flakes with the established `waitFor`/polling approach.

- [ ] **Step 5: Commit**

```bash
git add e2e
git commit -m "test(e2e): group drag, drop indicator, autosave panels"
```

---

## Final gate

- [ ] Run `npx vitest run && npm run typecheck` → both green.
- [ ] Run `npx playwright test` → green.
- [ ] Manual smoke: colours (no brown/gray), edit outline, group drag a morning routine later, archived-template instance renders full width, panels autosave & close on blur, instance panel shows only header + Remove + Reset + ×.

---

## Notes for the executor

- **Gate is BOTH** `npx vitest run` **and** `npm run typecheck`. Vitest alone has let non-compiling code go green before.
- Async repo writes resolve after the click event — use `waitFor(async () => ...)` in jsdom tests, never a bare assertion right after `fireEvent`.
- `left_click_drag` does not drive dnd-kit; e2e drags must dispatch pointerdown → ≥8 pointermove (past the 4px threshold) → pointerup.
- Confirm the instance drag-id prefix in `src/ui/dnd/ids.ts` before writing the collision `startsWith` check.
- `event.over.rect` / `active.rect.current.translated` shapes come from `@dnd-kit/core`; log one during a real drag if a field name differs across the installed version.
