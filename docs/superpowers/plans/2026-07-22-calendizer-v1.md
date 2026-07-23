# Calendizer v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A local-only PWA where you define reusable event templates and place them into a repeating week — desktop drag-and-drop, phone tap-to-place.

**Architecture:** Pure domain core (`src/domain/`, zero I/O) holds every rule worth testing: time math, collision, overlap lane layout, duration propagation. A Dexie/IndexedDB repository (`src/data/`) is the only module that touches storage, exposed through a port so v2 can add a sync adapter without UI changes. React components read via `useLiveQuery` so any write re-renders subscribers automatically; Zustand holds only ephemeral UI state.

**Tech Stack:** Vite, React 19, TypeScript, Dexie 4 + dexie-react-hooks, Zustand 5, @dnd-kit/core, vite-plugin-pwa, Vitest + Testing Library + fake-indexeddb, Playwright.

**Reference spec:** `docs/superpowers/specs/2026-07-22-calendizer-design.md`

> **Amendment (2026-07-23): pinned instances no longer reject overlaps.**
>
> `pinned` now means *protected from accidental movement* and nothing more. A
> pinned instance still cannot be dragged or moved without being unpinned, but
> anything may be placed on top of it. `canPlace` has no `pinned-conflict` reason
> and never rejects an overlap — it reports overlaps so the UI can warn. Duration
> propagation is bounded only by the end of the day.
>
> Applied to the source in commit `bdd7b0c`. Tasks 2–8 below are already
> implemented and their code blocks show the pre-amendment rule in places — the
> source is authoritative for those. Tasks 8b onward have been updated in place.
> The change *removes* two planned fixes: the pin-time overlap check in Task 8b,
> and propagation clamping against pins in Task 5b, both of which existed only to
> defend an invariant that no longer exists.

**Scope:** v1 only. No Supabase, no `.ics`, no `/now`, no suggester scoring, no dated exceptions.

---

## File Structure

| Path | Responsibility |
|---|---|
| `src/domain/types.ts` | `Min` brand, `Weekday`, `Routine`, `Template`, `Instance`, `Span`. No logic. |
| `src/domain/time.ts` | `parse`, `format`, `snap`, `add`, `SLOT`. Only module aware of `"HH:MM"`. |
| `src/domain/collision.ts` | `overlaps`, `dayBounds`, `fitsInBounds`, `findConflicts`, `canPlace`. |
| `src/domain/layout.ts` | `assignLanes` — side-by-side positioning for overlapping instances. |
| `src/domain/propagation.ts` | `countAffected`, `applyDurationChange`. The three-way prompt's logic. |
| `src/data/db.ts` | Dexie schema and table typing. Nothing else. |
| `src/data/repo.ts` | Every mutation. Stamps `updatedAt` + `dirty`. The persistence port. |
| `src/data/seed.ts` | First-run default routine + templates from the original spreadsheet. |
| `src/app/store.ts` | Zustand: active routine id, drag state, open sheet/popover. |
| `src/app/App.tsx` | Shell; picks desktop vs phone layout. |
| `src/app/useMediaQuery.ts` | Viewport hook. |
| `src/ui/grid/TimeGutter.tsx` | Left time labels. |
| `src/ui/grid/InstanceBlock.tsx` | One placed event: position, size, colour, lock badge. |
| `src/ui/grid/DayColumn.tsx` | One weekday: droppable slots + lane-laid-out blocks. |
| `src/ui/grid/WeekGrid.tsx` | Seven columns + gutter; owns the DnD context. |
| `src/ui/palette/TemplateCard.tsx` | Draggable library card. |
| `src/ui/palette/TemplatePalette.tsx` | Usage-sorted list + archive toggle + new. |
| `src/ui/palette/TemplateEditor.tsx` | Edit template; fires the propagation prompt. |
| `src/ui/instance/InstancePopover.tsx` | Duration, pin, reset, delete. |
| `src/ui/suggester/SlotSheet.tsx` | Phone mode A: tap slot → pick template. |
| `src/ui/routines/RoutineSwitcher.tsx` | Switch, create, duplicate. |
| `src/ui/routines/RoutineSettings.tsx` | Bounds, per-day overrides, timezone, rename. |
| `src/ui/phone/PhoneWeek.tsx` | Single-day view with day swiping. |

Files that change together live together: `grid/` owns everything that renders a week, `palette/` everything that renders the library. The domain never imports from `ui/` or `data/`.

---

## Task 1: Project scaffold

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.tsx`, `src/app/App.tsx`, `src/index.css`, `vitest.setup.ts`

Scaffolding is written by hand rather than via `npm create vite` because the directory already contains `.git` and `docs/`, which makes the generator prompt interactively.

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "calendizer",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "preview": "vite preview",
    "test": "vitest run",
    "test:watch": "vitest",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@dnd-kit/core": "^6.1.0",
    "@dnd-kit/modifiers": "^7.0.0",
    "dexie": "^4.0.8",
    "dexie-react-hooks": "^1.1.7",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "zustand": "^5.0.0"
  },
  "devDependencies": {
    "@testing-library/jest-dom": "^6.5.0",
    "@testing-library/react": "^16.0.1",
    "@testing-library/user-event": "^14.5.2",
    "@types/node": "^22.0.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "@vitejs/plugin-react": "^4.3.2",
    "fake-indexeddb": "^6.0.0",
    "jsdom": "^25.0.0",
    "typescript": "^5.6.0",
    "vite": "^6.0.0",
    "vite-plugin-pwa": "^0.21.0",
    "vitest": "^3.0.0"
  }
}
```

`vitest` must be 3.x, not 2.x. Vitest 2 hard-depends on `vite@^5.0.0`, so pairing it with `vite@^6` installs two Vite majors side by side — npm accepts it, but `vitest/config`'s `defineConfig` is then typed against the nested Vite 5, and a plugin typed against the root Vite 6 will not structurally satisfy it. Vite 6 support begins at `vitest@3.0.0`.

- [ ] **Step 2: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noUncheckedIndexedAccess": true,
    "noEmit": true,
    "skipLibCheck": true,
    "types": ["vitest/globals", "node"],
    "paths": { "@/*": ["./src/*"] }
  },
  "include": ["src", "vitest.setup.ts", "vite.config.ts"]
}
```

One config, no project references. The split-config layout that Vite's generator emits exists to give `vite.config.ts` Node types without leaking them into browser code; here that isn't worth the cost, because `tsc -b` build mode requires every referenced project to set `"composite": true`, and a composite project may not set `"noEmit": true` — so the split forces either emitted build artefacts or a second set of flags to suppress them. A single config typechecked with plain `tsc --noEmit` avoids all of it. `@types/node` is a devDependency because `vite.config.ts` imports `node:url`.

`noUncheckedIndexedAccess` is deliberate: array indexing into instance lists is everywhere in this codebase, and it forces the undefined case to be handled.

- [ ] **Step 3: Create `vite.config.ts`**

```ts
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
  },
})
```

`defineConfig` comes from `vitest/config`, not `vite` — it re-exports Vite's own function with the `test` option merged into the config type. Importing from `vite` typechecks fine until something actually reads `vite.config.ts`, then fails with `'test' does not exist in type 'UserConfigExport'`.

The PWA plugin is added in Task 21, once there is something worth installing.

- [ ] **Step 4: Create `vitest.setup.ts`, `index.html`, `src/vite-env.d.ts`, and entry files**

`src/vite-env.d.ts` — without it, the `import './grid.css'` statements added from Task 11 onward have no type declaration:
```ts
/// <reference types="vite/client" />
```

`vitest.setup.ts`:
```ts
import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'
```

`index.html`:
```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>Calendizer</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

`src/main.tsx`:
```tsx
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
```

`src/app/App.tsx`:
```tsx
export function App() {
  return <h1>Calendizer</h1>
}
```

`src/index.css`:
```css
:root {
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  color-scheme: light dark;
}
* { box-sizing: border-box; }
body { margin: 0; }
```

- [ ] **Step 5: Install and verify**

Run: `npm install && npm run typecheck && npm run build`
Expected: install completes, typecheck silent, build writes `dist/`.

Add `*.tsbuildinfo` to `.gitignore` if any appears; nothing in this setup should produce one.

Run: `npx vitest run --passWithNoTests`
Expected: `No test files found` and exit code 0.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "chore: scaffold vite + react + typescript + vitest"
```

---

## Task 2: Domain types and time math

**Files:**
- Create: `src/domain/types.ts`, `src/domain/time.ts`
- Test: `src/domain/time.test.ts`

- [ ] **Step 1: Write `src/domain/types.ts`**

No tests — this file is types only, verified by every later task compiling.

```ts
/** Minutes from local midnight. Branded so a raw number cannot be stored as a time. */
export type Min = number & { readonly __brand: 'Min' }

/** 0 = Monday, matching the Po–Ne ordering of the source spreadsheet. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6

export const WEEKDAYS: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6]
export const WEEKDAY_LABELS: Record<Weekday, string> = {
  0: 'Po', 1: 'Út', 2: 'St', 3: 'Čt', 4: 'Pá', 5: 'So', 6: 'Ne',
}

/** A time range within a single weekday. `start` may exceed 1440 (past midnight). */
export type Span = { start: Min; duration: number }

export type SuggesterMode = 'tap-slot' | 'pick-template'

type Synced = {
  updatedAt: number
  deletedAt: number | null
  dirty: boolean
}

export type Routine = Synced & {
  id: string
  name: string
  timezone: string
  dayStart: Min
  dayEnd: Min
  dayOverrides: Partial<Record<Weekday, { start?: Min; end?: Min }>>
  suggesterMode: SuggesterMode
  publicToken: string
  isActive: boolean
}

export type Template = Synced & {
  id: string
  name: string
  icon: string
  color: string
  defaultDurationMin: number
  archived: boolean
}

export type Instance = Synced & {
  id: string
  routineId: string
  templateId: string
  weekday: Weekday
  startMin: Min
  durationMin: number
  customDuration: boolean
  pinned: boolean
}
```

- [ ] **Step 2: Write the failing tests**

`src/domain/time.test.ts`:
```ts
import { describe, expect, it } from 'vitest'
import { SLOT, add, format, parse, snap, MAX_DAY_END } from './time'
import type { Min } from './types'

describe('parse', () => {
  it('converts a padded time to minutes from midnight', () => {
    expect(parse('08:30')).toBe(510)
    expect(parse('00:00')).toBe(0)
    expect(parse('23:30')).toBe(1410)
  })

  it('accepts an unpadded hour', () => {
    expect(parse('9:30')).toBe(570)
  })

  it('rejects malformed input', () => {
    expect(() => parse('nope')).toThrow(/invalid time/i)
    expect(() => parse('25:00')).toThrow(/invalid time/i)
    expect(() => parse('08:61')).toThrow(/invalid time/i)
  })
})

describe('format', () => {
  it('pads to HH:MM', () => {
    expect(format(510 as Min)).toBe('08:30')
    expect(format(0 as Min)).toBe('00:00')
  })

  it('wraps past midnight for display but keeps ordering intact', () => {
    expect(format(1470 as Min)).toBe('00:30')
    expect(format(1440 as Min)).toBe('00:00')
    // The whole reason integers are used: 00:30 sorts after 23:00.
    expect(1470).toBeGreaterThan(1380)
  })
})

describe('snap', () => {
  it('rounds to the nearest 30-minute slot', () => {
    expect(snap(0)).toBe(0)
    expect(snap(14)).toBe(0)
    expect(snap(15)).toBe(30)
    expect(snap(511)).toBe(510)
    expect(snap(525)).toBe(540)
  })

  it('never returns a negative slot', () => {
    expect(snap(-10)).toBe(0)
  })
})

describe('add', () => {
  it('adds minutes without string carry bugs', () => {
    expect(add(585 as Min, 30)).toBe(615) // 09:45 + 30 = 10:15
    expect(format(add(1380 as Min, 120) as Min)).toBe('01:00') // 23:00 + 2h
  })
})

describe('constants', () => {
  it('exposes the slot size and the day-end cap', () => {
    expect(SLOT).toBe(30)
    expect(MAX_DAY_END).toBe(1740) // 29:00
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run src/domain/time.test.ts`
Expected: FAIL — `Failed to resolve import "./time"`.

- [ ] **Step 4: Implement `src/domain/time.ts`**

```ts
import type { Min } from './types'

export const SLOT = 30
export const MINUTES_PER_DAY = 1440
/** 29:00 — the latest a routine's day may end. */
export const MAX_DAY_END = 1740

const TIME_RE = /^(\d{1,2}):(\d{2})$/

/** Parse an "HH:MM" string. One of only three places strings are permitted. */
export function parse(hhmm: string): Min {
  const match = TIME_RE.exec(hhmm)
  if (!match) throw new Error(`invalid time: ${hhmm}`)
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) throw new Error(`invalid time: ${hhmm}`)
  return (hours * 60 + minutes) as Min
}

/** Render for display. Values past 1440 wrap: 1470 → "00:30". */
export function format(t: Min): string {
  const hours = Math.floor(t / 60) % 24
  const minutes = t % 60
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

/** Round an arbitrary value (e.g. a pixel-derived offset) onto the 30-minute grid. */
export function snap(t: number): Min {
  return Math.max(0, Math.round(t / SLOT) * SLOT) as Min
}

export function add(t: Min, delta: number): Min {
  return (t + delta) as Min
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/domain/time.test.ts`
Expected: PASS, 9 tests.

- [ ] **Step 6: Commit**

```bash
git add src/domain
git commit -m "feat(domain): branded Min type and time conversion helpers"
```

---

## Task 3: Collision and bounds

**Files:**
- Create: `src/domain/collision.ts`
- Test: `src/domain/collision.test.ts`

- [ ] **Step 1: Write the failing tests**

`src/domain/collision.test.ts`:
```ts
import { describe, expect, it } from 'vitest'
import { canPlace, dayBounds, findConflicts, fitsInBounds, overlaps } from './collision'
import type { Instance, Min, Routine, Weekday } from './types'

const routine: Routine = {
  id: 'r1', name: 'Test', timezone: 'Europe/Prague',
  dayStart: 480 as Min, dayEnd: 1410 as Min,
  dayOverrides: { 5: { start: 600 as Min } },
  suggesterMode: 'tap-slot', publicToken: 'tok', isActive: true,
  updatedAt: 0, deletedAt: null, dirty: false,
}

function inst(over: Partial<Instance> & { id: string }): Instance {
  return {
    routineId: 'r1', templateId: 't1', weekday: 0 as Weekday,
    startMin: 600 as Min, durationMin: 60,
    customDuration: false, pinned: false,
    updatedAt: 0, deletedAt: null, dirty: false,
    ...over,
  }
}

describe('overlaps', () => {
  it('detects a true overlap', () => {
    expect(overlaps({ start: 600 as Min, duration: 60 }, { start: 630 as Min, duration: 60 })).toBe(true)
  })

  it('treats touching edges as non-overlapping', () => {
    expect(overlaps({ start: 600 as Min, duration: 60 }, { start: 660 as Min, duration: 30 })).toBe(false)
  })
})

describe('dayBounds', () => {
  it('returns routine defaults when no override exists', () => {
    expect(dayBounds(routine, 0 as Weekday)).toEqual({ start: 480, end: 1410 })
  })

  it('applies a partial per-day override', () => {
    expect(dayBounds(routine, 5 as Weekday)).toEqual({ start: 600, end: 1410 })
  })
})

describe('fitsInBounds', () => {
  it('accepts a span inside the day', () => {
    expect(fitsInBounds(routine, 0 as Weekday, { start: 600 as Min, duration: 60 })).toBe(true)
  })

  it('rejects a span starting before the day', () => {
    expect(fitsInBounds(routine, 5 as Weekday, { start: 540 as Min, duration: 60 })).toBe(false)
  })

  it('rejects a span ending after the day', () => {
    expect(fitsInBounds(routine, 0 as Weekday, { start: 1380 as Min, duration: 60 })).toBe(false)
  })

  it('accepts a span past midnight when dayEnd allows it', () => {
    const late = { ...routine, dayEnd: 1500 as Min }
    expect(fitsInBounds(late, 0 as Weekday, { start: 1380 as Min, duration: 120 })).toBe(true)
  })
})

describe('findConflicts', () => {
  const existing = [
    inst({ id: 'a', weekday: 0 as Weekday, startMin: 600 as Min, durationMin: 60 }),
    inst({ id: 'b', weekday: 1 as Weekday, startMin: 600 as Min, durationMin: 60 }),
  ]

  it('only considers the same weekday', () => {
    const hits = findConflicts(existing, { weekday: 0 as Weekday, start: 630 as Min, duration: 60 })
    expect(hits.map((i) => i.id)).toEqual(['a'])
  })

  it('excludes the instance being moved', () => {
    const hits = findConflicts(existing, { weekday: 0 as Weekday, start: 600 as Min, duration: 60, ignoreId: 'a' })
    expect(hits).toEqual([])
  })

  it('ignores soft-deleted instances', () => {
    const deleted = [inst({ id: 'a', deletedAt: 123 })]
    expect(findConflicts(deleted, { weekday: 0 as Weekday, start: 600 as Min, duration: 60 })).toEqual([])
  })
})

describe('canPlace', () => {
  it('allows a placement onto empty space', () => {
    expect(canPlace(routine, [], { weekday: 0 as Weekday, start: 600 as Min, duration: 60 }))
      .toEqual({ ok: true, overlapping: [] })
  })

  it('allows an overlap with a free instance and reports it', () => {
    const existing = [inst({ id: 'a' })]
    const result = canPlace(routine, existing, { weekday: 0 as Weekday, start: 630 as Min, duration: 60 })
    expect(result.ok).toBe(true)
    expect(result.ok && result.overlapping.map((i) => i.id)).toEqual(['a'])
  })

  it('rejects an overlap with a pinned instance', () => {
    const existing = [inst({ id: 'a', pinned: true })]
    const result = canPlace(routine, existing, { weekday: 0 as Weekday, start: 630 as Min, duration: 60 })
    expect(result).toEqual({ ok: false, reason: 'pinned-conflict', blockers: [existing[0]] })
  })

  it('rejects a placement outside the day bounds', () => {
    const result = canPlace(routine, [], { weekday: 0 as Weekday, start: 1380 as Min, duration: 60 })
    expect(result).toEqual({ ok: false, reason: 'out-of-bounds', blockers: [] })
  })

  it('rejects an unaligned start', () => {
    const result = canPlace(routine, [], { weekday: 0 as Weekday, start: 615 as Min, duration: 60 })
    expect(result).toEqual({ ok: false, reason: 'unaligned', blockers: [] })
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/domain/collision.test.ts`
Expected: FAIL — `Failed to resolve import "./collision"`.

- [ ] **Step 3: Implement `src/domain/collision.ts`**

```ts
import { SLOT } from './time'
import type { Instance, Min, Routine, Span, Weekday } from './types'

export type Placement = {
  weekday: Weekday
  start: Min
  duration: number
  /** Instance id to exclude — the one currently being moved or resized. */
  ignoreId?: string
}

export type PlacementResult =
  | { ok: true; overlapping: Instance[] }
  | {
      ok: false
      reason: 'out-of-bounds' | 'pinned-conflict' | 'unaligned' | 'invalid-duration'
      blockers: Instance[]
    }

export function overlaps(a: Span, b: Span): boolean {
  return a.start < b.start + b.duration && b.start < a.start + a.duration
}

export function dayBounds(routine: Routine, weekday: Weekday): { start: Min; end: Min } {
  const override = routine.dayOverrides[weekday]
  return {
    start: override?.start ?? routine.dayStart,
    end: override?.end ?? routine.dayEnd,
  }
}

export function fitsInBounds(routine: Routine, weekday: Weekday, span: Span): boolean {
  const { start, end } = dayBounds(routine, weekday)
  return span.start >= start && span.start + span.duration <= end
}

/**
 * Instances overlapping a placement. Collision is always within a single weekday,
 * because an instance never wraps into the next column.
 */
export function findConflicts(instances: Instance[], placement: Placement): Instance[] {
  const candidate: Span = { start: placement.start, duration: placement.duration }
  return instances.filter(
    (i) =>
      i.deletedAt === null &&
      i.id !== placement.ignoreId &&
      i.weekday === placement.weekday &&
      overlaps({ start: i.startMin, duration: i.durationMin }, candidate),
  )
}

export function canPlace(routine: Routine, instances: Instance[], placement: Placement): PlacementResult {
  // Checked before alignment: 0 and -60 are both multiples of 30, and `overlaps`
  // on a zero- or negative-length span is always false — so without this guard a
  // resize dragged to zero height would sail straight through the pinned check.
  if (placement.duration < SLOT || placement.start < 0) {
    return { ok: false, reason: 'invalid-duration', blockers: [] }
  }
  if (placement.start % SLOT !== 0 || placement.duration % SLOT !== 0) {
    return { ok: false, reason: 'unaligned', blockers: [] }
  }
  if (!fitsInBounds(routine, placement.weekday, { start: placement.start, duration: placement.duration })) {
    return { ok: false, reason: 'out-of-bounds', blockers: [] }
  }
  const conflicts = findConflicts(instances, placement)
  const pinned = conflicts.filter((i) => i.pinned)
  if (pinned.length > 0) {
    return { ok: false, reason: 'pinned-conflict', blockers: pinned }
  }
  return { ok: true, overlapping: conflicts }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/domain/collision.test.ts`
Expected: PASS, 16 tests.

- [ ] **Step 5: Commit**

```bash
git add src/domain
git commit -m "feat(domain): collision detection with pinned protection and day bounds"
```

---

## Task 4: Overlap lane layout

**Files:**
- Create: `src/domain/layout.ts`
- Test: `src/domain/layout.test.ts`

Two free instances may overlap. The column splits them side by side, so each needs a lane index and a total lane count for its cluster.

- [ ] **Step 1: Write the failing tests**

`src/domain/layout.test.ts`:
```ts
import { describe, expect, it } from 'vitest'
import { assignLanes } from './layout'
import type { Instance, Min, Weekday } from './types'

function inst(id: string, startMin: number, durationMin: number): Instance {
  return {
    id, routineId: 'r1', templateId: 't1', weekday: 0 as Weekday,
    startMin: startMin as Min, durationMin,
    customDuration: false, pinned: false,
    updatedAt: 0, deletedAt: null, dirty: false,
  }
}

describe('assignLanes', () => {
  it('gives a lone instance a single full-width lane', () => {
    const result = assignLanes([inst('a', 600, 60)])
    expect(result).toEqual([{ instance: expect.objectContaining({ id: 'a' }), lane: 0, lanes: 1 }])
  })

  it('places two overlapping instances side by side', () => {
    const result = assignLanes([inst('a', 600, 60), inst('b', 630, 60)])
    expect(result.map((r) => [r.instance.id, r.lane, r.lanes])).toEqual([
      ['a', 0, 2],
      ['b', 1, 2],
    ])
  })

  it('keeps non-overlapping instances full width', () => {
    const result = assignLanes([inst('a', 600, 60), inst('b', 660, 60)])
    expect(result.map((r) => [r.instance.id, r.lane, r.lanes])).toEqual([
      ['a', 0, 1],
      ['b', 0, 1],
    ])
  })

  it('reuses a freed lane in a chain of overlaps', () => {
    // a: 10:00-11:00, b: 10:30-11:30, c: 11:00-12:00 — c may reuse a's lane.
    const result = assignLanes([inst('a', 600, 60), inst('b', 630, 60), inst('c', 660, 60)])
    const byId = Object.fromEntries(result.map((r) => [r.instance.id, r]))
    expect(byId['a']!.lane).toBe(0)
    expect(byId['b']!.lane).toBe(1)
    expect(byId['c']!.lane).toBe(0)
    // All three are one connected cluster, so all report the same width.
    expect(result.every((r) => r.lanes === 2)).toBe(true)
  })

  it('sorts by start time regardless of input order', () => {
    const result = assignLanes([inst('b', 660, 60), inst('a', 600, 60)])
    expect(result.map((r) => r.instance.id)).toEqual(['a', 'b'])
  })

  it('ignores soft-deleted instances', () => {
    const deleted = { ...inst('a', 600, 60), deletedAt: 1 }
    expect(assignLanes([deleted])).toEqual([])
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/domain/layout.test.ts`
Expected: FAIL — `Failed to resolve import "./layout"`.

- [ ] **Step 3: Implement `src/domain/layout.ts`**

```ts
import type { Instance } from './types'

export type LaidOut = {
  instance: Instance
  /** Column index within the cluster. */
  lane: number
  /** Total columns in this instance's cluster — the divisor for width. */
  lanes: number
}

/**
 * Assign side-by-side lanes to overlapping instances.
 * Instances that transitively overlap form a cluster and share a lane count,
 * so a cluster renders as an even split rather than ragged widths.
 *
 * Grouping by weekday is done here rather than trusted to the caller: an
 * instance never spans two days, so two instances on different weekdays can
 * never share a lane, and a caller that forgot to filter would otherwise get
 * half-width blocks in separate columns.
 */
export function assignLanes(instances: Instance[]): LaidOut[] {
  const live = instances
    .filter((i) => i.deletedAt === null)
    .sort((a, b) => a.weekday - b.weekday || a.startMin - b.startMin || a.id.localeCompare(b.id))

  let currentWeekday: number | null = null

  const placed: { instance: Instance; lane: number; cluster: number }[] = []
  let clusterId = 0
  let clusterEnd = -1
  let laneEnds: number[] = []

  for (const instance of live) {
    // A new weekday always starts a new cluster, as does a start at or after
    // every open lane's end.
    if (instance.weekday !== currentWeekday) {
      currentWeekday = instance.weekday
      clusterEnd = -1
    }
    if (instance.startMin >= clusterEnd) {
      clusterId += 1
      laneEnds = []
      clusterEnd = -1
    }

    let lane = laneEnds.findIndex((end) => end <= instance.startMin)
    if (lane === -1) lane = laneEnds.length
    laneEnds[lane] = instance.startMin + instance.durationMin

    clusterEnd = Math.max(clusterEnd, instance.startMin + instance.durationMin)
    placed.push({ instance, lane, cluster: clusterId })
  }

  const widths = new Map<number, number>()
  for (const p of placed) {
    widths.set(p.cluster, Math.max(widths.get(p.cluster) ?? 1, p.lane + 1))
  }

  return placed.map((p) => ({
    instance: p.instance,
    lane: p.lane,
    lanes: widths.get(p.cluster) ?? 1,
  }))
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/domain/layout.test.ts`
Expected: PASS, 6 tests.

If the "reuses a freed lane" test fails on the cluster width, the cause is `clusterEnd` being reset before the comparison — verify the reset happens only when `instance.startMin >= clusterEnd`.

- [ ] **Step 5: Commit**

```bash
git add src/domain
git commit -m "feat(domain): lane assignment for side-by-side overlapping instances"
```

---

## Task 5: Duration propagation

**Files:**
- Create: `src/domain/propagation.ts`
- Test: `src/domain/propagation.test.ts`

This is the logic behind the three-way prompt fired when a template's default duration changes.

- [ ] **Step 1: Write the failing tests**

`src/domain/propagation.test.ts`:
```ts
import { describe, expect, it } from 'vitest'
import { affectedInstances, applyDurationChange } from './propagation'
import type { Instance, Min, Routine, Weekday } from './types'

const routine: Routine = {
  id: 'r1', name: 'Test', timezone: 'Europe/Prague',
  dayStart: 480 as Min, dayEnd: 1410 as Min, dayOverrides: {},
  suggesterMode: 'tap-slot', publicToken: 'tok', isActive: true,
  updatedAt: 0, deletedAt: null, dirty: false,
}

function inst(over: Partial<Instance> & { id: string }): Instance {
  return {
    routineId: 'r1', templateId: 't1', weekday: 0 as Weekday,
    startMin: 600 as Min, durationMin: 60,
    customDuration: false, pinned: false,
    updatedAt: 0, deletedAt: null, dirty: false,
    ...over,
  }
}

const instances = [
  inst({ id: 'a' }),
  inst({ id: 'b', durationMin: 90, customDuration: true }),
  inst({ id: 'c', templateId: 't2' }),
  inst({ id: 'd', deletedAt: 5 }),
]

describe('affectedInstances', () => {
  it('returns nothing for mode "none"', () => {
    expect(affectedInstances(instances, 't1', 'none')).toEqual([])
  })

  it('returns every live instance of the template for mode "all"', () => {
    expect(affectedInstances(instances, 't1', 'all').map((i) => i.id)).toEqual(['a', 'b'])
  })

  it('returns only uncustomised instances for mode "unmodified"', () => {
    expect(affectedInstances(instances, 't1', 'unmodified').map((i) => i.id)).toEqual(['a'])
  })

  it('never touches another template', () => {
    expect(affectedInstances(instances, 't1', 'all').some((i) => i.id === 'c')).toBe(false)
  })
})

describe('applyDurationChange', () => {
  it('produces no updates for mode "none"', () => {
    expect(applyDurationChange(routine, instances, 't1', 120, 'none')).toEqual({ updates: [], clamped: [] })
  })

  it('sets the new duration and clears the custom flag', () => {
    const { updates } = applyDurationChange(routine, instances, 't1', 120, 'all')
    expect(updates).toEqual([
      { id: 'a', durationMin: 120, customDuration: false },
      { id: 'b', durationMin: 120, customDuration: false },
    ])
  })

  it('skips customised instances in mode "unmodified"', () => {
    const { updates } = applyDurationChange(routine, instances, 't1', 120, 'unmodified')
    expect(updates.map((u) => u.id)).toEqual(['a'])
  })

  it('clamps a duration that would run past the day end and reports it', () => {
    const late = [inst({ id: 'x', startMin: 1350 as Min, durationMin: 30 })]
    const { updates, clamped } = applyDurationChange(routine, late, 't1', 180, 'all')
    // dayEnd 1410 − start 1350 = 60 minutes of room.
    expect(updates).toEqual([{ id: 'x', durationMin: 60, customDuration: false }])
    expect(clamped).toEqual(['x'])
  })

  it('respects a per-day bound override when clamping', () => {
    const bounded = { ...routine, dayOverrides: { 0: { end: 1200 as Min } } }
    const late = [inst({ id: 'x', startMin: 1140 as Min, durationMin: 30 })]
    const { updates, clamped } = applyDurationChange(bounded, late, 't1', 180, 'all')
    expect(updates).toEqual([{ id: 'x', durationMin: 60, customDuration: false }])
    expect(clamped).toEqual(['x'])
  })

  it('rejects a duration that is not a multiple of the slot', () => {
    expect(() => applyDurationChange(routine, instances, 't1', 45, 'all')).toThrow(/multiple of 30/i)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/domain/propagation.test.ts`
Expected: FAIL — `Failed to resolve import "./propagation"`.

- [ ] **Step 3: Implement `src/domain/propagation.ts`**

```ts
import { dayBounds } from './collision'
import { SLOT } from './time'
import type { Instance, Routine } from './types'

export type PropagationMode = 'all' | 'unmodified' | 'none'

export type DurationUpdate = {
  id: string
  durationMin: number
  customDuration: boolean
}

/**
 * Which instances a template duration change would touch.
 * "unmodified" relies on the stored `customDuration` flag rather than comparing
 * against the template, because the template's own duration is what is moving.
 */
export function affectedInstances(
  instances: Instance[],
  templateId: string,
  mode: PropagationMode,
): Instance[] {
  if (mode === 'none') return []
  return instances.filter(
    (i) =>
      i.deletedAt === null &&
      i.templateId === templateId &&
      (mode === 'all' || !i.customDuration),
  )
}

/**
 * How much room an instance has to grow: up to its day's end, but never across
 * a pinned instance. Floored onto the slot grid, so the result is always a legal
 * duration. May return 0 when there is no room at all.
 */
function roomFor(routine: Routine, instances: Instance[], instance: Instance): number {
  const nextPinnedStart = instances
    .filter(
      (other) =>
        other.deletedAt === null &&
        other.pinned &&
        other.id !== instance.id &&
        other.routineId === instance.routineId &&
        other.weekday === instance.weekday &&
        other.startMin >= instance.startMin,
    )
    .reduce((earliest, other) => Math.min(earliest, other.startMin), Infinity)

  const limit = Math.min(dayBounds(routine, instance.weekday).end, nextPinnedStart)
  return Math.max(0, Math.floor((limit - instance.startMin) / SLOT) * SLOT)
}

/**
 * Compute the updates for a template duration change.
 *
 * An instance that cannot take the full new duration — because its day ends, or
 * because a pinned instance sits in the way — is clamped to what fits and its id
 * is returned in `clamped`. An instance with no room at all gets no update and is
 * still reported, so the UI can say what it could not do.
 *
 * Pins constrain propagation for the same reason they constrain drag-and-drop:
 * the invariant is that nothing overlaps a pinned instance, and it would be
 * incoherent for `canPlace` to reject geometry that this function creates.
 */
export function applyDurationChange(
  routine: Routine,
  instances: Instance[],
  templateId: string,
  newDurationMin: number,
  mode: PropagationMode,
): { updates: DurationUpdate[]; clamped: string[] } {
  if (newDurationMin % SLOT !== 0 || newDurationMin < SLOT) {
    throw new Error(`duration must be a positive multiple of ${SLOT}`)
  }

  const updates: DurationUpdate[] = []
  const clamped: string[] = []

  // The library is global but bounds are per-routine, so only this routine's
  // instances may be measured against this routine's day.
  const mine = instances.filter((i) => i.routineId === routine.id)

  for (const instance of affectedInstances(mine, templateId, mode)) {
    const room = roomFor(routine, mine, instance)
    if (room < SLOT) {
      clamped.push(instance.id)
      continue
    }
    const duration = Math.min(newDurationMin, room)
    if (duration < newDurationMin) clamped.push(instance.id)
    updates.push({ id: instance.id, durationMin: duration, customDuration: false })
  }

  return { updates, clamped }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/domain/propagation.test.ts`
Expected: PASS, 10 tests.

- [ ] **Step 5: Run the whole domain suite and commit**

Run: `npx vitest run src/domain`
Expected: PASS, 41 tests across four files.

```bash
git add src/domain
git commit -m "feat(domain): template duration propagation with bounds clamping"
```

---

## Task 5b: Domain hardening

**Files:**
- Modify: `src/domain/collision.ts`, `src/domain/layout.ts`, `src/domain/propagation.ts`
- Test: `src/domain/collision.test.ts`, `src/domain/layout.test.ts`, `src/domain/propagation.test.ts` (extend)

Four correctness bugs found by review of Tasks 2–5, each with a confirmed failing input. The implementation code in Tasks 3, 4 and 5 above has already been corrected — apply those corrected versions, then add the regression tests below.

The bugs, for the record:

1. **`canPlace` accepted `duration <= 0`.** `0 % 30 === 0` and `-60 % 30 === 0` both pass the alignment check, and `overlaps()` on a zero- or negative-length span is always `false` — so a negative-duration placement landing inside a pinned block returned `ok: true`. A resize handle dragged to zero height produces exactly this.
2. **Propagation clamping produced invalid durations.** `room` was used raw, so an instance sitting at or past its day's end yielded `0`, a negative number, or an off-grid value like `5`. Reachable whenever a user shortens `dayEnd` after placing instances.
3. **Propagation ignored pins.** It could grow an instance straight across a pinned block — geometry `canPlace` rejects. Two entry points disagreeing about the same invariant.
4. **`assignLanes` ignored `weekday`.** Two instances on different days at the same time were laid out as a half-width overlapping pair.

- [ ] **Step 1: Write the failing regression tests**

Append to `src/domain/collision.test.ts`:

```ts
describe('canPlace duration validation', () => {
  it('rejects a zero-length placement', () => {
    expect(canPlace(routine, [], { weekday: 0 as Weekday, start: 600 as Min, duration: 0 }))
      .toEqual({ ok: false, reason: 'invalid-duration', blockers: [] })
  })

  it('rejects a negative-length placement instead of letting it pass the pinned check', () => {
    const pinned = [inst({ id: 'p', pinned: true, startMin: 540 as Min, durationMin: 120 })]
    expect(canPlace(routine, pinned, { weekday: 0 as Weekday, start: 600 as Min, duration: -60 }))
      .toEqual({ ok: false, reason: 'invalid-duration', blockers: [] })
  })

  it('rejects an unaligned duration', () => {
    expect(canPlace(routine, [], { weekday: 0 as Weekday, start: 600 as Min, duration: 45 }))
      .toEqual({ ok: false, reason: 'unaligned', blockers: [] })
  })
})

describe('canPlace with ignoreId', () => {
  it('lets an instance grow in place without conflicting with itself', () => {
    const existing = [inst({ id: 'a', startMin: 600 as Min, durationMin: 60 })]
    expect(canPlace(routine, existing, { weekday: 0 as Weekday, start: 600 as Min, duration: 120, ignoreId: 'a' }))
      .toEqual({ ok: true, overlapping: [] })
  })

  it('still blocks on a pinned neighbour while ignoring itself', () => {
    const existing = [
      inst({ id: 'a', startMin: 600 as Min, durationMin: 60 }),
      inst({ id: 'p', startMin: 720 as Min, durationMin: 60, pinned: true }),
    ]
    const result = canPlace(routine, existing, { weekday: 0 as Weekday, start: 600 as Min, duration: 180, ignoreId: 'a' })
    expect(result.ok).toBe(false)
    expect(result.ok === false && result.reason).toBe('pinned-conflict')
  })
})

describe('soft deletes beat pins', () => {
  it('does not let a deleted pinned instance block a placement', () => {
    const ghost = [inst({ id: 'p', pinned: true, deletedAt: 1 })]
    expect(canPlace(routine, ghost, { weekday: 0 as Weekday, start: 630 as Min, duration: 60 }))
      .toEqual({ ok: true, overlapping: [] })
  })
})

describe('fitsInBounds at the exact start boundary', () => {
  it('accepts a span starting exactly at the day start', () => {
    expect(fitsInBounds(routine, 5 as Weekday, { start: 600 as Min, duration: 60 })).toBe(true)
  })

  it('rejects a span starting one slot before the day start', () => {
    expect(fitsInBounds(routine, 5 as Weekday, { start: 570 as Min, duration: 60 })).toBe(false)
  })
})
```

Append to `src/domain/layout.test.ts`:

```ts
describe('assignLanes across weekdays', () => {
  it('never shares a lane between two weekdays', () => {
    const monday = { ...inst('mon', 600, 60), weekday: 0 as Weekday }
    const tuesday = { ...inst('tue', 600, 60), weekday: 1 as Weekday }
    const result = assignLanes([monday, tuesday])
    expect(result.map((r) => [r.instance.id, r.lane, r.lanes])).toEqual([
      ['mon', 0, 1],
      ['tue', 0, 1],
    ])
  })
})

describe('assignLanes with three concurrent instances', () => {
  it('reports a cluster width of three', () => {
    const result = assignLanes([inst('a', 600, 90), inst('b', 630, 90), inst('c', 660, 90)])
    expect(result.map((r) => [r.instance.id, r.lane, r.lanes])).toEqual([
      ['a', 0, 3],
      ['b', 1, 3],
      ['c', 2, 3],
    ])
  })
})

describe('assignLanes ignores deleted instances when sizing a cluster', () => {
  it('leaves a live instance full width beside a deleted overlapper', () => {
    const deleted = { ...inst('ghost', 600, 60), deletedAt: 1 }
    const result = assignLanes([inst('live', 600, 60), deleted])
    expect(result.map((r) => [r.instance.id, r.lane, r.lanes])).toEqual([['live', 0, 1]])
  })
})
```

Append to `src/domain/propagation.test.ts`:

```ts
describe('applyDurationChange clamping edge cases', () => {
  it('skips an instance with no room at all rather than writing a zero duration', () => {
    const bounded = { ...routine, dayOverrides: { 0: { end: 600 as Min } } }
    const stuck = [inst({ id: 'x', startMin: 600 as Min, durationMin: 30 })]
    expect(applyDurationChange(bounded, stuck, 't1', 120, 'all'))
      .toEqual({ updates: [], clamped: ['x'] })
  })

  it('never produces a negative duration', () => {
    const bounded = { ...routine, dayOverrides: { 0: { end: 600 as Min } } }
    const past = [inst({ id: 'x', startMin: 660 as Min, durationMin: 30 })]
    const { updates } = applyDurationChange(bounded, past, 't1', 120, 'all')
    expect(updates).toEqual([])
  })

  it('floors the clamped duration onto the slot grid', () => {
    const bounded = { ...routine, dayOverrides: { 0: { end: 1265 as Min } } }
    const odd = [inst({ id: 'x', startMin: 1200 as Min, durationMin: 30 })]
    const { updates } = applyDurationChange(bounded, odd, 't1', 180, 'all')
    // 1265 − 1200 = 65 minutes of room, floored to 60.
    expect(updates).toEqual([{ id: 'x', durationMin: 60, customDuration: false }])
  })
})

describe('applyDurationChange respects pins', () => {
  it('clamps growth at the next pinned instance', () => {
    const week = [
      inst({ id: 'a', startMin: 600 as Min, durationMin: 30 }),
      inst({ id: 'p', templateId: 't9', startMin: 690 as Min, durationMin: 60, pinned: true }),
    ]
    const { updates, clamped } = applyDurationChange(routine, week, 't1', 180, 'all')
    expect(updates).toEqual([{ id: 'a', durationMin: 90, customDuration: false }])
    expect(clamped).toEqual(['a'])
  })

  it('ignores a pinned instance that starts before the one being grown', () => {
    const week = [
      inst({ id: 'p', templateId: 't9', startMin: 480 as Min, durationMin: 60, pinned: true }),
      inst({ id: 'a', startMin: 600 as Min, durationMin: 30 }),
    ]
    const { updates } = applyDurationChange(routine, week, 't1', 120, 'all')
    expect(updates).toEqual([{ id: 'a', durationMin: 120, customDuration: false }])
  })
})

describe('applyDurationChange is scoped to one routine', () => {
  it('never touches an instance belonging to another routine', () => {
    const foreign = [inst({ id: 'other', routineId: 'r2', startMin: 1380 as Min })]
    expect(applyDurationChange(routine, foreign, 't1', 120, 'all'))
      .toEqual({ updates: [], clamped: [] })
  })
})
```

Replace the tautological ordering assertion in `src/domain/time.test.ts`. The current line `expect(1470).toBeGreaterThan(1380)` compares two literals and exercises no module code. Change that test body to:

```ts
  it('wraps past midnight for display but keeps ordering intact', () => {
    expect(format(1470 as Min)).toBe('00:30')
    expect(format(1440 as Min)).toBe('00:00')
    // The whole reason integers are used: 00:30 sorts after 23:00.
    expect(add(parse('23:00'), 90)).toBeGreaterThan(parse('23:00'))
    expect(format(add(parse('23:00'), 90) as Min)).toBe('00:30')
  })
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/domain`
Expected: FAIL. Specifically `invalid-duration` cases fail because the reason does not exist yet, the cross-weekday lane test fails with `lanes: 2`, and the clamping tests fail with `durationMin: 0` and `-60`.

- [ ] **Step 3: Apply the corrected implementations**

Take the corrected `canPlace` and `PlacementResult` from Task 3, the corrected `assignLanes` from Task 4, and the corrected `applyDurationChange` plus new `roomFor` helper from Task 5. All three are already written out in full in those tasks above.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/domain && npm run typecheck`
Expected: PASS, 58 tests across four files (time 9, collision 24, layout 9, propagation 16); typecheck silent.

- [ ] **Step 5: Commit**

```bash
git add src/domain
git commit -m "fix(domain): reject invalid durations, scope propagation, respect pins in lanes"
```

---

## Task 6: Dexie schema

**Files:**
- Create: `src/data/db.ts`
- Test: `src/data/db.test.ts`

- [ ] **Step 1: Write the failing test**

`src/data/db.test.ts`:
```ts
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import type { Min, Weekday } from '@/domain/types'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe('db', () => {
  it('exposes the three tables', () => {
    expect(db.templates).toBeDefined()
    expect(db.routines).toBeDefined()
    expect(db.instances).toBeDefined()
  })

  it('round-trips a template', async () => {
    await db.templates.add({
      id: 't1', name: 'Piano', icon: '🎹', color: '#EC4899',
      defaultDurationMin: 60, archived: false,
      updatedAt: 1, deletedAt: null, dirty: true,
    })
    const found = await db.templates.get('t1')
    expect(found?.name).toBe('Piano')
  })

  it('queries instances by routine and weekday through the compound index', async () => {
    const base = {
      routineId: 'r1', templateId: 't1', startMin: 600 as Min, durationMin: 60,
      customDuration: false, pinned: false,
      updatedAt: 1, deletedAt: null, dirty: true,
    }
    await db.instances.bulkAdd([
      { ...base, id: 'a', weekday: 0 as Weekday },
      { ...base, id: 'b', weekday: 1 as Weekday },
    ])
    const monday = await db.instances.where('[routineId+weekday]').equals(['r1', 0]).toArray()
    expect(monday.map((i) => i.id)).toEqual(['a'])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/data/db.test.ts`
Expected: FAIL — `Failed to resolve import "./db"`.

- [ ] **Step 3: Implement `src/data/db.ts`**

```ts
import Dexie, { type Table } from 'dexie'
import type { Instance, Routine, Template } from '@/domain/types'

class CalendizerDB extends Dexie {
  templates!: Table<Template, string>
  routines!: Table<Routine, string>
  instances!: Table<Instance, string>

  constructor() {
    super('calendizer')
    this.version(1).stores({
      // `deletedAt` is filtered in JS rather than indexed: nulls do not index in
      // IndexedDB, and the row counts here are in the hundreds.
      templates: 'id, archived, updatedAt',
      routines: 'id, isActive, updatedAt',
      instances: 'id, routineId, templateId, [routineId+weekday], updatedAt',
    })
  }
}

export const db = new CalendizerDB()
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/data/db.test.ts`
Expected: PASS, 3 tests. `fake-indexeddb/auto` from `vitest.setup.ts` provides the backing store.

- [ ] **Step 5: Commit**

```bash
git add src/data
git commit -m "feat(data): dexie schema for templates, routines, and instances"
```

---

## Task 7: Repository

**Files:**
- Create: `src/data/repo.ts`
- Test: `src/data/repo.test.ts`

The only module that mutates storage. Every write stamps `updatedAt` and `dirty: true` so v2's sync engine has a change set without any UI changes.

- [ ] **Step 1: Write the failing tests**

`src/data/repo.test.ts`:
```ts
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import * as repo from './repo'
import type { Min, Weekday } from '@/domain/types'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

async function fixture() {
  const routine = await repo.createRoutine({ name: 'Test', timezone: 'Europe/Prague' })
  const template = await repo.createTemplate({
    name: 'Piano', icon: '🎹', color: '#EC4899', defaultDurationMin: 60,
  })
  return { routine, template }
}

describe('createTemplate', () => {
  it('stamps the row as dirty and undeleted', async () => {
    const { template } = await fixture()
    expect(template.dirty).toBe(true)
    expect(template.deletedAt).toBeNull()
    expect(template.updatedAt).toBeGreaterThan(0)
  })
})

describe('createRoutine', () => {
  it('generates a public token distinct from the id', async () => {
    const { routine } = await fixture()
    expect(routine.publicToken).toHaveLength(32)
    expect(routine.publicToken).not.toBe(routine.id)
  })

  it('makes the first routine active and deactivates the previous one', async () => {
    const { routine } = await fixture()
    const second = await repo.createRoutine({ name: 'Winter', timezone: 'Europe/Prague' })
    expect(second.isActive).toBe(true)
    expect((await db.routines.get(routine.id))?.isActive).toBe(false)
  })
})

describe('addInstance', () => {
  it('seeds duration from the template and marks it uncustomised', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 600 as Min,
    })
    expect(instance.durationMin).toBe(60)
    expect(instance.customDuration).toBe(false)
    expect(instance.pinned).toBe(false)
  })

  it('refuses to place onto a pinned instance', async () => {
    const { routine, template } = await fixture()
    const first = await repo.addInstance({
      routineId: routine.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.setPinned(first.id, true)
    await expect(
      repo.addInstance({
        routineId: routine.id, templateId: template.id,
        weekday: 0 as Weekday, startMin: 630 as Min,
      }),
    ).rejects.toThrow(/pinned/i)
  })

  it('allows an overlap with a free instance', async () => {
    const { routine, template } = await fixture()
    await repo.addInstance({
      routineId: routine.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await expect(
      repo.addInstance({
        routineId: routine.id, templateId: template.id,
        weekday: 0 as Weekday, startMin: 630 as Min,
      }),
    ).resolves.toBeDefined()
  })

  it('refuses a placement outside the day bounds', async () => {
    const { routine, template } = await fixture()
    await expect(
      repo.addInstance({
        routineId: routine.id, templateId: template.id,
        weekday: 0 as Weekday, startMin: 0 as Min,
      }),
    ).rejects.toThrow(/bounds/i)
  })
})

describe('moveInstance', () => {
  it('refuses to move a pinned instance', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.setPinned(instance.id, true)
    await expect(repo.moveInstance(instance.id, 1 as Weekday, 600 as Min)).rejects.toThrow(/pinned/i)
  })
})

describe('resizeInstance', () => {
  it('marks the instance customised', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.resizeInstance(instance.id, 90)
    const updated = await db.instances.get(instance.id)
    expect(updated?.durationMin).toBe(90)
    expect(updated?.customDuration).toBe(true)
  })
})

describe('resetInstanceDuration', () => {
  it('restores the template default and clears the custom flag', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.resizeInstance(instance.id, 90)
    await repo.resetInstanceDuration(instance.id)
    const updated = await db.instances.get(instance.id)
    expect(updated?.durationMin).toBe(60)
    expect(updated?.customDuration).toBe(false)
  })
})

describe('changeTemplateDuration', () => {
  it('applies across every routine, honouring each routine\'s bounds', async () => {
    const { routine, template } = await fixture()
    const other = await repo.createRoutine({ name: 'Other', timezone: 'Europe/Prague' })
    const a = await repo.addInstance({
      routineId: routine.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 600 as Min,
    })
    const b = await repo.addInstance({
      routineId: other.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 660 as Min,
    })
    await repo.changeTemplateDuration(template.id, 120, 'all')
    expect((await db.templates.get(template.id))?.defaultDurationMin).toBe(120)
    expect((await db.instances.get(a.id))?.durationMin).toBe(120)
    expect((await db.instances.get(b.id))?.durationMin).toBe(120)
  })

  it('leaves instances untouched in mode "none"', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.changeTemplateDuration(template.id, 120, 'none')
    expect((await db.templates.get(template.id))?.defaultDurationMin).toBe(120)
    expect((await db.instances.get(instance.id))?.durationMin).toBe(60)
  })
})

describe('deleteTemplate', () => {
  it('soft-deletes the template and cascades to its instances', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.deleteTemplate(template.id)
    expect((await db.templates.get(template.id))?.deletedAt).toBeGreaterThan(0)
    expect((await db.instances.get(instance.id))?.deletedAt).toBeGreaterThan(0)
  })
})

describe('duplicateRoutine', () => {
  it('copies instances but shares the template library', async () => {
    const { routine, template } = await fixture()
    await repo.addInstance({
      routineId: routine.id, templateId: template.id,
      weekday: 0 as Weekday, startMin: 600 as Min,
    })
    const copy = await repo.duplicateRoutine(routine.id, 'Copy')
    const copied = await db.instances.where('routineId').equals(copy.id).toArray()
    expect(copied).toHaveLength(1)
    expect(copied[0]!.templateId).toBe(template.id)
    expect(copy.publicToken).not.toBe(routine.publicToken)
    expect(await db.templates.count()).toBe(1)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/data/repo.test.ts`
Expected: FAIL — `Failed to resolve import "./repo"`.

- [ ] **Step 3: Implement `src/data/repo.ts`**

```ts
import { canPlace } from '@/domain/collision'
import { applyDurationChange, type PropagationMode } from '@/domain/propagation'
import type { Instance, Min, Routine, Template, Weekday } from '@/domain/types'
import { db } from './db'

const now = () => Date.now()
const newId = () => crypto.randomUUID()
const newToken = () => crypto.randomUUID().replace(/-/g, '')

/** Every write goes through this so v2's sync engine has a change set. */
function touched<T extends object>(patch: T) {
  return { ...patch, updatedAt: now(), dirty: true }
}

async function liveInstances(routineId: string): Promise<Instance[]> {
  const rows = await db.instances.where('routineId').equals(routineId).toArray()
  return rows.filter((i) => i.deletedAt === null)
}

async function requireRoutine(id: string): Promise<Routine> {
  const routine = await db.routines.get(id)
  if (!routine) throw new Error(`routine not found: ${id}`)
  return routine
}

async function requireInstance(id: string): Promise<Instance> {
  const instance = await db.instances.get(id)
  if (!instance) throw new Error(`instance not found: ${id}`)
  return instance
}

// ---------------------------------------------------------------- templates

export async function createTemplate(input: {
  name: string
  icon: string
  color: string
  defaultDurationMin: number
}): Promise<Template> {
  const template: Template = {
    id: newId(),
    ...input,
    archived: false,
    ...touched({}),
    deletedAt: null,
  }
  await db.templates.add(template)
  return template
}

export async function updateTemplate(
  id: string,
  patch: Partial<Pick<Template, 'name' | 'icon' | 'color' | 'archived'>>,
): Promise<void> {
  await db.templates.update(id, touched(patch))
}

/**
 * Change a template's default duration and propagate to instances across
 * every routine, since the library is global but bounds are per-routine.
 * Returns the ids of instances whose new duration had to be clamped to fit.
 */
export async function changeTemplateDuration(
  templateId: string,
  newDurationMin: number,
  mode: PropagationMode,
): Promise<{ clamped: string[] }> {
  const routines = (await db.routines.toArray()).filter((r) => r.deletedAt === null)
  const clamped: string[] = []

  await db.transaction('rw', db.templates, db.instances, async () => {
    await db.templates.update(templateId, touched({ defaultDurationMin: newDurationMin }))

    for (const routine of routines) {
      const instances = await liveInstances(routine.id)
      const result = applyDurationChange(routine, instances, templateId, newDurationMin, mode)
      clamped.push(...result.clamped)
      for (const update of result.updates) {
        await db.instances.update(update.id, touched({
          durationMin: update.durationMin,
          customDuration: update.customDuration,
        }))
      }
    }
  })

  return { clamped }
}

export async function deleteTemplate(id: string): Promise<void> {
  const deletedAt = now()
  await db.transaction('rw', db.templates, db.instances, async () => {
    await db.templates.update(id, touched({ deletedAt }))
    const affected = await db.instances.where('templateId').equals(id).toArray()
    for (const instance of affected) {
      await db.instances.update(instance.id, touched({ deletedAt }))
    }
  })
}

// ----------------------------------------------------------------- routines

export async function createRoutine(input: {
  name: string
  timezone?: string
}): Promise<Routine> {
  const routine: Routine = {
    id: newId(),
    name: input.name,
    timezone: input.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    dayStart: 480 as Min,
    dayEnd: 1410 as Min,
    dayOverrides: {},
    suggesterMode: 'tap-slot',
    publicToken: newToken(),
    isActive: true,
    ...touched({}),
    deletedAt: null,
  }
  await db.transaction('rw', db.routines, async () => {
    const others = await db.routines.toArray()
    for (const other of others) {
      if (other.isActive) await db.routines.update(other.id, touched({ isActive: false }))
    }
    await db.routines.add(routine)
  })
  return routine
}

export async function updateRoutine(
  id: string,
  patch: Partial<Pick<Routine, 'name' | 'dayStart' | 'dayEnd' | 'dayOverrides' | 'timezone' | 'suggesterMode'>>,
): Promise<void> {
  await db.routines.update(id, touched(patch))
}

export async function setActiveRoutine(id: string): Promise<void> {
  await db.transaction('rw', db.routines, async () => {
    for (const routine of await db.routines.toArray()) {
      const shouldBeActive = routine.id === id
      if (routine.isActive !== shouldBeActive) {
        await db.routines.update(routine.id, touched({ isActive: shouldBeActive }))
      }
    }
  })
}

export async function duplicateRoutine(id: string, name: string): Promise<Routine> {
  const source = await requireRoutine(id)
  const copy: Routine = {
    ...source,
    id: newId(),
    name,
    publicToken: newToken(),
    isActive: true,
    ...touched({}),
    deletedAt: null,
  }
  await db.transaction('rw', db.routines, db.instances, async () => {
    for (const routine of await db.routines.toArray()) {
      if (routine.isActive) await db.routines.update(routine.id, touched({ isActive: false }))
    }
    await db.routines.add(copy)
    const sourceInstances = await liveInstances(id)
    await db.instances.bulkAdd(
      sourceInstances.map((i) => ({ ...i, id: newId(), routineId: copy.id, ...touched({}), deletedAt: null })),
    )
  })
  return copy
}

export async function deleteRoutine(id: string): Promise<void> {
  const deletedAt = now()
  await db.transaction('rw', db.routines, db.instances, async () => {
    await db.routines.update(id, touched({ deletedAt, isActive: false }))
    for (const instance of await liveInstances(id)) {
      await db.instances.update(instance.id, touched({ deletedAt }))
    }
  })
}

// ---------------------------------------------------------------- instances

function assertPlaceable(
  routine: Routine,
  instances: Instance[],
  placement: { weekday: Weekday; start: Min; duration: number; ignoreId?: string },
): void {
  const result = canPlace(routine, instances, placement)
  if (result.ok) return
  const messages = {
    'out-of-bounds': 'placement is outside the day bounds',
    'unaligned': 'placement is not aligned to the 30-minute grid',
    'invalid-duration': 'duration must be at least 30 minutes',
  } as const
  throw new Error(messages[result.reason])
}

export async function addInstance(input: {
  routineId: string
  templateId: string
  weekday: Weekday
  startMin: Min
  durationMin?: number
}): Promise<Instance> {
  const routine = await requireRoutine(input.routineId)
  const template = await db.templates.get(input.templateId)
  if (!template) throw new Error(`template not found: ${input.templateId}`)

  const durationMin = input.durationMin ?? template.defaultDurationMin
  assertPlaceable(routine, await liveInstances(routine.id), {
    weekday: input.weekday, start: input.startMin, duration: durationMin,
  })

  const instance: Instance = {
    id: newId(),
    routineId: input.routineId,
    templateId: input.templateId,
    weekday: input.weekday,
    startMin: input.startMin,
    durationMin,
    customDuration: input.durationMin !== undefined && input.durationMin !== template.defaultDurationMin,
    pinned: false,
    ...touched({}),
    deletedAt: null,
  }
  await db.instances.add(instance)
  return instance
}

export async function moveInstance(id: string, weekday: Weekday, startMin: Min): Promise<void> {
  const instance = await requireInstance(id)
  if (instance.pinned) throw new Error('cannot move a pinned instance; unpin it first')
  const routine = await requireRoutine(instance.routineId)
  assertPlaceable(routine, await liveInstances(routine.id), {
    weekday, start: startMin, duration: instance.durationMin, ignoreId: id,
  })
  await db.instances.update(id, touched({ weekday, startMin }))
}

export async function resizeInstance(id: string, durationMin: number): Promise<void> {
  const instance = await requireInstance(id)
  const routine = await requireRoutine(instance.routineId)
  assertPlaceable(routine, await liveInstances(routine.id), {
    weekday: instance.weekday, start: instance.startMin, duration: durationMin, ignoreId: id,
  })
  await db.instances.update(id, touched({ durationMin, customDuration: true }))
}

export async function resetInstanceDuration(id: string): Promise<void> {
  const instance = await requireInstance(id)
  const template = await db.templates.get(instance.templateId)
  if (!template) throw new Error(`template not found: ${instance.templateId}`)
  await db.instances.update(id, touched({
    durationMin: template.defaultDurationMin,
    customDuration: false,
  }))
}

export async function setPinned(id: string, pinned: boolean): Promise<void> {
  await db.instances.update(id, touched({ pinned }))
}

export async function deleteInstance(id: string): Promise<void> {
  await db.instances.update(id, touched({ deletedAt: now() }))
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/data/repo.test.ts && npm run typecheck`
Expected: PASS, 14 tests; typecheck silent.

- [ ] **Step 5: Commit**

```bash
git add src/data
git commit -m "feat(data): repository with pinned protection and cascading soft deletes"
```

---

## Task 8: First-run seed

**Files:**
- Create: `src/data/seed.ts`
- Test: `src/data/seed.test.ts`

Seeds the original spreadsheet's routine on first run. This doubles as the golden fixture for later tests, per spec §12 — real data catches real regressions.

- [ ] **Step 1: Write the failing tests**

`src/data/seed.test.ts`:
```ts
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db'
import { seedIfEmpty } from './seed'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

describe('seedIfEmpty', () => {
  it('creates the default routine and library', async () => {
    await seedIfEmpty()
    expect(await db.routines.count()).toBe(1)
    expect(await db.templates.count()).toBe(16)
    const routine = (await db.routines.toArray())[0]!
    expect(routine.isActive).toBe(true)
    expect(routine.dayStart).toBe(480)
    expect(routine.dayEnd).toBe(1440)
  })

  it('pins the morning stack on all seven days', async () => {
    await seedIfEmpty()
    const wake = (await db.templates.toArray()).find((t) => t.name === 'Wake up / walk')!
    const placed = (await db.instances.toArray()).filter((i) => i.templateId === wake.id)
    expect(placed).toHaveLength(7)
    expect(placed.every((i) => i.pinned)).toBe(true)
    expect(placed.every((i) => i.startMin === 510)).toBe(true)
  })

  it('places the evening work block flush against the day end', async () => {
    await seedIfEmpty()
    const work = (await db.templates.toArray()).find((t) => t.name === 'Work')!
    const placed = (await db.instances.toArray()).filter((i) => i.templateId === work.id)
    expect(placed).toHaveLength(5) // Mon–Fri
    expect(placed.every((i) => i.startMin + i.durationMin === 1440)).toBe(true)
  })

  it('is idempotent', async () => {
    await seedIfEmpty()
    await seedIfEmpty()
    expect(await db.routines.count()).toBe(1)
    expect(await db.templates.count()).toBe(16)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/data/seed.test.ts`
Expected: FAIL — `Failed to resolve import "./seed"`.

- [ ] **Step 3: Implement `src/data/seed.ts`**

```ts
import type { Min, Weekday } from '@/domain/types'
import { db } from './db'
import * as repo from './repo'

type SeedTemplate = { name: string; icon: string; color: string; duration: number }

const TEMPLATES: SeedTemplate[] = [
  { name: 'Wake up / walk',  icon: '🚶', color: '#16A34A', duration: 30 },
  { name: 'Kardio / sprcha', icon: '🚿', color: '#DC2626', duration: 30 },
  { name: 'Breakfast',       icon: '🍳', color: '#78350F', duration: 30 },
  { name: 'Lunch',           icon: '🥗', color: '#92400E', duration: 30 },
  { name: 'Dinner',          icon: '🍽️', color: '#78350F', duration: 30 },
  { name: 'Work',            icon: '💼', color: '#2563EB', duration: 240 },
  { name: 'Book',            icon: '📖', color: '#A3E635', duration: 60 },
  { name: 'Piano',           icon: '🎹', color: '#EC4899', duration: 60 },
  { name: 'Brusle',          icon: '⛸️', color: '#B388FF', duration: 60 },
  { name: 'Hrazda',          icon: '🤸', color: '#F87171', duration: 90 },
  { name: 'PT lesson',       icon: '🏋️', color: '#38BDF8', duration: 60 },
  { name: 'Meditace',        icon: '🧘', color: '#0E7490', duration: 30 },
  { name: 'Chess study',     icon: '♟️', color: '#E879F9', duration: 60 },
  { name: 'YNAB',            icon: '💰', color: '#7C3AED', duration: 30 },
  { name: 'Beach',           icon: '🏖️', color: '#FBBF24', duration: 120 },
  { name: 'FUHA prod',       icon: '🎬', color: '#34D399', duration: 120 },
]

const ALL_DAYS: Weekday[] = [0, 1, 2, 3, 4, 5, 6]
const WEEKDAYS_ONLY: Weekday[] = [0, 1, 2, 3, 4]

type SeedPlacement = { template: string; days: Weekday[]; start: number; pinned?: boolean }

const PLACEMENTS: SeedPlacement[] = [
  { template: 'Wake up / walk',  days: ALL_DAYS,       start: 510,  pinned: true },  // 08:30
  { template: 'Kardio / sprcha', days: ALL_DAYS,       start: 540,  pinned: true },  // 09:00
  { template: 'Breakfast',       days: ALL_DAYS,       start: 570,  pinned: true },  // 09:30
  { template: 'Work',            days: WEEKDAYS_ONLY,  start: 1200, pinned: true },  // 20:00–24:00
  { template: 'Brusle',          days: [0],            start: 1020 },                 // Po 17:00
  { template: 'Hrazda',          days: [3],            start: 900 },                  // Čt 15:00
  { template: 'FUHA prod',       days: [6],            start: 660 },                  // Ne 11:00
  { template: 'PT lesson',       days: [6],            start: 930 },                  // Ne 15:30
  { template: 'Hrazda',          days: [6],            start: 1050 },                 // Ne 17:30
]

/**
 * Populate the database on first run with the routine this app replaces.
 * No-op when any routine already exists.
 */
export async function seedIfEmpty(): Promise<void> {
  if ((await db.routines.count()) > 0) return

  const routine = await repo.createRoutine({ name: 'Default' })
  // The evening work block runs to midnight, so this routine's day ends at 24:00.
  await repo.updateRoutine(routine.id, { dayEnd: 1440 as Min })

  const byName = new Map<string, string>()
  for (const t of TEMPLATES) {
    const created = await repo.createTemplate({
      name: t.name, icon: t.icon, color: t.color, defaultDurationMin: t.duration,
    })
    byName.set(t.name, created.id)
  }

  for (const placement of PLACEMENTS) {
    const templateId = byName.get(placement.template)
    if (!templateId) throw new Error(`seed placement references unknown template: ${placement.template}`)
    for (const weekday of placement.days) {
      const instance = await repo.addInstance({
        routineId: routine.id,
        templateId,
        weekday,
        startMin: placement.start as Min,
      })
      if (placement.pinned) await repo.setPinned(instance.id, true)
    }
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/data/seed.test.ts`
Expected: PASS, 4 tests.

If placements are rejected with "outside the day bounds", the cause is `updateRoutine` not having been awaited before instances are added — `addInstance` reads the routine fresh on every call.

- [ ] **Step 5: Commit**

```bash
git add src/data
git commit -m "feat(data): seed the default routine from the original spreadsheet"
```

---

## Task 8b: Data layer hardening

**Files:**
- Modify: `src/data/db.ts`, `src/data/repo.ts`, `src/data/seed.ts`
- Test: `src/data/repo.test.ts`, `src/data/seed.test.ts` (extend)

Ten correctness bugs found by review of Tasks 6–8, each with a confirmed reproducing call sequence. The theme is that the repo validated *placement* thoroughly and validated *everything else* not at all — soft-deleted rows were accepted as live, and three mutation paths reached the database without going through `canPlace`.

- [ ] **Step 1: Write the failing regression tests**

Append to `src/data/repo.test.ts`:

```ts
describe('deleteRoutine', () => {
  it('cascades to its instances and leaves other routines alone', async () => {
    const { routine, template } = await fixture()
    const other = await repo.createRoutine({ name: 'Other' })
    const mine = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    const theirs = await repo.addInstance({
      routineId: other.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })

    await repo.deleteRoutine(routine.id)
    expect((await db.instances.get(mine.id))?.deletedAt).toBeGreaterThan(0)
    expect((await db.instances.get(theirs.id))?.deletedAt).toBeNull()
  })

  it('promotes another live routine so one is always active', async () => {
    const { routine } = await fixture()
    const other = await repo.createRoutine({ name: 'Other' })   // other is now active
    await repo.deleteRoutine(other.id)

    const live = (await db.routines.toArray()).filter((r) => r.deletedAt === null)
    expect(live.filter((r) => r.isActive)).toHaveLength(1)
    expect(live.find((r) => r.isActive)?.id).toBe(routine.id)
  })

  it('leaves no active routine only when none remain', async () => {
    const { routine } = await fixture()
    await repo.deleteRoutine(routine.id)
    const live = (await db.routines.toArray()).filter((r) => r.deletedAt === null)
    expect(live).toHaveLength(0)
  })
})

describe('setActiveRoutine', () => {
  it('switches the active routine', async () => {
    const { routine } = await fixture()
    const other = await repo.createRoutine({ name: 'Other' })
    await repo.setActiveRoutine(routine.id)
    expect((await db.routines.get(routine.id))?.isActive).toBe(true)
    expect((await db.routines.get(other.id))?.isActive).toBe(false)
  })

  it('refuses to activate a deleted routine', async () => {
    const { routine } = await fixture()
    const other = await repo.createRoutine({ name: 'Other' })
    await repo.deleteRoutine(routine.id)
    await expect(repo.setActiveRoutine(routine.id)).rejects.toThrow(/not found/i)
    expect((await db.routines.get(other.id))?.isActive).toBe(true)
  })

  it('refuses an unknown id without deactivating everything', async () => {
    const { routine } = await fixture()
    await expect(repo.setActiveRoutine('nope')).rejects.toThrow(/not found/i)
    expect((await db.routines.get(routine.id))?.isActive).toBe(true)
  })
})

describe('every mutation stamps updatedAt and dirty', () => {
  it('stamps on move, resize, pin, and delete', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await db.instances.update(instance.id, { dirty: false, updatedAt: 1 })

    await repo.moveInstance(instance.id, 1 as Weekday, 660 as Min)
    expect((await db.instances.get(instance.id))?.dirty).toBe(true)

    await db.instances.update(instance.id, { dirty: false })
    await repo.resizeInstance(instance.id, 90)
    expect((await db.instances.get(instance.id))?.dirty).toBe(true)

    await db.instances.update(instance.id, { dirty: false })
    await repo.setPinned(instance.id, true)
    expect((await db.instances.get(instance.id))?.dirty).toBe(true)

    await db.instances.update(instance.id, { dirty: false })
    await repo.deleteInstance(instance.id)
    const final = await db.instances.get(instance.id)
    expect(final?.dirty).toBe(true)
    expect(final?.updatedAt).toBeGreaterThan(1)
  })
})

describe('moveInstance', () => {
  it('writes the new weekday and start', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.moveInstance(instance.id, 3 as Weekday, 900 as Min)
    const moved = await db.instances.get(instance.id)
    expect([moved?.weekday, moved?.startMin]).toEqual([3, 900])
  })

  it('lets an instance move onto ground it already occupies', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await expect(repo.moveInstance(instance.id, 0 as Weekday, 630 as Min)).resolves.toBeUndefined()
  })
})

describe('setPinned', () => {
  it('pins an instance that already overlaps another', async () => {
    const { routine, template } = await fixture()
    const first = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 630 as Min,
    })
    await expect(repo.setPinned(first.id, true)).resolves.toBeUndefined()
    expect((await db.instances.get(first.id))?.pinned).toBe(true)
  })

  it('round-trips pinning and unpinning', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.setPinned(instance.id, true)
    expect((await db.instances.get(instance.id))?.pinned).toBe(true)
    await repo.setPinned(instance.id, false)
    expect((await db.instances.get(instance.id))?.pinned).toBe(false)
  })
})

describe('resetInstanceDuration validates like any other resize', () => {
  it('refuses to restore a default that would run past the day end', async () => {
    const { routine } = await fixture()
    const long = await repo.createTemplate({
      name: 'Long', icon: '📏', color: '#000', defaultDurationMin: 240,
    })
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: long.id, weekday: 0 as Weekday,
      startMin: 1350 as Min, durationMin: 60,
    })
    await expect(repo.resetInstanceDuration(instance.id)).rejects.toThrow(/bounds/i)
    expect((await db.instances.get(instance.id))?.durationMin).toBe(60)
  })
})

describe('changeTemplateDuration validates its input', () => {
  it('rejects an unaligned duration even with no live routine', async () => {
    const template = await repo.createTemplate({
      name: 'Orphan', icon: '👻', color: '#000', defaultDurationMin: 60,
    })
    await expect(repo.changeTemplateDuration(template.id, 45, 'all')).rejects.toThrow(/multiple of 30/i)
    expect((await db.templates.get(template.id))?.defaultDurationMin).toBe(60)
  })

  it('reports clamped instances', async () => {
    const { routine, template } = await fixture()
    const late = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 1350 as Min,
    })
    const { clamped } = await repo.changeTemplateDuration(template.id, 120, 'all')
    expect(clamped).toEqual([late.id])
    expect((await db.instances.get(late.id))?.durationMin).toBe(60)
  })

  it('skips customised instances in mode unmodified', async () => {
    const { routine, template } = await fixture()
    const a = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    const b = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 1 as Weekday, startMin: 600 as Min,
    })
    await repo.resizeInstance(b.id, 90)
    await repo.changeTemplateDuration(template.id, 120, 'unmodified')
    expect((await db.instances.get(a.id))?.durationMin).toBe(120)
    expect((await db.instances.get(b.id))?.durationMin).toBe(90)
  })
})

describe('deleteTemplate', () => {
  it('preserves an existing tombstone rather than restamping it', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.deleteInstance(instance.id)
    const first = (await db.instances.get(instance.id))!.deletedAt

    await new Promise((resolve) => setTimeout(resolve, 5))
    await repo.deleteTemplate(template.id)
    expect((await db.instances.get(instance.id))?.deletedAt).toBe(first)
  })

  it('cascades across every routine', async () => {
    const { routine, template } = await fixture()
    const other = await repo.createRoutine({ name: 'Other' })
    const a = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    const b = await repo.addInstance({
      routineId: other.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.deleteTemplate(template.id)
    expect((await db.instances.get(a.id))?.deletedAt).toBeGreaterThan(0)
    expect((await db.instances.get(b.id))?.deletedAt).toBeGreaterThan(0)
  })
})

describe('soft-deleted rows are not live', () => {
  it('refuses to add an instance for a deleted template', async () => {
    const { routine, template } = await fixture()
    await repo.deleteTemplate(template.id)
    await expect(
      repo.addInstance({
        routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
      }),
    ).rejects.toThrow(/not found/i)
  })

  it('refuses to mutate a deleted instance', async () => {
    const { routine, template } = await fixture()
    const instance = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.deleteInstance(instance.id)
    await expect(repo.moveInstance(instance.id, 1 as Weekday, 600 as Min)).rejects.toThrow(/not found/i)
    await expect(repo.resizeInstance(instance.id, 120)).rejects.toThrow(/not found/i)
    await expect(repo.setPinned(instance.id, true)).rejects.toThrow(/not found/i)
  })

  it('refuses to duplicate a deleted routine', async () => {
    const { routine } = await fixture()
    await repo.createRoutine({ name: 'Other' })
    await repo.deleteRoutine(routine.id)
    await expect(repo.duplicateRoutine(routine.id, 'Copy')).rejects.toThrow(/not found/i)
  })

  it('frees a deleted instance\'s slot for reuse', async () => {
    const { routine, template } = await fixture()
    const first = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.setPinned(first.id, true)
    await repo.deleteInstance(first.id)
    await expect(
      repo.addInstance({
        routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
      }),
    ).resolves.toBeDefined()
  })
})

describe('duplicateRoutine', () => {
  it('preserves pinned state and custom durations, and activates the copy', async () => {
    const { routine, template } = await fixture()
    const pinned = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 0 as Weekday, startMin: 600 as Min,
    })
    await repo.setPinned(pinned.id, true)
    const custom = await repo.addInstance({
      routineId: routine.id, templateId: template.id, weekday: 1 as Weekday, startMin: 600 as Min,
    })
    await repo.resizeInstance(custom.id, 90)

    const copy = await repo.duplicateRoutine(routine.id, 'Copy')
    const copied = await db.instances.where('routineId').equals(copy.id).toArray()

    expect(copied.filter((i) => i.pinned)).toHaveLength(1)
    expect(copied.find((i) => i.customDuration)?.durationMin).toBe(90)
    expect(copy.isActive).toBe(true)
    expect(copy.deletedAt).toBeNull()
    expect((await db.routines.get(routine.id))?.isActive).toBe(false)
  })
})
```

Append to `src/data/seed.test.ts`:

```ts
describe('seedIfEmpty golden fixture', () => {
  it('places exactly 31 instances', async () => {
    await seedIfEmpty()
    expect(await db.instances.count()).toBe(31)
  })

  it('places the named one-offs on their exact days and times', async () => {
    await seedIfEmpty()
    const byName = new Map((await db.templates.toArray()).map((t) => [t.name, t.id]))
    const instances = await db.instances.toArray()
    const at = (name: string) =>
      instances
        .filter((i) => i.templateId === byName.get(name))
        .map((i) => [i.weekday, i.startMin])
        .sort((a, b) => a[0]! - b[0]!)

    expect(at('Brusle')).toEqual([[0, 1020]])
    expect(at('Hrazda')).toEqual([[3, 900], [6, 1050]])
    expect(at('FUHA prod')).toEqual([[6, 660]])
    expect(at('PT lesson')).toEqual([[6, 930]])
  })

  it('does not duplicate instances when re-run', async () => {
    await seedIfEmpty()
    await seedIfEmpty()
    expect(await db.instances.count()).toBe(31)
  })

  it('survives two concurrent callers', async () => {
    await Promise.all([seedIfEmpty(), seedIfEmpty()])
    expect(await db.routines.count()).toBe(1)
    expect(await db.templates.count()).toBe(16)
    expect(await db.instances.count()).toBe(31)
  })
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/data`
Expected: FAIL, roughly 13 failures. Notably `duplicateRoutine` on a deleted routine returns an empty routine instead of throwing, the concurrent seed produces 2 routines and 62 instances, `deleteRoutine` leaves zero active routines, and `setActiveRoutine` happily activates a tombstone.

- [ ] **Step 3: Drop the unusable indexes in `src/data/db.ts`**

```ts
    this.version(1).stores({
      // Booleans cannot be IndexedDB keys, so `archived`, `isActive`, `dirty` and
      // `deletedAt` (nullable) are all filtered in JS instead of indexed. Row
      // counts here are in the hundreds, so it costs nothing.
      templates: 'id, updatedAt',
      routines: 'id, updatedAt',
      instances: 'id, routineId, templateId, [routineId+weekday], updatedAt',
    })
```

Indexing a boolean does not error at schema time — it fails later, at query time, with `DataError`. Declaring an index nobody can use is worse than declaring none.

- [ ] **Step 4: Harden `src/data/repo.ts`**

Add `SLOT` to the domain imports and replace the two `require*` helpers with live-aware versions:

```ts
import { canPlace } from '@/domain/collision'
import { applyDurationChange, type PropagationMode } from '@/domain/propagation'
import { SLOT } from '@/domain/time'
```

```ts
async function requireRoutine(id: string): Promise<Routine> {
  const routine = await db.routines.get(id)
  if (!routine || routine.deletedAt !== null) throw new Error(`routine not found: ${id}`)
  return routine
}

async function requireInstance(id: string): Promise<Instance> {
  const instance = await db.instances.get(id)
  if (!instance || instance.deletedAt !== null) throw new Error(`instance not found: ${id}`)
  return instance
}

async function requireTemplate(id: string): Promise<Template> {
  const template = await db.templates.get(id)
  if (!template || template.deletedAt !== null) throw new Error(`template not found: ${id}`)
  return template
}
```

A tombstone is not a row you may edit. Every mutation now goes through these, which closes the whole class of "resurrect a deleted row" bugs at one point instead of eight.

Then replace these functions:

```ts
export async function changeTemplateDuration(
  templateId: string,
  newDurationMin: number,
  mode: PropagationMode,
): Promise<{ clamped: string[] }> {
  // Validated here as well as in the domain: with no live routine the loop below
  // never runs, and an invalid duration would reach the template unchecked.
  if (newDurationMin % SLOT !== 0 || newDurationMin < SLOT) {
    throw new Error(`duration must be a positive multiple of ${SLOT}`)
  }
  await requireTemplate(templateId)

  const clamped: string[] = []
  await db.transaction('rw', db.routines, db.templates, db.instances, async () => {
    await db.templates.update(templateId, touched({ defaultDurationMin: newDurationMin }))

    const routines = (await db.routines.toArray()).filter((r) => r.deletedAt === null)
    const collected: string[] = []
    for (const routine of routines) {
      const instances = await liveInstances(routine.id)
      const result = applyDurationChange(routine, instances, templateId, newDurationMin, mode)
      collected.push(...result.clamped)
      for (const update of result.updates) {
        await db.instances.update(update.id, touched({
          durationMin: update.durationMin,
          customDuration: update.customDuration,
        }))
      }
    }
    clamped.push(...collected)
  })

  return { clamped }
}

export async function deleteTemplate(id: string): Promise<void> {
  await requireTemplate(id)
  const deletedAt = now()
  await db.transaction('rw', db.templates, db.instances, async () => {
    await db.templates.update(id, touched({ deletedAt }))
    const affected = (await db.instances.where('templateId').equals(id).toArray())
      .filter((i) => i.deletedAt === null)   // never restamp an existing tombstone
    for (const instance of affected) {
      await db.instances.update(instance.id, touched({ deletedAt }))
    }
  })
}

export async function setActiveRoutine(id: string): Promise<void> {
  await db.transaction('rw', db.routines, async () => {
    const target = await db.routines.get(id)
    if (!target || target.deletedAt !== null) throw new Error(`routine not found: ${id}`)
    for (const routine of await db.routines.toArray()) {
      const shouldBeActive = routine.id === id
      if (routine.isActive !== shouldBeActive) {
        await db.routines.update(routine.id, touched({ isActive: shouldBeActive }))
      }
    }
  })
}

export async function deleteRoutine(id: string): Promise<void> {
  const deletedAt = now()
  await db.transaction('rw', db.routines, db.instances, async () => {
    const target = await db.routines.get(id)
    if (!target || target.deletedAt !== null) throw new Error(`routine not found: ${id}`)

    await db.routines.update(id, touched({ deletedAt, isActive: false }))
    for (const instance of await liveInstances(id)) {
      await db.instances.update(instance.id, touched({ deletedAt }))
    }

    // Something must stay active, or the app has nothing to render.
    if (target.isActive) {
      const survivor = (await db.routines.toArray())
        .filter((r) => r.deletedAt === null && r.id !== id)
        .sort((a, b) => b.updatedAt - a.updatedAt)[0]
      if (survivor) await db.routines.update(survivor.id, touched({ isActive: true }))
    }
  })
}

export async function resetInstanceDuration(id: string): Promise<void> {
  const instance = await requireInstance(id)
  const template = await requireTemplate(instance.templateId)
  const routine = await requireRoutine(instance.routineId)
  // Restoring a template default is a resize like any other, and the template's
  // duration may have grown since this instance was placed.
  assertPlaceable(routine, await liveInstances(routine.id), {
    weekday: instance.weekday,
    start: instance.startMin,
    duration: template.defaultDurationMin,
    ignoreId: id,
  })
  await db.instances.update(id, touched({
    durationMin: template.defaultDurationMin,
    customDuration: false,
  }))
}

export async function setPinned(id: string, pinned: boolean): Promise<void> {
  // No geometry check: overlapping a pinned instance is legal, so pinning one
  // that already overlaps a neighbour creates nothing invalid.
  await requireInstance(id)
  await db.instances.update(id, touched({ pinned }))
}

export async function deleteInstance(id: string): Promise<void> {
  await requireInstance(id)
  await db.instances.update(id, touched({ deletedAt: now() }))
}
```

Also change `addInstance` to use `requireTemplate` in place of its inline lookup, and `duplicateRoutine` to call `requireRoutine` (which it already does — it now inherits the liveness check for free).

- [ ] **Step 5: Make `src/data/seed.ts` atomic**

Wrap the whole body and re-check the guard inside the transaction. React StrictMode double-invokes effects in development, so two concurrent calls are the normal case, not an edge case.

```ts
export async function seedIfEmpty(): Promise<void> {
  await db.transaction('rw', db.routines, db.templates, db.instances, async () => {
    // Re-checked inside the transaction: two callers can both clear an outside
    // guard before either writes, which React StrictMode reliably produces.
    const existing = (await db.routines.toArray()).filter((r) => r.deletedAt === null)
    if (existing.length > 0) return

    const routine = await repo.createRoutine({ name: 'Default' })
    await repo.updateRoutine(routine.id, { dayEnd: 1440 as Min })

    const byName = new Map<string, string>()
    for (const t of TEMPLATES) {
      const created = await repo.createTemplate({
        name: t.name, icon: t.icon, color: t.color, defaultDurationMin: t.duration,
      })
      byName.set(t.name, created.id)
    }

    for (const placement of PLACEMENTS) {
      const templateId = byName.get(placement.template)
      if (!templateId) throw new Error(`seed placement references unknown template: ${placement.template}`)
      for (const weekday of placement.days) {
        const instance = await repo.addInstance({
          routineId: routine.id,
          templateId,
          weekday,
          startMin: placement.start as Min,
        })
        if (placement.pinned) await repo.setPinned(instance.id, true)
      }
    }
  })
}
```

The repo functions open their own transactions, which Dexie nests safely because each is a subset of this scope. The guard now counts only live routines, so deleting every routine lets the seed run again rather than leaving the app permanently empty.

- [ ] **Step 6: Run the tests to verify they pass**

Run: `npx vitest run && npm run typecheck`
Expected: PASS, 105 tests across 7 files (58 domain + 47 data); typecheck silent.

- [ ] **Step 7: Commit**

```bash
git add src/data
git commit -m "fix(data): reject tombstoned rows, validate pins and resets, atomic seed"
```

---

## Task 9: App shell, store, and live data

**Files:**
- Create: `src/app/store.ts`, `src/app/useMediaQuery.ts`, `src/app/useRoutineData.ts`
- Modify: `src/app/App.tsx`
- Test: `src/app/useRoutineData.test.tsx`

- [ ] **Step 1: Write `src/app/store.ts` and `src/app/useMediaQuery.ts`**

No tests: `store.ts` is a state container with no logic, and `useMediaQuery` wraps a browser API that jsdom stubs poorly. Both are exercised through the component tests that follow.

`src/app/store.ts`:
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
  open: (editing: Editing) => void
  close: () => void
}

export const useUi = create<UiState>((set) => ({
  editing: { kind: 'none' },
  open: (editing) => set({ editing }),
  close: () => set({ editing: { kind: 'none' } }),
}))
```

`src/app/useMediaQuery.ts`:
```ts
import { useEffect, useState } from 'react'

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window === 'undefined' ? false : window.matchMedia(query).matches,
  )

  useEffect(() => {
    const list = window.matchMedia(query)
    const onChange = (event: MediaQueryListEvent) => setMatches(event.matches)
    setMatches(list.matches)
    list.addEventListener('change', onChange)
    return () => list.removeEventListener('change', onChange)
  }, [query])

  return matches
}

export const usePhoneLayout = () => useMediaQuery('(max-width: 768px)')
```

- [ ] **Step 2: Write the failing test for the data hook**

`src/app/useRoutineData.test.tsx`:
```tsx
import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import * as repo from '@/data/repo'
import { useRoutineData } from './useRoutineData'

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
})

describe('useRoutineData', () => {
  it('returns the active routine with its live templates and instances', async () => {
    const { result } = renderHook(() => useRoutineData())
    await waitFor(() => expect(result.current.routine).toBeDefined())
    expect(result.current.routine?.name).toBe('Default')
    expect(result.current.templates).toHaveLength(16)
    expect(result.current.instances.length).toBeGreaterThan(20)
  })

  it('excludes archived templates and soft-deleted instances', async () => {
    const { result } = renderHook(() => useRoutineData())
    await waitFor(() => expect(result.current.templates).toHaveLength(16))

    const beach = result.current.templates.find((t) => t.name === 'Beach')!
    await repo.updateTemplate(beach.id, { archived: true })
    await waitFor(() => expect(result.current.templates).toHaveLength(15))

    const first = result.current.instances[0]!
    const before = result.current.instances.length
    await repo.deleteInstance(first.id)
    await waitFor(() => expect(result.current.instances).toHaveLength(before - 1))
  })
})
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/app/useRoutineData.test.tsx`
Expected: FAIL — `Failed to resolve import "./useRoutineData"`.

- [ ] **Step 4: Implement `src/app/useRoutineData.ts`**

```ts
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/data/db'
import type { Instance, Routine, Template } from '@/domain/types'

export type RoutineData = {
  routine: Routine | undefined
  routines: Routine[]
  templates: Template[]
  instances: Instance[]
  loading: boolean
}

/**
 * The single read path for the app. Every write through the repo re-runs these
 * queries automatically, so no cache invalidation exists anywhere in the UI.
 */
export function useRoutineData(): RoutineData {
  const routines = useLiveQuery(
    async () => (await db.routines.toArray()).filter((r) => r.deletedAt === null),
    [],
  )
  const routine = routines?.find((r) => r.isActive)

  const templates = useLiveQuery(
    async () =>
      (await db.templates.toArray())
        .filter((t) => t.deletedAt === null && !t.archived)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [],
  )

  const instances = useLiveQuery(
    async () => {
      if (!routine) return []
      const rows = await db.instances.where('routineId').equals(routine.id).toArray()
      return rows.filter((i) => i.deletedAt === null)
    },
    [routine?.id],
  )

  return {
    routine,
    routines: routines ?? [],
    templates: templates ?? [],
    instances: instances ?? [],
    loading: routines === undefined || templates === undefined || instances === undefined,
  }
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/app/useRoutineData.test.tsx`
Expected: PASS, 2 tests.

- [ ] **Step 6: Wire `src/app/App.tsx` to seed on mount**

```tsx
import { useEffect, useState } from 'react'
import { seedIfEmpty } from '@/data/seed'
import { useRoutineData } from './useRoutineData'

export function App() {
  const [ready, setReady] = useState(false)
  const { routine, loading } = useRoutineData()

  useEffect(() => {
    seedIfEmpty().then(() => setReady(true))
  }, [])

  if (!ready || loading || !routine) return <p style={{ padding: 16 }}>Loading…</p>

  return <h1 style={{ padding: 16 }}>{routine.name}</h1>
}
```

- [ ] **Step 7: Verify in the browser and commit**

Run: `npm run dev`
Expected: `http://localhost:5173` renders "Default". Open DevTools → Application → IndexedDB → `calendizer` and confirm 16 templates, 1 routine, 31 instances (7×3 morning + 5 work + 6 one-offs).

```bash
git add src/app
git commit -m "feat(app): shell, ui store, and live routine data hook"
```

---

## Task 10: Grid geometry

**Files:**
- Create: `src/ui/grid/geometry.ts`
- Test: `src/ui/grid/geometry.test.ts`

Pixel↔minute conversion, isolated so drag maths never lands inline in a component.

- [ ] **Step 1: Write the failing tests**

`src/ui/grid/geometry.test.ts`:
```ts
import { describe, expect, it } from 'vitest'
import { ROW_HEIGHT, heightFor, slotStarts, startFromOffset, topFor } from './geometry'
import type { Min } from '@/domain/types'

const bounds = { start: 480 as Min, end: 600 as Min } // 08:00–10:00, four slots

describe('slotStarts', () => {
  it('lists every 30-minute start within the bounds', () => {
    expect(slotStarts(bounds)).toEqual([480, 510, 540, 570])
  })

  it('returns nothing for inverted bounds', () => {
    expect(slotStarts({ start: 600 as Min, end: 480 as Min })).toEqual([])
  })
})

describe('topFor / heightFor', () => {
  it('places the first slot at zero', () => {
    expect(topFor(bounds, 480 as Min)).toBe(0)
  })

  it('advances one row height per slot', () => {
    expect(topFor(bounds, 540 as Min)).toBe(ROW_HEIGHT * 2)
  })

  it('sizes a block by its duration', () => {
    expect(heightFor(90)).toBe(ROW_HEIGHT * 3)
  })
})

describe('startFromOffset', () => {
  it('snaps a pixel offset to the containing slot', () => {
    expect(startFromOffset(bounds, 0)).toBe(480)
    expect(startFromOffset(bounds, ROW_HEIGHT - 1)).toBe(480)
    expect(startFromOffset(bounds, ROW_HEIGHT)).toBe(510)
  })

  it('clamps above the top of the day', () => {
    expect(startFromOffset(bounds, -50)).toBe(480)
  })

  it('clamps to the last slot at the bottom of the day', () => {
    expect(startFromOffset(bounds, ROW_HEIGHT * 99)).toBe(570)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/ui/grid/geometry.test.ts`
Expected: FAIL — `Failed to resolve import "./geometry"`.

- [ ] **Step 3: Implement `src/ui/grid/geometry.ts`**

```ts
import { SLOT } from '@/domain/time'
import type { Min } from '@/domain/types'

/** Pixel height of one 30-minute slot. */
export const ROW_HEIGHT = 28

export type Bounds = { start: Min; end: Min }

export function slotStarts(bounds: Bounds): Min[] {
  const starts: Min[] = []
  // `t` is annotated `number`, not left to infer `Min`: adding to a branded type
  // widens the result back to `number`, so `t += SLOT` would fail to assign into
  // a `Min`-typed variable. Arithmetic stays unbranded and casts at the boundary,
  // exactly as `time.ts`'s `add` does.
  for (let t: number = bounds.start; t + SLOT <= bounds.end; t += SLOT) starts.push(t as Min)
  return starts
}

export function topFor(bounds: Bounds, startMin: Min): number {
  return ((startMin - bounds.start) / SLOT) * ROW_HEIGHT
}

export function heightFor(durationMin: number): number {
  return (durationMin / SLOT) * ROW_HEIGHT
}

/** Convert a pixel offset within a day column to the slot start containing it. */
export function startFromOffset(bounds: Bounds, offsetY: number): Min {
  const slots = slotStarts(bounds)
  if (slots.length === 0) return bounds.start
  const index = Math.floor(offsetY / ROW_HEIGHT)
  const clamped = Math.min(Math.max(index, 0), slots.length - 1)
  return slots[clamped]!
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/ui/grid/geometry.test.ts`
Expected: PASS, 8 tests.

- [ ] **Step 5: Commit**

```bash
git add src/ui/grid
git commit -m "feat(grid): pixel and minute conversion helpers"
```

---

## Task 11: Static week grid

**Files:**
- Create: `src/ui/grid/TimeGutter.tsx`, `src/ui/grid/InstanceBlock.tsx`, `src/ui/grid/DayColumn.tsx`, `src/ui/grid/WeekGrid.tsx`, `src/ui/grid/grid.css`
- Modify: `src/app/App.tsx`
- Test: `src/ui/grid/WeekGrid.test.tsx`

Renders the week read-only. Drag-and-drop arrives in Task 13.

- [ ] **Step 1: Write the failing test**

`src/ui/grid/WeekGrid.test.tsx`:
```tsx
import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import type { Instance, Routine, Template } from '@/domain/types'
import { ROW_HEIGHT } from './geometry'
import { WeekGrid } from './WeekGrid'

let routine: Routine
let templates: Template[]
let instances: Instance[]

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
  routine = (await db.routines.toArray())[0]!
  templates = await db.templates.toArray()
  instances = await db.instances.toArray()
})

describe('WeekGrid', () => {
  it('renders seven day headers in Po–Ne order', () => {
    render(<WeekGrid routine={routine} templates={templates} instances={instances} />)
    const headers = screen.getAllByRole('columnheader')
    expect(headers.map((h) => h.textContent)).toEqual(['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'])
  })

  it('labels the gutter from the day start to the day end', () => {
    render(<WeekGrid routine={routine} templates={templates} instances={instances} />)
    const gutter = screen.getByTestId('time-gutter')
    expect(within(gutter).getByText('08:00')).toBeInTheDocument()
    expect(within(gutter).getByText('23:30')).toBeInTheDocument()
  })

  it('positions a block by its start and sizes it by its duration', () => {
    render(<WeekGrid routine={routine} templates={templates} instances={instances} />)
    const monday = screen.getByTestId('day-column-0')
    const brusle = within(monday).getByText('Brusle').closest('[data-instance-id]') as HTMLElement
    // 17:00 is 18 slots after 08:00; the template lasts 60 minutes.
    expect(brusle.style.top).toBe(`${18 * ROW_HEIGHT}px`)
    expect(brusle.style.height).toBe(`${2 * ROW_HEIGHT}px`)
  })

  it('marks pinned blocks with a lock', () => {
    render(<WeekGrid routine={routine} templates={templates} instances={instances} />)
    const monday = screen.getByTestId('day-column-0')
    const wake = within(monday).getByText('Wake up / walk').closest('[data-instance-id]') as HTMLElement
    expect(within(wake).getByLabelText('pinned')).toBeInTheDocument()
  })

  it('splits overlapping free blocks into side-by-side lanes', () => {
    const piano = templates.find((t) => t.name === 'Piano')!
    const extra: Instance[] = [
      { id: 'x1', routineId: routine.id, templateId: piano.id, weekday: 1, startMin: 660 as never,
        durationMin: 60, customDuration: false, pinned: false, updatedAt: 1, deletedAt: null, dirty: true },
      { id: 'x2', routineId: routine.id, templateId: piano.id, weekday: 1, startMin: 690 as never,
        durationMin: 60, customDuration: false, pinned: false, updatedAt: 1, deletedAt: null, dirty: true },
    ]
    render(<WeekGrid routine={routine} templates={templates} instances={[...instances, ...extra]} />)
    const tuesday = screen.getByTestId('day-column-1')
    const first = within(tuesday).getByTestId('instance-x1')
    const second = within(tuesday).getByTestId('instance-x2')
    expect(first.style.width).toBe('50%')
    expect(second.style.left).toBe('50%')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/ui/grid/WeekGrid.test.tsx`
Expected: FAIL — `Failed to resolve import "./WeekGrid"`.

- [ ] **Step 3: Implement `src/ui/grid/grid.css`**

```css
.week-grid {
  display: grid;
  grid-template-columns: 56px repeat(7, minmax(0, 1fr));
  gap: 1px;
  background: #d4d4d8;
  border: 1px solid #d4d4d8;
  font-size: 12px;
}

.week-grid__header {
  background: #f4f4f5;
  padding: 6px 4px;
  text-align: center;
  font-weight: 600;
}

.time-gutter,
.day-column {
  background: #fff;
  position: relative;
}

.time-gutter__label {
  height: 28px;
  padding-right: 6px;
  text-align: right;
  color: #71717a;
  font-variant-numeric: tabular-nums;
  border-top: 1px solid #f4f4f5;
}

.day-column__slot {
  height: 28px;
  border-top: 1px solid #f4f4f5;
}

.day-column__slot--out-of-bounds {
  background: repeating-linear-gradient(45deg, #fafafa, #fafafa 4px, #f4f4f5 4px, #f4f4f5 8px);
}

.instance-block {
  position: absolute;
  border-radius: 4px;
  border: 1px solid rgba(0, 0, 0, 0.35);
  padding: 2px 4px;
  overflow: hidden;
  color: #fff;
  text-shadow: 0 1px 1px rgba(0, 0, 0, 0.45);
  font-weight: 600;
  line-height: 1.15;
  cursor: pointer;
}

.instance-block--overlapping {
  border-left: 3px solid #f59e0b;
}

.instance-block__lock {
  position: absolute;
  top: 1px;
  right: 3px;
  font-size: 9px;
}
```

- [ ] **Step 4: Implement `src/ui/grid/TimeGutter.tsx`**

```tsx
import { format } from '@/domain/time'
import type { Bounds } from './geometry'
import { slotStarts } from './geometry'

export function TimeGutter({ bounds }: { bounds: Bounds }) {
  return (
    <div className="time-gutter" data-testid="time-gutter">
      {slotStarts(bounds).map((start) => (
        <div className="time-gutter__label" key={start}>
          {format(start)}
        </div>
      ))}
    </div>
  )
}
```

- [ ] **Step 5: Implement `src/ui/grid/InstanceBlock.tsx`**

```tsx
import type { Instance, Template } from '@/domain/types'
import type { Bounds } from './geometry'
import { heightFor, topFor } from './geometry'

export type BlockProps = {
  instance: Instance
  template: Template
  bounds: Bounds
  lane: number
  lanes: number
  onSelect?: (instanceId: string) => void
}

export function InstanceBlock({ instance, template, bounds, lane, lanes, onSelect }: BlockProps) {
  const width = 100 / lanes

  return (
    <div
      className={`instance-block${lanes > 1 ? ' instance-block--overlapping' : ''}`}
      data-instance-id={instance.id}
      data-testid={`instance-${instance.id}`}
      style={{
        top: `${topFor(bounds, instance.startMin)}px`,
        height: `${heightFor(instance.durationMin)}px`,
        left: `${lane * width}%`,
        width: `${width}%`,
        background: template.color,
      }}
      onClick={() => onSelect?.(instance.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') onSelect?.(instance.id)
      }}
    >
      {instance.pinned && (
        <span className="instance-block__lock" aria-label="pinned" role="img">
          🔒
        </span>
      )}
      <span>{template.icon} </span>
      <span>{template.name}</span>
    </div>
  )
}
```

- [ ] **Step 6: Implement `src/ui/grid/DayColumn.tsx`**

```tsx
import { dayBounds } from '@/domain/collision'
import { assignLanes } from '@/domain/layout'
import type { Instance, Routine, Template, Weekday } from '@/domain/types'
import { InstanceBlock } from './InstanceBlock'
import { slotStarts, type Bounds } from './geometry'

export type DayColumnProps = {
  routine: Routine
  weekday: Weekday
  instances: Instance[]
  templatesById: Map<string, Template>
  /** Union bounds across the week, so all seven columns share one row grid. */
  gridBounds: Bounds
  onSelectInstance?: (instanceId: string) => void
}

export function DayColumn({
  routine, weekday, instances, templatesById, gridBounds, onSelectInstance,
}: DayColumnProps) {
  const own = dayBounds(routine, weekday)
  const forDay = instances.filter((i) => i.weekday === weekday)

  return (
    <div className="day-column" data-testid={`day-column-${weekday}`}>
      {slotStarts(gridBounds).map((start) => {
        const outOfBounds = start < own.start || start >= own.end
        return (
          <div
            key={start}
            className={`day-column__slot${outOfBounds ? ' day-column__slot--out-of-bounds' : ''}`}
            data-slot-start={start}
          />
        )
      })}

      {assignLanes(forDay).map(({ instance, lane, lanes }) => {
        const template = templatesById.get(instance.templateId)
        if (!template) return null
        return (
          <InstanceBlock
            key={instance.id}
            instance={instance}
            template={template}
            bounds={gridBounds}
            lane={lane}
            lanes={lanes}
            onSelect={onSelectInstance}
          />
        )
      })}
    </div>
  )
}
```

- [ ] **Step 7: Implement `src/ui/grid/WeekGrid.tsx`**

```tsx
import { useMemo } from 'react'
import { dayBounds } from '@/domain/collision'
import { WEEKDAYS, WEEKDAY_LABELS, type Instance, type Min, type Routine, type Template } from '@/domain/types'
import { DayColumn } from './DayColumn'
import { TimeGutter } from './TimeGutter'
import './grid.css'

export type WeekGridProps = {
  routine: Routine
  templates: Template[]
  instances: Instance[]
  onSelectInstance?: (instanceId: string) => void
}

export function WeekGrid({ routine, templates, instances, onSelectInstance }: WeekGridProps) {
  const templatesById = useMemo(
    () => new Map(templates.map((t) => [t.id, t])),
    [templates],
  )

  // Every column shares one row grid, spanning the union of all seven days.
  const gridBounds = useMemo(() => {
    const all = WEEKDAYS.map((d) => dayBounds(routine, d))
    return {
      start: Math.min(...all.map((b) => b.start)) as Min,
      end: Math.max(...all.map((b) => b.end)) as Min,
    }
  }, [routine])

  return (
    <div className="week-grid" role="table">
      {/* The gutter header is decorative — role="presentation" keeps
          getAllByRole('columnheader') at exactly seven entries. */}
      <div className="week-grid__header" role="presentation" />
      {WEEKDAYS.map((weekday) => (
        <div className="week-grid__header" role="columnheader" key={weekday}>
          {WEEKDAY_LABELS[weekday]}
        </div>
      ))}

      <TimeGutter bounds={gridBounds} />
      {WEEKDAYS.map((weekday) => (
        <DayColumn
          key={weekday}
          routine={routine}
          weekday={weekday}
          instances={instances}
          templatesById={templatesById}
          gridBounds={gridBounds}
          onSelectInstance={onSelectInstance}
        />
      ))}
    </div>
  )
}
```

- [ ] **Step 8: Render it from `src/app/App.tsx`**

```tsx
import { useEffect, useState } from 'react'
import { seedIfEmpty } from '@/data/seed'
import { WeekGrid } from '@/ui/grid/WeekGrid'
import { useRoutineData } from './useRoutineData'

export function App() {
  const [ready, setReady] = useState(false)
  const { routine, templates, instances, loading } = useRoutineData()

  useEffect(() => {
    seedIfEmpty().then(() => setReady(true))
  }, [])

  if (!ready || loading || !routine) return <p style={{ padding: 16 }}>Loading…</p>

  return (
    <main style={{ padding: 16 }}>
      <h1 style={{ fontSize: 18, margin: '0 0 12px' }}>{routine.name}</h1>
      <WeekGrid routine={routine} templates={templates} instances={instances} />
    </main>
  )
}
```

- [ ] **Step 9: Run tests and the app**

Run: `npx vitest run src/ui/grid/WeekGrid.test.tsx`
Expected: PASS, 5 tests.

Run: `npm run dev`
Expected: the seeded week renders — the morning stack across all seven days with locks, Brusle on Monday afternoon, work blocks running to midnight Mon–Fri.

- [ ] **Step 10: Commit**

```bash
git add src/ui src/app
git commit -m "feat(grid): read-only week grid with lanes, bounds shading, and pin badges"
```

---

## Task 12: Template palette

**Files:**
- Create: `src/domain/library.ts`, `src/ui/palette/TemplateCard.tsx`, `src/ui/palette/TemplatePalette.tsx`, `src/ui/palette/palette.css`
- Test: `src/domain/library.test.ts`, `src/ui/palette/TemplatePalette.test.tsx`

- [ ] **Step 1: Write the failing test for usage sorting**

`src/domain/library.test.ts`:
```ts
import { describe, expect, it } from 'vitest'
import { sortByUsage } from './library'
import type { Instance, Min, Template, Weekday } from './types'

function template(id: string, name: string): Template {
  return {
    id, name, icon: '🎹', color: '#000', defaultDurationMin: 60,
    archived: false, updatedAt: 0, deletedAt: null, dirty: false,
  }
}

function instance(id: string, templateId: string): Instance {
  return {
    id, routineId: 'r1', templateId, weekday: 0 as Weekday,
    startMin: 600 as Min, durationMin: 60,
    customDuration: false, pinned: false,
    updatedAt: 0, deletedAt: null, dirty: false,
  }
}

describe('sortByUsage', () => {
  const templates = [template('t1', 'Alpha'), template('t2', 'Beta'), template('t3', 'Gamma')]

  it('orders by instance count in the current routine, descending', () => {
    const instances = [instance('a', 't2'), instance('b', 't2'), instance('c', 't3')]
    expect(sortByUsage(templates, instances).map((t) => t.id)).toEqual(['t2', 't3', 't1'])
  })

  it('breaks ties alphabetically', () => {
    expect(sortByUsage(templates, []).map((t) => t.name)).toEqual(['Alpha', 'Beta', 'Gamma'])
  })

  it('ignores soft-deleted instances', () => {
    const instances = [{ ...instance('a', 't3'), deletedAt: 9 }]
    expect(sortByUsage(templates, instances).map((t) => t.id)).toEqual(['t1', 't2', 't3'])
  })

  it('does not mutate its input', () => {
    const original = [...templates]
    sortByUsage(templates, [instance('a', 't3')])
    expect(templates).toEqual(original)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/domain/library.test.ts`
Expected: FAIL — `Failed to resolve import "./library"`.

- [ ] **Step 3: Implement `src/domain/library.ts`**

```ts
import type { Instance, Template } from './types'

/**
 * Palette order: most-used in the current routine first, alphabetical on ties.
 * Seasonal templates sink on their own as they fall out of use.
 */
export function sortByUsage(templates: Template[], instances: Instance[]): Template[] {
  const counts = new Map<string, number>()
  for (const instance of instances) {
    if (instance.deletedAt !== null) continue
    counts.set(instance.templateId, (counts.get(instance.templateId) ?? 0) + 1)
  }
  return [...templates].sort((a, b) => {
    const diff = (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0)
    return diff !== 0 ? diff : a.name.localeCompare(b.name)
  })
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/domain/library.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 5: Write the failing test for the palette component**

`src/ui/palette/TemplatePalette.test.tsx`:
```tsx
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import type { Instance, Template } from '@/domain/types'
import { TemplatePalette } from './TemplatePalette'

let templates: Template[]
let instances: Instance[]

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
  templates = (await db.templates.toArray()).filter((t) => !t.archived)
  instances = await db.instances.toArray()
})

describe('TemplatePalette', () => {
  it('lists the most-used template first', () => {
    render(<TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />)
    const cards = screen.getAllByTestId(/^template-card-/)
    // The morning stack is placed seven times each; Work five.
    expect(cards[0]).toHaveTextContent(/Breakfast|Kardio|Wake up/)
  })

  it('shows each template duration in hours and minutes', () => {
    render(<TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />)
    expect(screen.getByText('4h')).toBeInTheDocument()      // Work, 240
    expect(screen.getByText('1h30')).toBeInTheDocument()    // Hrazda, 90
    expect(screen.getAllByText('30m').length).toBeGreaterThan(0)
  })

  it('calls onEdit with the template id when a card is activated', async () => {
    const onEdit = vi.fn()
    render(<TemplatePalette templates={templates} instances={instances} onEdit={onEdit} onNew={vi.fn()} />)
    const piano = templates.find((t) => t.name === 'Piano')!
    await userEvent.click(screen.getByTestId(`template-card-${piano.id}`))
    expect(onEdit).toHaveBeenCalledWith(piano.id)
  })

  it('calls onNew from the new-template button', async () => {
    const onNew = vi.fn()
    render(<TemplatePalette templates={templates} instances={instances} onEdit={vi.fn()} onNew={onNew} />)
    await userEvent.click(screen.getByRole('button', { name: /new template/i }))
    expect(onNew).toHaveBeenCalled()
  })
})
```

- [ ] **Step 6: Run test to verify it fails**

Run: `npx vitest run src/ui/palette/TemplatePalette.test.tsx`
Expected: FAIL — `Failed to resolve import "./TemplatePalette"`.

- [ ] **Step 7: Implement `src/ui/palette/palette.css`**

```css
.palette {
  width: 190px;
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.template-card {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid rgba(0, 0, 0, 0.35);
  color: #fff;
  text-shadow: 0 1px 1px rgba(0, 0, 0, 0.45);
  font-size: 12px;
  font-weight: 600;
  cursor: grab;
  user-select: none;
  text-align: left;
  width: 100%;
}

.template-card--dragging {
  opacity: 0.4;
}

.template-card__duration {
  margin-left: auto;
  font-weight: 500;
  opacity: 0.9;
  font-variant-numeric: tabular-nums;
}

.palette__new {
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px dashed #a1a1aa;
  background: none;
  font-size: 12px;
  cursor: pointer;
}
```

- [ ] **Step 8: Implement `src/ui/palette/TemplateCard.tsx`**

```tsx
import type { Template } from '@/domain/types'

/** "4h", "1h30", "30m" — compact enough for a 190px card. */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest}m`
  if (rest === 0) return `${hours}h`
  return `${hours}h${String(rest).padStart(2, '0')}`
}

export type TemplateCardProps = {
  template: Template
  onEdit: (templateId: string) => void
}

export function TemplateCard({ template, onEdit }: TemplateCardProps) {
  return (
    <button
      type="button"
      className="template-card"
      data-testid={`template-card-${template.id}`}
      style={{ background: template.color }}
      onClick={() => onEdit(template.id)}
    >
      <span>{template.icon}</span>
      <span>{template.name}</span>
      <span className="template-card__duration">{formatDuration(template.defaultDurationMin)}</span>
    </button>
  )
}
```

- [ ] **Step 9: Implement `src/ui/palette/TemplatePalette.tsx`**

```tsx
import { useMemo } from 'react'
import { sortByUsage } from '@/domain/library'
import type { Instance, Template } from '@/domain/types'
import { TemplateCard } from './TemplateCard'
import './palette.css'

export type TemplatePaletteProps = {
  templates: Template[]
  instances: Instance[]
  onEdit: (templateId: string) => void
  onNew: () => void
}

export function TemplatePalette({ templates, instances, onEdit, onNew }: TemplatePaletteProps) {
  const ordered = useMemo(() => sortByUsage(templates, instances), [templates, instances])

  return (
    <aside className="palette">
      {ordered.map((template) => (
        <TemplateCard key={template.id} template={template} onEdit={onEdit} />
      ))}
      <button type="button" className="palette__new" onClick={onNew}>
        + New template
      </button>
    </aside>
  )
}
```

- [ ] **Step 10: Run tests, render the palette, and commit**

Run: `npx vitest run src/ui/palette src/domain/library.test.ts`
Expected: PASS, 8 tests.

Modify `src/app/App.tsx` to place the palette beside the grid:

```tsx
import { useEffect, useState } from 'react'
import { seedIfEmpty } from '@/data/seed'
import { WeekGrid } from '@/ui/grid/WeekGrid'
import { TemplatePalette } from '@/ui/palette/TemplatePalette'
import { useRoutineData } from './useRoutineData'
import { useUi } from './store'

export function App() {
  const [ready, setReady] = useState(false)
  const { routine, templates, instances, loading } = useRoutineData()
  const open = useUi((s) => s.open)

  useEffect(() => {
    seedIfEmpty().then(() => setReady(true))
  }, [])

  if (!ready || loading || !routine) return <p style={{ padding: 16 }}>Loading…</p>

  return (
    <main style={{ display: 'flex', gap: 16, padding: 16, alignItems: 'flex-start' }}>
      <TemplatePalette
        templates={templates}
        instances={instances}
        onEdit={(templateId) => open({ kind: 'template', templateId })}
        onNew={() => open({ kind: 'new-template' })}
      />
      <div style={{ flex: 1, minWidth: 0 }}>
        <WeekGrid
          routine={routine}
          templates={templates}
          instances={instances}
          onSelectInstance={(instanceId) => open({ kind: 'instance', instanceId })}
        />
      </div>
    </main>
  )
}
```

Run: `npm run dev`
Expected: palette on the left ordered by usage, grid on the right.

```bash
git add src/domain src/ui src/app
git commit -m "feat(palette): usage-sorted template library"
```

---

## Task 13: Drag-and-drop identifiers

**Files:**
- Create: `src/ui/dnd/ids.ts`
- Test: `src/ui/dnd/ids.test.ts`

dnd-kit identifies draggables and droppables by string. Encoding and decoding lives in a pure module so the drop handler stays trivial and testable — jsdom cannot simulate a real drag, so everything worth testing is moved out of the component.

- [ ] **Step 1: Write the failing tests**

`src/ui/dnd/ids.test.ts`:
```ts
import { describe, expect, it } from 'vitest'
import { decodeDrag, decodeSlot, encodeDrag, encodeSlot } from './ids'
import type { Min, Weekday } from '@/domain/types'

describe('drag ids', () => {
  it('round-trips a template source', () => {
    const id = encodeDrag({ kind: 'template', templateId: 'abc' })
    expect(decodeDrag(id)).toEqual({ kind: 'template', templateId: 'abc' })
  })

  it('round-trips an instance source', () => {
    const id = encodeDrag({ kind: 'instance', instanceId: 'xyz' })
    expect(decodeDrag(id)).toEqual({ kind: 'instance', instanceId: 'xyz' })
  })

  it('survives ids containing the separator', () => {
    const id = encodeDrag({ kind: 'template', templateId: 'a:b:c' })
    expect(decodeDrag(id)).toEqual({ kind: 'template', templateId: 'a:b:c' })
  })

  it('returns null for anything unrecognised', () => {
    expect(decodeDrag('garbage')).toBeNull()
    expect(decodeDrag('slot:0:600')).toBeNull()
  })
})

describe('slot ids', () => {
  it('round-trips a slot', () => {
    const id = encodeSlot(3 as Weekday, 900 as Min)
    expect(decodeSlot(id)).toEqual({ weekday: 3, startMin: 900 })
  })

  it('returns null for a non-slot id', () => {
    expect(decodeSlot('template:abc')).toBeNull()
    expect(decodeSlot('slot:9:600')).toBeNull()   // invalid weekday
    expect(decodeSlot('slot:0:abc')).toBeNull()   // non-numeric start
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/ui/dnd/ids.test.ts`
Expected: FAIL — `Failed to resolve import "./ids"`.

- [ ] **Step 3: Implement `src/ui/dnd/ids.ts`**

```ts
import type { Min, Weekday } from '@/domain/types'

export type DragSource =
  | { kind: 'template'; templateId: string }
  | { kind: 'instance'; instanceId: string }

export type SlotTarget = { weekday: Weekday; startMin: Min }

/** Only the first separator is significant, so entity ids may contain colons. */
export function encodeDrag(source: DragSource): string {
  return source.kind === 'template'
    ? `template:${source.templateId}`
    : `instance:${source.instanceId}`
}

export function decodeDrag(id: string): DragSource | null {
  const separator = id.indexOf(':')
  if (separator === -1) return null
  const kind = id.slice(0, separator)
  const rest = id.slice(separator + 1)
  if (rest === '') return null
  if (kind === 'template') return { kind: 'template', templateId: rest }
  if (kind === 'instance') return { kind: 'instance', instanceId: rest }
  return null
}

export function encodeSlot(weekday: Weekday, startMin: Min): string {
  return `slot:${weekday}:${startMin}`
}

export function decodeSlot(id: string): SlotTarget | null {
  const parts = id.split(':')
  if (parts.length !== 3 || parts[0] !== 'slot') return null
  const weekday = Number(parts[1])
  const startMin = Number(parts[2])
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) return null
  if (!Number.isInteger(startMin) || startMin < 0) return null
  return { weekday: weekday as Weekday, startMin: startMin as Min }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/ui/dnd/ids.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 5: Commit**

```bash
git add src/ui/dnd
git commit -m "feat(dnd): encode and decode drag and slot identifiers"
```

---

## Task 14: Drag-and-drop wiring

**Files:**
- Create: `src/ui/dnd/PlannerDnd.tsx`, `src/ui/dnd/useDropAction.ts`
- Modify: `src/ui/palette/TemplateCard.tsx`, `src/ui/grid/InstanceBlock.tsx`, `src/ui/grid/DayColumn.tsx`, `src/ui/grid/grid.css`, `src/app/App.tsx`, `src/index.css`
- Test: `src/ui/dnd/useDropAction.test.ts`

The drop handler's decision logic is a pure function; the component only dispatches it.

- [ ] **Step 1: Write the failing test for the drop resolver**

`src/ui/dnd/useDropAction.test.ts`:
```ts
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import { performDrop } from './useDropAction'

// No `repo` or `Min`/`Weekday` imports: this suite drives `performDrop` through
// the same encoded id strings dnd-kit produces, and reads results back off `db`.

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
})

async function routineId() {
  return (await db.routines.toArray())[0]!.id
}

describe('performDrop', () => {
  it('adds an instance when a template is dropped on a free slot', async () => {
    const piano = (await db.templates.toArray()).find((t) => t.name === 'Piano')!
    const before = await db.instances.count()
    const result = await performDrop(await routineId(), `template:${piano.id}`, `slot:1:660`)
    expect(result).toEqual({ ok: true })
    expect(await db.instances.count()).toBe(before + 1)
  })

  it('moves an existing instance', async () => {
    const brusle = (await db.templates.toArray()).find((t) => t.name === 'Brusle')!
    const instance = (await db.instances.toArray()).find((i) => i.templateId === brusle.id)!
    const result = await performDrop(await routineId(), `instance:${instance.id}`, `slot:2:660`)
    expect(result).toEqual({ ok: true })
    const moved = await db.instances.get(instance.id)
    expect(moved?.weekday).toBe(2)
    expect(moved?.startMin).toBe(660)
  })

  it('allows a drop onto a pinned instance', async () => {
    const piano = (await db.templates.toArray()).find((t) => t.name === 'Piano')!
    // 08:30 Monday is the pinned wake-up block; landing on it is legal.
    const result = await performDrop(await routineId(), `template:${piano.id}`, `slot:0:510`)
    expect(result).toEqual({ ok: true })
    const added = (await db.instances.toArray())
      .find((i) => i.templateId === piano.id && i.weekday === 0 && i.startMin === 510)
    expect(added).toBeDefined()
  })

  it('reports a readable error when the drop runs past the day end', async () => {
    const beach = (await db.templates.toArray()).find((t) => t.name === 'Beach')!
    const result = await performDrop(await routineId(), `template:${beach.id}`, `slot:5:1410`)
    expect(result.ok).toBe(false)
    expect(result.ok === false && result.message).toMatch(/bounds/i)
  })

  it('ignores a drop with an unparseable source or target', async () => {
    expect(await performDrop(await routineId(), 'garbage', 'slot:0:600')).toEqual({ ok: true })
    const piano = (await db.templates.toArray()).find((t) => t.name === 'Piano')!
    expect(await performDrop(await routineId(), `template:${piano.id}`, 'garbage')).toEqual({ ok: true })
  })

  it('refuses to move a pinned instance', async () => {
    const wake = (await db.instances.toArray()).find((i) => i.pinned)!
    const result = await performDrop(await routineId(), `instance:${wake.id}`, `slot:0:1100`)
    expect(result.ok).toBe(false)
    expect(result.ok === false && result.message).toMatch(/pinned/i)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/ui/dnd/useDropAction.test.ts`
Expected: FAIL — `Failed to resolve import "./useDropAction"`.

- [ ] **Step 3: Implement `src/ui/dnd/useDropAction.ts`**

```ts
import * as repo from '@/data/repo'
import { decodeDrag, decodeSlot } from './ids'

export type DropResult = { ok: true } | { ok: false; message: string }

/**
 * Apply a completed drag. Unparseable ids are a no-op rather than an error:
 * dnd-kit fires drag-end for cancelled drags too.
 */
export async function performDrop(
  routineId: string,
  activeId: string,
  overId: string | null,
): Promise<DropResult> {
  if (overId === null) return { ok: true }
  const source = decodeDrag(activeId)
  const target = decodeSlot(overId)
  if (!source || !target) return { ok: true }

  try {
    if (source.kind === 'template') {
      await repo.addInstance({
        routineId,
        templateId: source.templateId,
        weekday: target.weekday,
        startMin: target.startMin,
      })
    } else {
      await repo.moveInstance(source.instanceId, target.weekday, target.startMin)
    }
    return { ok: true }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/ui/dnd/useDropAction.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 5: Make the template card draggable**

Replace the body of `src/ui/palette/TemplateCard.tsx` with:

```tsx
import { useDraggable } from '@dnd-kit/core'
import type { Template } from '@/domain/types'
import { encodeDrag } from '@/ui/dnd/ids'

/** "4h", "1h30", "30m" — compact enough for a 190px card. */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest}m`
  if (rest === 0) return `${hours}h`
  return `${hours}h${String(rest).padStart(2, '0')}`
}

export type TemplateCardProps = {
  template: Template
  onEdit: (templateId: string) => void
}

export function TemplateCard({ template, onEdit }: TemplateCardProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: encodeDrag({ kind: 'template', templateId: template.id }),
    data: { label: `${template.icon} ${template.name}` },
  })

  return (
    <button
      type="button"
      ref={setNodeRef}
      className={`template-card${isDragging ? ' template-card--dragging' : ''}`}
      data-testid={`template-card-${template.id}`}
      style={{ background: template.color }}
      onClick={() => onEdit(template.id)}
      {...listeners}
      {...attributes}
    >
      <span>{template.icon}</span>
      <span>{template.name}</span>
      <span className="template-card__duration">{formatDuration(template.defaultDurationMin)}</span>
    </button>
  )
}
```

`useDraggable`'s listeners intercept pointer events but leave `onClick` intact, so a click still opens the editor while a drag past the activation distance starts a drag.

- [ ] **Step 6: Make instance blocks draggable unless pinned**

In `src/ui/grid/InstanceBlock.tsx`, add the import and hook, and spread the props onto the block:

```tsx
import { useDraggable } from '@dnd-kit/core'
import { encodeDrag } from '@/ui/dnd/ids'
```

Inside the component, above the `return`:

```tsx
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: encodeDrag({ kind: 'instance', instanceId: instance.id }),
    disabled: instance.pinned,
    data: { label: `${template.icon} ${template.name}` },
  })
```

Then on the outer `<div>`, add `ref={setNodeRef}`, spread `{...listeners} {...attributes}`, and extend the class name.

**The spreads must come before the explicit `role` and `tabIndex` props**, not after. dnd-kit's `attributes` includes `role` and `tabIndex` of its own, and TypeScript raises TS2783 ("specified more than once") when a literal prop is overwritten by a later spread. Putting the spread first lets the explicit values win, which is what the accessibility markup here intends:

```tsx
      ref={setNodeRef}
      className={`instance-block${lanes > 1 ? ' instance-block--overlapping' : ''}${isDragging ? ' instance-block--dragging' : ''}`}
      {...listeners}
      {...attributes}
      role="button"
      tabIndex={0}
```

with the original standalone `role="button"` and `tabIndex={0}` lines removed from further down the element.

Add to `src/ui/grid/grid.css`:

```css
.instance-block--dragging { opacity: 0.35; }
.day-column__slot--over { background: #dbeafe; }
```

- [ ] **Step 7: Make slots droppable**

In `src/ui/grid/DayColumn.tsx`, add a `SlotCell` component above `DayColumn` and use it in the slot map:

Add `useDroppable` and `encodeSlot` imports, and merge `Min` into the file's **existing** `@/domain/types` import rather than adding a second one — a duplicate import of `Weekday` is a compile error.

```tsx
import { useDroppable } from '@dnd-kit/core'
import { encodeSlot } from '@/ui/dnd/ids'
// existing line becomes:
// import type { Instance, Min, Routine, Template, Weekday } from '@/domain/types'

function SlotCell({
  weekday, start, outOfBounds,
}: { weekday: Weekday; start: Min; outOfBounds: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: encodeSlot(weekday, start) })
  return (
    <div
      ref={setNodeRef}
      className={[
        'day-column__slot',
        outOfBounds ? 'day-column__slot--out-of-bounds' : '',
        isOver ? 'day-column__slot--over' : '',
      ].filter(Boolean).join(' ')}
      data-slot-start={start}
    />
  )
}
```

Replace the slot map body with:

```tsx
      {slotStarts(gridBounds).map((start) => (
        <SlotCell
          key={start}
          weekday={weekday}
          start={start}
          outOfBounds={start < own.start || start >= own.end}
        />
      ))}
```

- [ ] **Step 8: Implement `src/ui/dnd/PlannerDnd.tsx`**

```tsx
import { DndContext, DragOverlay, PointerSensor, pointerWithin, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core'
import { useState, type ReactNode } from 'react'
import { performDrop } from './useDropAction'

export type PlannerDndProps = {
  routineId: string
  children: ReactNode
}

export function PlannerDnd({ routineId, children }: PlannerDndProps) {
  const [activeLabel, setActiveLabel] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // A small activation distance keeps clicks (open the editor) distinct from drags.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))

  function onDragStart(event: DragStartEvent) {
    setError(null)
    // Draggables supply their own label via `data`, so the overlay never has to
    // reach back into the DOM for it.
    const label = event.active.data.current?.['label']
    setActiveLabel(typeof label === 'string' ? label : 'Moving…')
  }

  async function onDragEnd(event: DragEndEvent) {
    setActiveLabel(null)
    const result = await performDrop(routineId, String(event.active.id), event.over ? String(event.over.id) : null)
    if (!result.ok) setError(result.message)
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActiveLabel(null)}
    >
      {children}
      <DragOverlay dropAnimation={null}>
        {activeLabel ? <div className="drag-ghost">{activeLabel}</div> : null}
      </DragOverlay>
      {error && (
        <div className="drop-error" role="alert" onClick={() => setError(null)}>
          {error}
        </div>
      )}
    </DndContext>
  )
}
```

Add to `src/index.css`:

```css
.drag-ghost {
  padding: 4px 8px;
  border-radius: 4px;
  background: #18181b;
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  pointer-events: none;
}

.drop-error {
  position: fixed;
  left: 50%;
  bottom: 24px;
  transform: translateX(-50%);
  background: #b91c1c;
  color: #fff;
  padding: 8px 14px;
  border-radius: 6px;
  font-size: 13px;
  cursor: pointer;
  z-index: 10;
}
```

- [ ] **Step 9: Wrap the app in `PlannerDnd`**

In `src/app/App.tsx`, wrap the `<main>` element:

```tsx
  return (
    <PlannerDnd routineId={routine.id}>
      <main style={{ display: 'flex', gap: 16, padding: 16, alignItems: 'flex-start' }}>
        {/* palette and grid, unchanged */}
      </main>
    </PlannerDnd>
  )
```

with `import { PlannerDnd } from '@/ui/dnd/PlannerDnd'` at the top.

- [ ] **Step 10: Verify by hand and commit**

Run: `npm run dev` and check each of these:
- Dragging Piano from the palette onto an empty Tuesday slot creates a block there.
- Dragging that block to another day moves it.
- Dropping onto the 08:30 wake-up block succeeds; the two render side by side with an amber edge.
- The wake-up block itself still cannot be dragged.
- Dropping Beach at 23:30 shows an "outside the day bounds" toast.
- Clicking a palette card still opens nothing yet (Task 15) but does not start a drag.

Run: `npx vitest run && npm run typecheck`
Expected: PASS, all suites; typecheck silent.

```bash
git add src/ui src/app src/index.css
git commit -m "feat(dnd): drag templates and instances onto the week grid"
```

`src/index.css` is listed separately because it sits directly under `src/`, so `git add src/ui src/app` would miss the drag-ghost and toast rules added in Step 8.

---

## Task 15: Resize handle

**Files:**
- Modify: `src/ui/grid/geometry.ts`, `src/ui/grid/InstanceBlock.tsx`, `src/ui/grid/grid.css`
- Test: `src/ui/grid/geometry.test.ts` (extend)

- [ ] **Step 1: Write the failing test**

Append to `src/ui/grid/geometry.test.ts`:

```ts
import { durationFromDelta } from './geometry'

describe('durationFromDelta', () => {
  it('leaves the duration unchanged for a tiny drag', () => {
    expect(durationFromDelta(60, 3)).toBe(60)
  })

  it('grows by one slot per row height dragged down', () => {
    expect(durationFromDelta(60, ROW_HEIGHT)).toBe(90)
    expect(durationFromDelta(60, ROW_HEIGHT * 2)).toBe(120)
  })

  it('shrinks when dragged up', () => {
    expect(durationFromDelta(90, -ROW_HEIGHT)).toBe(60)
  })

  it('never shrinks below one slot', () => {
    expect(durationFromDelta(60, -ROW_HEIGHT * 10)).toBe(30)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/ui/grid/geometry.test.ts`
Expected: FAIL — `durationFromDelta is not a function`.

- [ ] **Step 3: Add `durationFromDelta` to `src/ui/grid/geometry.ts`**

```ts
/** New duration for a resize drag of `deltaY` pixels, snapped and floored at one slot. */
export function durationFromDelta(originalDurationMin: number, deltaY: number): number {
  const slots = Math.round(deltaY / ROW_HEIGHT)
  return Math.max(SLOT, originalDurationMin + slots * SLOT)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/ui/grid/geometry.test.ts`
Expected: PASS, 12 tests.

- [ ] **Step 5: Add the handle to `src/ui/grid/InstanceBlock.tsx`**

Add these imports:

```tsx
import { useRef, useState } from 'react'
import * as repo from '@/data/repo'
import { durationFromDelta } from './geometry'
```

Inside the component, above the `return`:

```tsx
  const [previewDuration, setPreviewDuration] = useState<number | null>(null)
  const resizeStartY = useRef(0)

  function onResizePointerDown(event: React.PointerEvent) {
    if (instance.pinned) return
    event.stopPropagation()   // never let the resize handle start a move drag
    event.preventDefault()
    resizeStartY.current = event.clientY
    setPreviewDuration(instance.durationMin)
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function onResizePointerMove(event: React.PointerEvent) {
    if (previewDuration === null) return
    setPreviewDuration(durationFromDelta(instance.durationMin, event.clientY - resizeStartY.current))
  }

  async function onResizePointerUp() {
    const next = previewDuration
    setPreviewDuration(null)
    if (next === null || next === instance.durationMin) return
    try {
      await repo.resizeInstance(instance.id, next)
    } catch {
      // Rejected by the day's bounds; the block simply snaps back.
    }
  }
```

Change the block's `height` style to honour the preview, and add the handle as the last child:

```tsx
        height: `${heightFor(previewDuration ?? instance.durationMin)}px`,
```

```tsx
      {!instance.pinned && (
        <div
          className="instance-block__resize"
          data-testid={`resize-${instance.id}`}
          aria-label="resize"
          onPointerDown={onResizePointerDown}
          onPointerMove={onResizePointerMove}
          onPointerUp={onResizePointerUp}
        />
      )}
```

- [ ] **Step 6: Add the handle's style to `src/ui/grid/grid.css`**

```css
.instance-block__resize {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 6px;
  cursor: ns-resize;
  touch-action: none;
}
```

- [ ] **Step 7: Verify by hand and commit**

Run: `npm run dev`
- Dragging the bottom edge of Brusle down one row extends it to 1h30; releasing persists it.
- Dragging it up past the top floors it at 30 minutes.
- Resizing Work so it would pass midnight snaps back (the day ends at 24:00).
- The pinned wake-up block shows no handle.

Run: `npx vitest run && npm run typecheck`
Expected: PASS; typecheck silent.

```bash
git add src/ui/grid
git commit -m "feat(grid): resize instances by dragging the bottom edge"
```

---

## Task 16: Instance popover

**Files:**
- Create: `src/ui/instance/InstancePopover.tsx`, `src/ui/instance/instance.css`
- Modify: `src/app/App.tsx`
- Test: `src/ui/instance/InstancePopover.test.tsx`

- [ ] **Step 1: Write the failing test**

`src/ui/instance/InstancePopover.test.tsx`:
```tsx
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import * as repo from '@/data/repo'
import { InstancePopover } from './InstancePopover'

// Every click here fires an async handler that writes through the repo.
// `userEvent.click` awaits React's event dispatch but NOT the promise the
// handler returns, so each write-then-assert must poll with `waitFor`.
// Asserting directly races the write and fails intermittently under load.

async function brusle() {
  const template = (await db.templates.toArray()).find((t) => t.name === 'Brusle')!
  const instance = (await db.instances.toArray()).find((i) => i.templateId === template.id)!
  return { template, instance }
}

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
})

describe('InstancePopover', () => {
  it('shows the template name and the current placement', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    expect(screen.getByText('Brusle')).toBeInTheDocument()
    expect(screen.getByText('Po 17:00–18:00')).toBeInTheDocument()
  })

  it('changes the duration from the stepper', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: '+30m' }))
    await waitFor(async () => {
      const updated = await db.instances.get(instance.id)
      expect(updated?.durationMin).toBe(90)
      expect(updated?.customDuration).toBe(true)
    })
  })

  it('offers reset only once the duration is customised', async () => {
    const { instance, template } = await brusle()
    const { rerender } = render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    expect(screen.queryByRole('button', { name: /reset/i })).not.toBeInTheDocument()

    await repo.resizeInstance(instance.id, 90)
    const updated = (await db.instances.get(instance.id))!
    rerender(<InstancePopover instance={updated} template={template} onClose={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: /reset/i }))
    await waitFor(async () => {
      expect((await db.instances.get(instance.id))?.durationMin).toBe(60)
    })
  })

  it('moves the instance to another weekday', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    await userEvent.selectOptions(screen.getByLabelText('Day'), '2')
    await waitFor(async () => {
      expect((await db.instances.get(instance.id))?.weekday).toBe(2)
    })
  })

  it('shifts the start time in slot steps', async () => {
    const { instance, template } = await brusle()
    const { rerender } = render(
      <InstancePopover instance={instance} template={template} onClose={() => {}} />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Later' }))
    await waitFor(async () => {
      expect((await db.instances.get(instance.id))?.startMin).toBe(1050)
    })

    // `move` reads the `instance` prop, deliberately holding no local mirror. In
    // the app that prop comes from a Dexie live query that re-renders after every
    // write; this standalone render has no such wrapper, so the updated row is fed
    // back in explicitly. Clicking twice without this would read a stale start.
    const moved = (await db.instances.get(instance.id))!
    rerender(<InstancePopover instance={moved} template={template} onClose={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Earlier' }))
    await waitFor(async () => {
      expect((await db.instances.get(instance.id))?.startMin).toBe(1020)
    })
  })

  it('toggles pinned', async () => {
    const { instance, template } = await brusle()
    render(<InstancePopover instance={instance} template={template} onClose={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: /pin/i }))
    await waitFor(async () => {
      expect((await db.instances.get(instance.id))?.pinned).toBe(true)
    })
  })

  it('soft-deletes and closes', async () => {
    const { instance, template } = await brusle()
    let closed = false
    render(<InstancePopover instance={instance} template={template} onClose={() => { closed = true }} />)
    await userEvent.click(screen.getByRole('button', { name: /delete/i }))
    await waitFor(async () => {
      expect((await db.instances.get(instance.id))?.deletedAt).toBeGreaterThan(0)
      expect(closed).toBe(true)
    })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/ui/instance/InstancePopover.test.tsx`
Expected: FAIL — `Failed to resolve import "./InstancePopover"`.

- [ ] **Step 3: Implement `src/ui/instance/instance.css`**

```css
.popover {
  position: fixed;
  right: 16px;
  bottom: 16px;
  width: 240px;
  background: #fff;
  border: 1px solid #d4d4d8;
  border-radius: 8px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.16);
  padding: 12px;
  font-size: 13px;
  z-index: 20;
}

.popover__title { font-weight: 700; margin: 0 0 2px; }
.popover__meta { color: #71717a; margin: 0 0 10px; font-variant-numeric: tabular-nums; }
.popover__row { display: flex; gap: 6px; align-items: center; margin-bottom: 8px; }
.popover__row button, .popover__actions button {
  padding: 4px 8px; border: 1px solid #d4d4d8; border-radius: 5px;
  background: #fafafa; cursor: pointer; font-size: 12px;
}
.popover__actions { display: flex; gap: 6px; flex-wrap: wrap; }
.popover__danger { color: #b91c1c; border-color: #fca5a5 !important; }
```

- [ ] **Step 4: Implement `src/ui/instance/InstancePopover.tsx`**

```tsx
import * as repo from '@/data/repo'
import { SLOT, add, format } from '@/domain/time'
import { WEEKDAYS, WEEKDAY_LABELS, type Instance, type Min, type Template, type Weekday } from '@/domain/types'
import { formatDuration } from '@/ui/palette/TemplateCard'
import './instance.css'

export type InstancePopoverProps = {
  instance: Instance
  template: Template
  onClose: () => void
}

export function InstancePopover({ instance, template, onClose }: InstancePopoverProps) {
  const end = add(instance.startMin, instance.durationMin)

  async function nudge(delta: number) {
    try {
      await repo.resizeInstance(instance.id, Math.max(SLOT, instance.durationMin + delta))
    } catch {
      // Rejected by the day's bounds; leave the instance as it was.
    }
  }

  async function move(weekday: Weekday, startMin: Min) {
    try {
      await repo.moveInstance(instance.id, weekday, startMin)
    } catch {
      // Rejected by the day's bounds, or because the instance itself is pinned.
    }
  }

  return (
    <div className="popover" role="dialog" aria-label={`${template.name} options`}>
      {/* Icon and name are separate spans, matching TemplateCard and
          InstanceBlock: as bare siblings in one <p> they render as three text
          nodes, and getByText('Brusle') would find no element owning that text. */}
      <p className="popover__title"><span>{template.icon}</span> <span>{template.name}</span></p>
      <p className="popover__meta">
        {WEEKDAY_LABELS[instance.weekday]} {format(instance.startMin)}–{format(end)}
      </p>

      <div className="popover__row">
        <button type="button" onClick={() => nudge(-SLOT)}>−30m</button>
        <span>{formatDuration(instance.durationMin)}</span>
        <button type="button" onClick={() => nudge(SLOT)}>+30m</button>
      </div>

      {/* The only way to move an instance on the phone, where there is no drag. */}
      <div className="popover__row">
        <label htmlFor="popover-day">Day</label>
        <select
          id="popover-day"
          value={instance.weekday}
          onChange={(event) => move(Number(event.target.value) as Weekday, instance.startMin)}
        >
          {WEEKDAYS.map((day) => (
            <option key={day} value={day}>{WEEKDAY_LABELS[day]}</option>
          ))}
        </select>
        <button type="button" onClick={() => move(instance.weekday, add(instance.startMin, -SLOT))}>
          Earlier
        </button>
        <button type="button" onClick={() => move(instance.weekday, add(instance.startMin, SLOT))}>
          Later
        </button>
      </div>

      <div className="popover__actions">
        <button type="button" onClick={() => repo.setPinned(instance.id, !instance.pinned)}>
          {instance.pinned ? 'Unpin' : 'Pin'}
        </button>
        {instance.customDuration && (
          <button type="button" onClick={() => repo.resetInstanceDuration(instance.id)}>
            Reset duration
          </button>
        )}
        <button
          type="button"
          className="popover__danger"
          onClick={async () => {
            await repo.deleteInstance(instance.id)
            onClose()
          }}
        >
          Delete
        </button>
        <button type="button" onClick={onClose}>Close</button>
      </div>
    </div>
  )
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/ui/instance/InstancePopover.test.tsx`
Expected: PASS, 7 tests.

The `+30m` button test asserts the stepper writes through the repo, which is why `nudge` calls `resizeInstance` rather than tracking local state — the live query re-renders the popover with the new value.

- [ ] **Step 6: Mount it from `src/app/App.tsx`**

Add the import and, inside `PlannerDnd` after `</main>`:

```tsx
import { InstancePopover } from '@/ui/instance/InstancePopover'
```

```tsx
      {editing.kind === 'instance' && (() => {
        const instance = instances.find((i) => i.id === editing.instanceId)
        const template = instance && templates.find((t) => t.id === instance.templateId)
        if (!instance || !template) return null
        return <InstancePopover instance={instance} template={template} onClose={close} />
      })()}
```

with `const editing = useUi((s) => s.editing)` and `const close = useUi((s) => s.close)` alongside the existing `open`.

- [ ] **Step 7: Verify by hand and commit**

Run: `npm run dev`
- Clicking Brusle opens the popover showing `Po 17:00–18:00`.
- `+30m` extends the block immediately in the grid behind the popover.
- Pin adds a lock and removes the resize handle; the block can no longer be dragged.
- Delete removes it and closes the popover.

```bash
git add src/ui/instance src/app
git commit -m "feat(instance): popover for duration, pin, reset, and delete"
```

---

## Task 17: Template editor and the propagation prompt

**Files:**
- Create: `src/ui/palette/TemplateEditor.tsx`
- Modify: `src/ui/palette/palette.css`, `src/app/App.tsx`
- Test: `src/ui/palette/TemplateEditor.test.tsx`

The three-way prompt from spec §3. It appears only when the duration actually changed, and it shows counts so the consequence is visible before committing.

- [ ] **Step 1: Write the failing test**

`src/ui/palette/TemplateEditor.test.tsx`:
```tsx
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import * as repo from '@/data/repo'
import { TemplateEditor } from './TemplateEditor'

async function hrazda() {
  return (await db.templates.toArray()).find((t) => t.name === 'Hrazda')!
}

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
})

describe('TemplateEditor', () => {
  it('saves name, icon, and colour without prompting', async () => {
    const template = await hrazda()
    const onClose = vi.fn()
    render(<TemplateEditor template={template} onClose={onClose} />)

    const name = screen.getByLabelText('Name')
    await userEvent.clear(name)
    await userEvent.type(name, 'Bar hang')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(async () => expect((await db.templates.get(template.id))?.name).toBe('Bar hang'))
    expect(screen.queryByText(/apply the new duration/i)).not.toBeInTheDocument()
    expect(onClose).toHaveBeenCalled()
  })

  it('prompts with counts when the duration changed', async () => {
    const template = await hrazda()
    render(<TemplateEditor template={template} onClose={vi.fn()} />)

    await userEvent.click(screen.getByRole('button', { name: '+30m' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText(/apply the new duration/i)).toBeInTheDocument()
    // Hrazda is placed twice in the seed, neither customised.
    expect(screen.getByRole('button', { name: /all 2 instances/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /2 unmodified/i })).toBeInTheDocument()
  })

  it('applies to unmodified instances only', async () => {
    const template = await hrazda()
    const placed = (await db.instances.toArray()).filter((i) => i.templateId === template.id)
    await repo.resizeInstance(placed[0]!.id, 60) // customise one

    render(<TemplateEditor template={template} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: '+30m' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await userEvent.click(await screen.findByRole('button', { name: /1 unmodified/i }))

    await waitFor(async () => {
      expect((await db.templates.get(template.id))?.defaultDurationMin).toBe(120)
      expect((await db.instances.get(placed[0]!.id))?.durationMin).toBe(60)
      expect((await db.instances.get(placed[1]!.id))?.durationMin).toBe(120)
    })
  })

  it('leaves instances alone when choosing template only', async () => {
    const template = await hrazda()
    const placed = (await db.instances.toArray()).filter((i) => i.templateId === template.id)

    render(<TemplateEditor template={template} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: '+30m' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await userEvent.click(await screen.findByRole('button', { name: /template only/i }))

    await waitFor(async () => expect((await db.templates.get(template.id))?.defaultDurationMin).toBe(120))
    expect((await db.instances.get(placed[0]!.id))?.durationMin).toBe(90)
  })

  it('archives the template', async () => {
    const template = await hrazda()
    render(<TemplateEditor template={template} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /archive/i }))
    await waitFor(async () => expect((await db.templates.get(template.id))?.archived).toBe(true))
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/ui/palette/TemplateEditor.test.tsx`
Expected: FAIL — `Failed to resolve import "./TemplateEditor"`.

- [ ] **Step 3: Implement `src/ui/palette/TemplateEditor.tsx`**

```tsx
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db } from '@/data/db'
import * as repo from '@/data/repo'
import { affectedInstances, type PropagationMode } from '@/domain/propagation'
import { SLOT } from '@/domain/time'
import type { Template } from '@/domain/types'
import { formatDuration } from './TemplateCard'

const SWATCHES = [
  '#16A34A', '#DC2626', '#78350F', '#2563EB', '#A3E635', '#EC4899',
  '#B388FF', '#F87171', '#38BDF8', '#0E7490', '#E879F9', '#7C3AED',
  '#FBBF24', '#34D399',
]

export type TemplateEditorProps = {
  template: Template
  onClose: () => void
}

export function TemplateEditor({ template, onClose }: TemplateEditorProps) {
  const [name, setName] = useState(template.name)
  const [icon, setIcon] = useState(template.icon)
  const [color, setColor] = useState(template.color)
  const [duration, setDuration] = useState(template.defaultDurationMin)
  const [prompting, setPrompting] = useState(false)

  // Counts span every routine, because the library is global.
  const placed = useLiveQuery(
    async () => (await db.instances.where('templateId').equals(template.id).toArray())
      .filter((i) => i.deletedAt === null),
    [template.id],
  ) ?? []

  const allCount = affectedInstances(placed, template.id, 'all').length
  const unmodifiedCount = affectedInstances(placed, template.id, 'unmodified').length

  async function saveFields() {
    await repo.updateTemplate(template.id, { name, icon, color })
  }

  async function onSave() {
    await saveFields()
    if (duration !== template.defaultDurationMin) {
      setPrompting(true)
      return
    }
    onClose()
  }

  async function applyDuration(mode: PropagationMode) {
    const { clamped } = await repo.changeTemplateDuration(template.id, duration, mode)
    if (clamped.length > 0) {
      window.alert(`${clamped.length} instance(s) were shortened to fit their day.`)
    }
    setPrompting(false)
    onClose()
  }

  if (prompting) {
    return (
      <div className="popover" role="dialog" aria-label="Duration propagation">
        <p className="popover__title">Apply the new duration?</p>
        <p className="popover__meta">
          {formatDuration(template.defaultDurationMin)} → {formatDuration(duration)}
        </p>
        <div className="popover__actions">
          <button type="button" onClick={() => applyDuration('unmodified')}>
            Only the {unmodifiedCount} unmodified
          </button>
          <button type="button" onClick={() => applyDuration('all')}>
            All {allCount} instances
          </button>
          <button type="button" onClick={() => applyDuration('none')}>
            Template only
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="popover" role="dialog" aria-label="Edit template">
      <label className="editor__field">
        <span>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>

      <label className="editor__field">
        <span>Icon</span>
        <input value={icon} onChange={(e) => setIcon(e.target.value)} maxLength={4} />
      </label>

      <div className="editor__swatches">
        {SWATCHES.map((swatch) => (
          <button
            key={swatch}
            type="button"
            aria-label={`colour ${swatch}`}
            aria-pressed={color === swatch}
            className={`editor__swatch${color === swatch ? ' editor__swatch--on' : ''}`}
            style={{ background: swatch }}
            onClick={() => setColor(swatch)}
          />
        ))}
      </div>

      <div className="popover__row">
        <button type="button" onClick={() => setDuration(Math.max(SLOT, duration - SLOT))}>−30m</button>
        <span>{formatDuration(duration)}</span>
        <button type="button" onClick={() => setDuration(duration + SLOT)}>+30m</button>
      </div>

      <div className="popover__actions">
        <button type="button" onClick={onSave}>Save</button>
        <button
          type="button"
          onClick={async () => {
            await repo.updateTemplate(template.id, { archived: true })
            onClose()
          }}
        >
          Archive
        </button>
        <button type="button" onClick={onClose}>Cancel</button>
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Add editor styles to `src/ui/palette/palette.css`**

```css
.editor__field { display: flex; flex-direction: column; gap: 2px; margin-bottom: 8px; font-size: 12px; }
.editor__field input { padding: 4px 6px; border: 1px solid #d4d4d8; border-radius: 4px; font-size: 13px; }
.editor__swatches { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; margin-bottom: 10px; }
.editor__swatch { height: 18px; border-radius: 4px; border: 1px solid rgba(0,0,0,0.2); cursor: pointer; }
.editor__swatch--on { outline: 2px solid #18181b; outline-offset: 1px; }
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/ui/palette/TemplateEditor.test.tsx`
Expected: PASS, 5 tests.

- [ ] **Step 6: Add the archived section to the palette**

Without this, archiving is a one-way door — `useRoutineData` filters archived templates out, so nothing in the UI can bring one back. Spec §6 calls for a toggle.

Append to `src/ui/palette/TemplatePalette.test.tsx`:

```tsx
it('reveals archived templates behind a toggle and unarchives them', async () => {
  const beach = templates.find((t) => t.name === 'Beach')!
  await repo.updateTemplate(beach.id, { archived: true })
  const visible = templates.filter((t) => t.id !== beach.id)

  render(<TemplatePalette templates={visible} instances={instances} onEdit={vi.fn()} onNew={vi.fn()} />)
  expect(screen.queryByText('Beach')).not.toBeInTheDocument()

  // `findByRole`, not `getByRole`: the archived list comes from a live query that
  // returns undefined on the first synchronous render, so the toggle does not
  // exist yet at the instant `render` returns.
  await userEvent.click(await screen.findByRole('button', { name: /archived/i }))
  await userEvent.click(await screen.findByRole('button', { name: /unarchive beach/i }))

  await waitFor(async () => expect((await db.templates.get(beach.id))?.archived).toBe(false))
})
```

with `import { waitFor } from '@testing-library/react'` and `import * as repo from '@/data/repo'` added to that file's imports.

Then replace `src/ui/palette/TemplatePalette.tsx` with:

```tsx
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { db } from '@/data/db'
import * as repo from '@/data/repo'
import { sortByUsage } from '@/domain/library'
import type { Instance, Template } from '@/domain/types'
import { TemplateCard } from './TemplateCard'
import './palette.css'

export type TemplatePaletteProps = {
  templates: Template[]
  instances: Instance[]
  onEdit: (templateId: string) => void
  onNew: () => void
}

export function TemplatePalette({ templates, instances, onEdit, onNew }: TemplatePaletteProps) {
  const [showArchived, setShowArchived] = useState(false)
  const ordered = useMemo(() => sortByUsage(templates, instances), [templates, instances])

  const archived = useLiveQuery(
    async () => (await db.templates.toArray()).filter((t) => t.deletedAt === null && t.archived),
    [],
  ) ?? []

  return (
    <aside className="palette">
      {ordered.map((template) => (
        <TemplateCard key={template.id} template={template} onEdit={onEdit} />
      ))}
      <button type="button" className="palette__new" onClick={onNew}>
        + New template
      </button>

      {archived.length > 0 && (
        <button type="button" className="palette__new" onClick={() => setShowArchived(!showArchived)}>
          {showArchived ? 'Hide' : 'Show'} archived ({archived.length})
        </button>
      )}

      {showArchived &&
        archived.map((template) => (
          <button
            key={template.id}
            type="button"
            className="template-card template-card--archived"
            aria-label={`unarchive ${template.name}`}
            onClick={() => repo.updateTemplate(template.id, { archived: false })}
          >
            <span>{template.icon}</span>
            <span>{template.name}</span>
          </button>
        ))}
    </aside>
  )
}
```

Add to `src/ui/palette/palette.css`:

```css
.template-card--archived { background: #e4e4e7; color: #52525b; text-shadow: none; cursor: pointer; }
```

Run: `npx vitest run src/ui/palette`
Expected: PASS, 10 tests.

- [ ] **Step 7: Mount from `src/app/App.tsx`**

Alongside the instance popover, add:

```tsx
      {editing.kind === 'template' && (() => {
        const template = templates.find((t) => t.id === editing.templateId)
        return template ? <TemplateEditor template={template} onClose={close} /> : null
      })()}

      {editing.kind === 'new-template' && (
        <NewTemplateDialog onClose={close} />
      )}
```

Create `NewTemplateDialog` at the bottom of `src/ui/palette/TemplateEditor.tsx`:

```tsx
export function NewTemplateDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('')

  return (
    <div className="popover" role="dialog" aria-label="New template">
      <label className="editor__field">
        <span>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      <div className="popover__actions">
        <button
          type="button"
          disabled={name.trim() === ''}
          onClick={async () => {
            await repo.createTemplate({
              name: name.trim(), icon: '📌', color: SWATCHES[0]!, defaultDurationMin: 60,
            })
            onClose()
          }}
        >
          Create
        </button>
        <button type="button" onClick={onClose}>Cancel</button>
      </div>
    </div>
  )
}
```

A new template starts at a pin icon, the first swatch, and one hour; the full editor is one click away.

- [ ] **Step 8: Verify by hand and commit**

Run: `npm run dev`
- Renaming Hrazda changes it in both placed blocks immediately.
- Changing its colour repaints both blocks.
- Changing its duration and saving shows the three-way prompt with "Only the 2 unmodified" / "All 2 instances" / "Template only".
- Archiving Beach removes it from the palette; its instances stay in the grid, and "Show archived (1)" brings it back.

```bash
git add src/ui/palette src/app
git commit -m "feat(palette): template editor with three-way duration propagation"
```

---

## Task 18: Routine switcher and settings

**Files:**
- Create: `src/ui/routines/RoutineSwitcher.tsx`, `src/ui/routines/RoutineSettings.tsx`, `src/ui/routines/routines.css`
- Modify: `src/app/App.tsx`
- Test: `src/ui/routines/RoutineSwitcher.test.tsx`, `src/ui/routines/RoutineSettings.test.tsx`

- [ ] **Step 1: Write the failing tests**

`src/ui/routines/RoutineSwitcher.test.tsx`:
```tsx
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import * as repo from '@/data/repo'
import type { Routine } from '@/domain/types'
import { RoutineSwitcher } from './RoutineSwitcher'

let routines: Routine[]

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
  await repo.createRoutine({ name: 'Winter' })
  routines = await db.routines.toArray()
})

describe('RoutineSwitcher', () => {
  it('lists every routine with the active one selected', () => {
    const active = routines.find((r) => r.isActive)!
    render(<RoutineSwitcher routines={routines} active={active} onOpenSettings={vi.fn()} />)
    const select = screen.getByLabelText('Routine') as HTMLSelectElement
    expect(select.value).toBe(active.id)
    expect(screen.getByRole('option', { name: 'Default' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Winter' })).toBeInTheDocument()
  })

  it('switches the active routine', async () => {
    const active = routines.find((r) => r.isActive)!
    const other = routines.find((r) => !r.isActive)!
    render(<RoutineSwitcher routines={routines} active={active} onOpenSettings={vi.fn()} />)
    await userEvent.selectOptions(screen.getByLabelText('Routine'), other.id)
    await waitFor(async () => expect((await db.routines.get(other.id))?.isActive).toBe(true))
  })

  it('duplicates the active routine along with its instances', async () => {
    const active = routines.find((r) => r.name === 'Default')!
    await repo.setActiveRoutine(active.id)
    const refreshed = await db.routines.toArray()
    render(<RoutineSwitcher routines={refreshed} active={(await db.routines.get(active.id))!} onOpenSettings={vi.fn()} />)

    vi.spyOn(window, 'prompt').mockReturnValue('Summer')
    await userEvent.click(screen.getByRole('button', { name: /duplicate/i }))

    await waitFor(async () => {
      const copy = (await db.routines.toArray()).find((r) => r.name === 'Summer')
      expect(copy).toBeDefined()
      const copied = await db.instances.where('routineId').equals(copy!.id).count()
      expect(copied).toBe(31)
    })
  })
})
```

`src/ui/routines/RoutineSettings.test.tsx`:
```tsx
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import type { Routine } from '@/domain/types'
import { RoutineSettings } from './RoutineSettings'

let routine: Routine

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
  routine = (await db.routines.toArray())[0]!
})

describe('RoutineSettings', () => {
  it('shows the current bounds as times', () => {
    render(<RoutineSettings routine={routine} onClose={vi.fn()} />)
    expect((screen.getByLabelText('Day starts') as HTMLInputElement).value).toBe('08:00')
    expect((screen.getByLabelText('Day ends') as HTMLInputElement).value).toBe('00:00')
  })

  it('saves a new day start', async () => {
    render(<RoutineSettings routine={routine} onClose={vi.fn()} />)
    await userEvent.clear(screen.getByLabelText('Day starts'))
    await userEvent.type(screen.getByLabelText('Day starts'), '07:00')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => expect((await db.routines.get(routine.id))?.dayStart).toBe(420))
  })

  it('saves a per-day override', async () => {
    render(<RoutineSettings routine={routine} onClose={vi.fn()} />)
    await userEvent.clear(screen.getByLabelText('So starts'))
    await userEvent.type(screen.getByLabelText('So starts'), '10:00')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => {
      expect((await db.routines.get(routine.id))?.dayOverrides[5]?.start).toBe(600)
    })
  })

  it('rejects a day end at or before the day start', async () => {
    render(<RoutineSettings routine={routine} onClose={vi.fn()} />)
    await userEvent.clear(screen.getByLabelText('Day ends'))
    await userEvent.type(screen.getByLabelText('Day ends'), '07:00')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/after the day start/i)
    expect((await db.routines.get(routine.id))?.dayEnd).toBe(1440)
  })

  it('switches the suggester mode', async () => {
    render(<RoutineSettings routine={routine} onClose={vi.fn()} />)
    await userEvent.selectOptions(screen.getByLabelText('Phone suggester'), 'pick-template')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(async () => {
      expect((await db.routines.get(routine.id))?.suggesterMode).toBe('pick-template')
    })
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/ui/routines`
Expected: FAIL — both imports unresolved.

- [ ] **Step 3: Implement `src/ui/routines/routines.css`**

```css
.routine-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  font-size: 13px;
}
.routine-bar select { padding: 4px 6px; border: 1px solid #d4d4d8; border-radius: 5px; }
.routine-bar button {
  padding: 4px 8px; border: 1px solid #d4d4d8; border-radius: 5px;
  background: #fafafa; cursor: pointer; font-size: 12px;
}
.settings__grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 8px; margin-bottom: 10px; }
.settings__grid label { display: flex; flex-direction: column; gap: 2px; font-size: 11px; }
.settings__grid input { padding: 3px 5px; border: 1px solid #d4d4d8; border-radius: 4px; }
.settings__error { color: #b91c1c; font-size: 12px; margin: 0 0 8px; }
```

- [ ] **Step 4: Implement `src/ui/routines/RoutineSwitcher.tsx`**

```tsx
import * as repo from '@/data/repo'
import type { Routine } from '@/domain/types'
import './routines.css'

export type RoutineSwitcherProps = {
  routines: Routine[]
  active: Routine
  onOpenSettings: () => void
}

export function RoutineSwitcher({ routines, active, onOpenSettings }: RoutineSwitcherProps) {
  return (
    <div className="routine-bar">
      <label htmlFor="routine-select">Routine</label>
      <select
        id="routine-select"
        value={active.id}
        onChange={(event) => repo.setActiveRoutine(event.target.value)}
      >
        {routines.map((routine) => (
          <option key={routine.id} value={routine.id}>{routine.name}</option>
        ))}
      </select>

      <button
        type="button"
        onClick={async () => {
          const name = window.prompt('Name for the copy', `${active.name} copy`)
          if (name) await repo.duplicateRoutine(active.id, name)
        }}
      >
        Duplicate
      </button>

      <button
        type="button"
        onClick={async () => {
          const name = window.prompt('Name for the new routine')
          if (name) await repo.createRoutine({ name })
        }}
      >
        New
      </button>

      <button type="button" onClick={onOpenSettings}>Settings</button>
    </div>
  )
}
```

- [ ] **Step 5: Implement `src/ui/routines/RoutineSettings.tsx`**

```tsx
import { useState } from 'react'
import * as repo from '@/data/repo'
import { MAX_DAY_END, format, parse } from '@/domain/time'
import { WEEKDAYS, WEEKDAY_LABELS, type Min, type Routine, type SuggesterMode, type Weekday } from '@/domain/types'
import './routines.css'

type OverrideDraft = Partial<Record<Weekday, { start: string; end: string }>>

/** "" means "no override". `format` already renders 1440 as "00:00". */
function toField(value: Min | undefined): string {
  return value === undefined ? '' : format(value)
}

export function RoutineSettings({ routine, onClose }: { routine: Routine; onClose: () => void }) {
  const [name, setName] = useState(routine.name)
  const [dayStart, setDayStart] = useState(format(routine.dayStart))
  const [dayEnd, setDayEnd] = useState(toField(routine.dayEnd))
  const [mode, setMode] = useState<SuggesterMode>(routine.suggesterMode)
  const [error, setError] = useState<string | null>(null)
  const [overrides, setOverrides] = useState<OverrideDraft>(() => {
    const draft: OverrideDraft = {}
    for (const day of WEEKDAYS) {
      draft[day] = {
        start: toField(routine.dayOverrides[day]?.start),
        end: toField(routine.dayOverrides[day]?.end),
      }
    }
    return draft
  })

  /** "00:00" in an end field means midnight at the *end* of the day, i.e. 1440. */
  function parseEnd(value: string): Min {
    const minutes = parse(value)
    return (minutes === 0 ? 1440 : minutes) as Min
  }

  async function onSave() {
    let start: Min
    let end: Min
    try {
      start = parse(dayStart)
      end = parseEnd(dayEnd)
    } catch {
      setError('Times must be in HH:MM form.')
      return
    }
    if (end <= start) {
      setError('The day end must be after the day start.')
      return
    }
    if (end > MAX_DAY_END) {
      setError('The day cannot end later than 29:00.')
      return
    }

    const dayOverrides: Routine['dayOverrides'] = {}
    for (const day of WEEKDAYS) {
      const draft = overrides[day]
      if (!draft) continue
      const entry: { start?: Min; end?: Min } = {}
      if (draft.start !== '') entry.start = parse(draft.start)
      if (draft.end !== '') entry.end = parseEnd(draft.end)
      if (entry.start !== undefined || entry.end !== undefined) dayOverrides[day] = entry
    }

    await repo.updateRoutine(routine.id, {
      name, dayStart: start, dayEnd: end, dayOverrides, suggesterMode: mode,
    })
    onClose()
  }

  return (
    <div className="popover" role="dialog" aria-label="Routine settings">
      {error && <p className="settings__error" role="alert">{error}</p>}

      <label className="editor__field">
        <span>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>

      <div className="settings__grid">
        <label>
          <span>Day starts</span>
          <input aria-label="Day starts" value={dayStart} onChange={(e) => setDayStart(e.target.value)} />
        </label>
        <label>
          <span>Day ends</span>
          <input aria-label="Day ends" value={dayEnd} onChange={(e) => setDayEnd(e.target.value)} />
        </label>
      </div>

      <div className="settings__grid">
        {WEEKDAYS.map((day) => (
          <label key={day}>
            <span>{WEEKDAY_LABELS[day]} starts</span>
            <input
              aria-label={`${WEEKDAY_LABELS[day]} starts`}
              value={overrides[day]?.start ?? ''}
              placeholder="—"
              onChange={(e) =>
                setOverrides({ ...overrides, [day]: { start: e.target.value, end: overrides[day]?.end ?? '' } })
              }
            />
          </label>
        ))}
      </div>

      <label className="editor__field">
        <span>Phone suggester</span>
        <select
          aria-label="Phone suggester"
          value={mode}
          onChange={(e) => setMode(e.target.value as SuggesterMode)}
        >
          <option value="tap-slot">Tap a slot, then pick</option>
          <option value="pick-template">Pick a template, then tap a gap</option>
        </select>
      </label>

      <div className="popover__actions">
        <button type="button" onClick={onSave}>Save</button>
        <button type="button" onClick={onClose}>Cancel</button>
      </div>
    </div>
  )
}
```

Only the `start` half of each per-day override is exposed in the UI; the `end` half is stored and honoured by `dayBounds`, but a second column of fourteen inputs is not worth the space. Add it when a real routine needs it.

- [ ] **Step 6: Run tests to verify they pass**

Run: `npx vitest run src/ui/routines`
Expected: PASS, 8 tests.

- [ ] **Step 7: Mount from `src/app/App.tsx`**

Render `<RoutineSwitcher routines={routines} active={routine} onOpenSettings={() => open({ kind: 'routine-settings' })} />` above the flex row, and add:

```tsx
      {editing.kind === 'routine-settings' && (
        <RoutineSettings routine={routine} onClose={close} />
      )}
```

`routines` comes from the existing `useRoutineData()` destructure.

- [ ] **Step 8: Verify by hand and commit**

Run: `npm run dev`
- Duplicating "Default" as "Summer" switches to it with all 31 instances copied; the palette is unchanged.
- Deleting a block in Summer leaves Default untouched.
- Setting `So starts` to `10:00` hatches Saturday's 08:00–10:00 cells.
- Setting the day end to `07:00` refuses with an inline error.

```bash
git add src/ui/routines src/app
git commit -m "feat(routines): switcher, duplication, bounds, and per-day overrides"
```

---

## Task 19: Current-event logic

**Files:**
- Create: `src/domain/now.ts`
- Test: `src/domain/now.test.ts`

The phone header shows what is happening now and what is next. This is the same rule v2's `/now` endpoint runs server-side, including the past-midnight clause from spec §9, so it lives in the domain rather than in a component.

- [ ] **Step 1: Write the failing tests**

`src/domain/now.test.ts`:
```ts
import { describe, expect, it } from 'vitest'
import { currentAndNext, localNow } from './now'
import type { Instance, Min, Weekday } from './types'

function inst(id: string, weekday: number, startMin: number, durationMin: number): Instance {
  return {
    id, routineId: 'r1', templateId: 't1', weekday: weekday as Weekday,
    startMin: startMin as Min, durationMin,
    customDuration: false, pinned: false,
    updatedAt: 0, deletedAt: null, dirty: false,
  }
}

describe('currentAndNext', () => {
  const week = [
    inst('mon-work', 0, 1200, 240),  // Mon 20:00 → 24:00
    inst('tue-wake', 1, 510, 30),    // Tue 08:30 → 09:00
    inst('tue-piano', 1, 600, 60),   // Tue 10:00 → 11:00
  ]

  it('finds the instance containing the current minute', () => {
    const result = currentAndNext(week, 1 as Weekday, 520 as Min)
    expect(result.current?.id).toBe('tue-wake')
    expect(result.remainingMin).toBe(20)
  })

  it('reports the next instance later the same day', () => {
    const result = currentAndNext(week, 1 as Weekday, 520 as Min)
    expect(result.next?.id).toBe('tue-piano')
  })

  it('returns no current instance in a gap', () => {
    const result = currentAndNext(week, 1 as Weekday, 570 as Min)
    expect(result.current).toBeUndefined()
    expect(result.next?.id).toBe('tue-piano')
  })

  it('keeps yesterday\'s spillover current after midnight', () => {
    // 00:30 Tuesday: Monday's 20:00 + 4h block runs to 24:00, so it has just ended.
    expect(currentAndNext(week, 2 as Weekday, 30 as Min).current).toBeUndefined()

    const longer = [inst('mon-late', 0, 1380, 180)] // Mon 23:00 → 02:00
    const result = currentAndNext(longer, 1 as Weekday, 30 as Min)
    expect(result.current?.id).toBe('mon-late')
    expect(result.remainingMin).toBe(90)
  })

  it('wraps from Sunday back to Monday when looking at the previous day', () => {
    const sunday = [inst('sun-late', 6, 1380, 180)] // Ne 23:00 → 02:00
    expect(currentAndNext(sunday, 0 as Weekday, 30 as Min).current?.id).toBe('sun-late')
  })

  it('ignores soft-deleted instances', () => {
    const deleted = [{ ...inst('x', 1, 510, 30), deletedAt: 5 }]
    expect(currentAndNext(deleted, 1 as Weekday, 520 as Min).current).toBeUndefined()
  })
})

describe('localNow', () => {
  it('converts an instant to a Monday-zero weekday and minute in a zone', () => {
    // 2026-07-22 is a Wednesday. 18:30 UTC is 20:30 in Prague (CEST, UTC+2).
    const at = new Date('2026-07-22T18:30:00Z')
    expect(localNow('Europe/Prague', at)).toEqual({ weekday: 2, nowMin: 1230 })
  })

  it('handles the Sunday-to-Monday index shift', () => {
    // 2026-07-26 is a Sunday.
    const at = new Date('2026-07-26T10:00:00Z')
    expect(localNow('Europe/Prague', at).weekday).toBe(6)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/domain/now.test.ts`
Expected: FAIL — `Failed to resolve import "./now"`.

- [ ] **Step 3: Implement `src/domain/now.ts`**

```ts
import { MINUTES_PER_DAY } from './time'
import type { Instance, Min, Weekday } from './types'

export type NowState = {
  current: Instance | undefined
  next: Instance | undefined
  /** Minutes left in `current`, or 0 when nothing is current. */
  remainingMin: number
}

/**
 * Resolve an instant into this app's weekday index and minute-of-day for a
 * given IANA zone. `Intl` is used rather than raw `Date` getters so the result
 * follows the routine's zone, not the host's.
 */
export function localNow(timezone: string, at: Date = new Date()): { weekday: Weekday; nowMin: Min } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(at)

  const lookup = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? ''

  // Intl reports Sunday-first names; this app indexes Monday as 0.
  const order: Record<string, Weekday> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }
  const weekday = order[lookup('weekday')] ?? 0
  const nowMin = (Number(lookup('hour')) * 60 + Number(lookup('minute'))) as Min

  return { weekday, nowMin }
}

/**
 * What is happening now and what is next.
 * The second clause of `isCurrent` covers an instance that started yesterday and
 * spills past midnight — possible because an instance never wraps columns.
 */
export function currentAndNext(instances: Instance[], weekday: Weekday, nowMin: Min): NowState {
  const live = instances.filter((i) => i.deletedAt === null)
  const yesterday = ((weekday + 6) % 7) as Weekday

  const current = live.find((i) => {
    if (i.weekday === weekday) {
      return i.startMin <= nowMin && nowMin < i.startMin + i.durationMin
    }
    if (i.weekday === yesterday) {
      const shifted = nowMin + MINUTES_PER_DAY
      return i.startMin <= shifted && shifted < i.startMin + i.durationMin
    }
    return false
  })

  const next = live
    .filter((i) => i.weekday === weekday && i.startMin > nowMin)
    .sort((a, b) => a.startMin - b.startMin)[0]

  const remainingMin = current
    ? (current.weekday === weekday
        ? current.startMin + current.durationMin - nowMin
        : current.startMin + current.durationMin - (nowMin + MINUTES_PER_DAY))
    : 0

  return { current, next, remainingMin }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/domain/now.test.ts`
Expected: PASS, 8 tests.

- [ ] **Step 5: Commit**

```bash
git add src/domain
git commit -m "feat(domain): current and next instance resolution across midnight"
```

---

## Task 20: Phone layout and the slot sheet

**Files:**
- Create: `src/ui/phone/PhoneWeek.tsx`, `src/ui/phone/NowBanner.tsx`, `src/ui/suggester/SlotSheet.tsx`, `src/ui/phone/phone.css`
- Modify: `src/app/App.tsx`
- Test: `src/ui/phone/PhoneWeek.test.tsx`

Mode A only, per spec §13: tap an empty slot, pick a template from a usage-sorted sheet. Mode B is v3.

- [ ] **Step 1: Write the failing test**

`src/ui/phone/PhoneWeek.test.tsx`:
```tsx
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/db'
import { seedIfEmpty } from '@/data/seed'
import type { Instance, Routine, Template } from '@/domain/types'
import { PhoneWeek } from './PhoneWeek'

let routine: Routine
let templates: Template[]
let instances: Instance[]

beforeEach(async () => {
  await db.delete()
  await db.open()
  await seedIfEmpty()
  routine = (await db.routines.toArray())[0]!
  templates = await db.templates.toArray()
  instances = await db.instances.toArray()
})

function renderPhone() {
  return render(
    <PhoneWeek routine={routine} templates={templates} instances={instances} initialWeekday={0} />,
  )
}

describe('PhoneWeek', () => {
  it('shows one day at a time, starting on the given weekday', () => {
    renderPhone()
    expect(screen.getByRole('heading', { name: 'Po' })).toBeInTheDocument()
    expect(screen.queryByTestId('day-column-1')).not.toBeInTheDocument()
  })

  it('steps to the next and previous day', async () => {
    renderPhone()
    await userEvent.click(screen.getByRole('button', { name: /next day/i }))
    expect(screen.getByRole('heading', { name: 'Út' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /previous day/i }))
    expect(screen.getByRole('heading', { name: 'Po' })).toBeInTheDocument()
  })

  it('wraps from Sunday to Monday', async () => {
    render(<PhoneWeek routine={routine} templates={templates} instances={instances} initialWeekday={6} />)
    await userEvent.click(screen.getByRole('button', { name: /next day/i }))
    expect(screen.getByRole('heading', { name: 'Po' })).toBeInTheDocument()
  })

  it('opens the slot sheet on an empty slot and places the chosen template', async () => {
    renderPhone()
    // Monday 11:00 is empty in the seed.
    await userEvent.click(screen.getByTestId('slot-0-660'))
    const sheet = await screen.findByRole('dialog', { name: /add at 11:00/i })
    const piano = templates.find((t) => t.name === 'Piano')!
    await userEvent.click(within(sheet).getByRole('button', { name: /Piano/ }))

    await waitFor(async () => {
      const added = (await db.instances.toArray())
        .find((i) => i.templateId === piano.id && i.weekday === 0 && i.startMin === 660)
      expect(added).toBeDefined()
    })
  })

  it('filters the sheet by search text', async () => {
    renderPhone()
    await userEvent.click(screen.getByTestId('slot-0-660'))
    const sheet = await screen.findByRole('dialog')
    await userEvent.type(within(sheet).getByLabelText('Search'), 'bru')
    expect(within(sheet).getByRole('button', { name: /Brusle/ })).toBeInTheDocument()
    expect(within(sheet).queryByRole('button', { name: /Piano/ })).not.toBeInTheDocument()
  })

  it('reports a rejected placement', async () => {
    renderPhone()
    // Beach is 2h and Monday's day ends at 24:00, so 23:00 cannot hold it.
    await userEvent.click(screen.getByTestId('slot-0-1380'))
    const sheet = await screen.findByRole('dialog')
    await userEvent.click(within(sheet).getByRole('button', { name: /Beach/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/bounds/i)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/ui/phone/PhoneWeek.test.tsx`
Expected: FAIL — `Failed to resolve import "./PhoneWeek"`.

- [ ] **Step 3: Implement `src/ui/phone/phone.css`**

```css
.phone { padding: 8px 8px calc(8px + env(safe-area-inset-bottom)); }
.phone__nav { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.phone__nav h2 { flex: 1; text-align: center; margin: 0; font-size: 16px; }
.phone__nav button {
  padding: 6px 12px; border: 1px solid #d4d4d8; border-radius: 6px;
  background: #fafafa; font-size: 16px; cursor: pointer;
}
.phone__day { position: relative; border: 1px solid #d4d4d8; }
.phone__slot {
  height: 28px; border-top: 1px solid #f4f4f5;
  display: flex; align-items: center; padding-left: 4px;
  font-size: 10px; color: #a1a1aa; background: none; width: 100%; text-align: left;
}
.phone__slot--out-of-bounds { background: #fafafa; }

.now-banner {
  background: #18181b; color: #fff; border-radius: 8px;
  padding: 8px 10px; margin-bottom: 8px; font-size: 13px;
}
.now-banner__next { opacity: 0.75; font-size: 12px; }

.sheet {
  position: fixed; left: 0; right: 0; bottom: 0;
  max-height: 70vh; overflow-y: auto;
  background: #fff; border-top-left-radius: 14px; border-top-right-radius: 14px;
  box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.2);
  padding: 12px 12px calc(12px + env(safe-area-inset-bottom));
  z-index: 30;
}
.sheet__search { width: 100%; padding: 8px; font-size: 16px; border: 1px solid #d4d4d8; border-radius: 8px; margin-bottom: 8px; }
.sheet__list { display: flex; flex-direction: column; gap: 6px; }
```

- [ ] **Step 4: Implement `src/ui/phone/NowBanner.tsx`**

```tsx
import { currentAndNext, localNow } from '@/domain/now'
import { format } from '@/domain/time'
import type { Instance, Routine, Template } from '@/domain/types'

export function NowBanner({
  routine, instances, templatesById,
}: { routine: Routine; instances: Instance[]; templatesById: Map<string, Template> }) {
  const { weekday, nowMin } = localNow(routine.timezone)
  const { current, next, remainingMin } = currentAndNext(instances, weekday, nowMin)

  const label = (instance: Instance | undefined) => {
    const template = instance && templatesById.get(instance.templateId)
    return template ? `${template.icon} ${template.name}` : null
  }

  return (
    <div className="now-banner">
      <div>
        {current
          ? `${label(current)} · ${remainingMin} min left`
          : 'Nothing scheduled right now'}
      </div>
      {next && (
        <div className="now-banner__next">
          Next: {label(next)} at {format(next.startMin)}
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 5: Implement `src/ui/suggester/SlotSheet.tsx`**

```tsx
import { useMemo, useState } from 'react'
import * as repo from '@/data/repo'
import { sortByUsage } from '@/domain/library'
import { format } from '@/domain/time'
import type { Instance, Min, Template, Weekday } from '@/domain/types'
import { formatDuration } from '@/ui/palette/TemplateCard'

export type SlotSheetProps = {
  routineId: string
  weekday: Weekday
  startMin: Min
  templates: Template[]
  instances: Instance[]
  onClose: () => void
}

export function SlotSheet({
  routineId, weekday, startMin, templates, instances, onClose,
}: SlotSheetProps) {
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)

  const ordered = useMemo(() => sortByUsage(templates, instances), [templates, instances])
  const shown = ordered.filter((t) => t.name.toLowerCase().includes(query.trim().toLowerCase()))

  async function place(template: Template) {
    try {
      await repo.addInstance({ routineId, templateId: template.id, weekday, startMin })
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    }
  }

  return (
    <div className="sheet" role="dialog" aria-label={`Add at ${format(startMin)}`}>
      {error && <p className="settings__error" role="alert">{error}</p>}

      <input
        className="sheet__search"
        aria-label="Search"
        placeholder="Search templates"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />

      <div className="sheet__list">
        {shown.map((template) => (
          <button
            key={template.id}
            type="button"
            className="template-card"
            style={{ background: template.color }}
            onClick={() => place(template)}
          >
            <span>{template.icon}</span>
            <span>{template.name}</span>
            <span className="template-card__duration">{formatDuration(template.defaultDurationMin)}</span>
          </button>
        ))}
        <button type="button" className="palette__new" onClick={onClose}>Cancel</button>
      </div>
    </div>
  )
}
```

Mode B (`pick-template`) is v3; the setting persists now so the routine record does not need migrating later.

- [ ] **Step 6: Implement `src/ui/phone/PhoneWeek.tsx`**

```tsx
import { useMemo, useState } from 'react'
import { dayBounds } from '@/domain/collision'
import { assignLanes } from '@/domain/layout'
import { format } from '@/domain/time'
import { WEEKDAY_LABELS, type Instance, type Min, type Routine, type Template, type Weekday } from '@/domain/types'
import { InstanceBlock } from '@/ui/grid/InstanceBlock'
import { slotStarts } from '@/ui/grid/geometry'
import { SlotSheet } from '@/ui/suggester/SlotSheet'
import { NowBanner } from './NowBanner'
import './phone.css'

export type PhoneWeekProps = {
  routine: Routine
  templates: Template[]
  instances: Instance[]
  initialWeekday: Weekday
  onSelectInstance?: (instanceId: string) => void
}

export function PhoneWeek({
  routine, templates, instances, initialWeekday, onSelectInstance,
}: PhoneWeekProps) {
  const [weekday, setWeekday] = useState<Weekday>(initialWeekday)
  const [slot, setSlot] = useState<Min | null>(null)

  const templatesById = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates])
  const bounds = dayBounds(routine, weekday)
  const forDay = instances.filter((i) => i.weekday === weekday)

  // Parenthesised deliberately: `as` binds tighter than `%`, so dropping the
  // outer parens would assert on the literal 7 instead of the result.
  const step = (delta: number) => setWeekday(((((weekday + delta) % 7) + 7) % 7) as Weekday)

  return (
    <div className="phone">
      <NowBanner routine={routine} instances={instances} templatesById={templatesById} />

      <div className="phone__nav">
        <button type="button" aria-label="previous day" onClick={() => step(-1)}>‹</button>
        <h2>{WEEKDAY_LABELS[weekday]}</h2>
        <button type="button" aria-label="next day" onClick={() => step(1)}>›</button>
      </div>

      <div className="phone__day">
        {slotStarts(bounds).map((start) => (
          <button
            key={start}
            type="button"
            className="phone__slot"
            data-testid={`slot-${weekday}-${start}`}
            onClick={() => setSlot(start)}
          >
            {format(start)}
          </button>
        ))}

        {assignLanes(forDay).map(({ instance, lane, lanes }) => {
          const template = templatesById.get(instance.templateId)
          if (!template) return null
          return (
            <InstanceBlock
              key={instance.id}
              instance={instance}
              template={template}
              bounds={bounds}
              lane={lane}
              lanes={lanes}
              onSelect={onSelectInstance}
            />
          )
        })}
      </div>

      {slot !== null && (
        <SlotSheet
          routineId={routine.id}
          weekday={weekday}
          startMin={slot}
          templates={templates}
          instances={instances}
          onClose={() => setSlot(null)}
        />
      )}
    </div>
  )
}
```

- [ ] **Step 7: Run tests to verify they pass**

Run: `npx vitest run src/ui/phone/PhoneWeek.test.tsx`
Expected: PASS, 6 tests.

Note that `InstanceBlock` calls `useDraggable`, which requires a `DndContext` ancestor. If these tests throw `useDraggable must be used within a DndContext`, wrap the phone tree in `<DndContext>` inside `PhoneWeek` — a context with no sensors is inert and costs nothing:

```tsx
import { DndContext } from '@dnd-kit/core'
// wrap the returned <div className="phone"> in <DndContext> … </DndContext>
```

- [ ] **Step 8: Switch layouts — final `src/app/App.tsx`**

Both layouts mount the same overlays, so they are factored into one component rather than repeated per branch. This is the complete file:

```tsx
import { useEffect, useState } from 'react'
import { seedIfEmpty } from '@/data/seed'
import { localNow } from '@/domain/now'
import type { Instance, Routine, Template } from '@/domain/types'
import { PlannerDnd } from '@/ui/dnd/PlannerDnd'
import { WeekGrid } from '@/ui/grid/WeekGrid'
import { InstancePopover } from '@/ui/instance/InstancePopover'
import { NewTemplateDialog, TemplateEditor } from '@/ui/palette/TemplateEditor'
import { TemplatePalette } from '@/ui/palette/TemplatePalette'
import { PhoneWeek } from '@/ui/phone/PhoneWeek'
import { RoutineSettings } from '@/ui/routines/RoutineSettings'
import { RoutineSwitcher } from '@/ui/routines/RoutineSwitcher'
import { useUi } from './store'
import { usePhoneLayout } from './useMediaQuery'
import { useRoutineData } from './useRoutineData'

function Overlays({
  routine, templates, instances,
}: { routine: Routine; templates: Template[]; instances: Instance[] }) {
  const editing = useUi((s) => s.editing)
  const close = useUi((s) => s.close)

  if (editing.kind === 'instance') {
    const instance = instances.find((i) => i.id === editing.instanceId)
    const template = instance && templates.find((t) => t.id === instance.templateId)
    if (!instance || !template) return null
    return <InstancePopover instance={instance} template={template} onClose={close} />
  }

  if (editing.kind === 'template') {
    const template = templates.find((t) => t.id === editing.templateId)
    return template ? <TemplateEditor template={template} onClose={close} /> : null
  }

  if (editing.kind === 'new-template') return <NewTemplateDialog onClose={close} />
  if (editing.kind === 'routine-settings') return <RoutineSettings routine={routine} onClose={close} />

  return null
}

export function App() {
  const [ready, setReady] = useState(false)
  const { routine, routines, templates, instances, loading } = useRoutineData()
  const open = useUi((s) => s.open)
  const phone = usePhoneLayout()

  useEffect(() => {
    seedIfEmpty().then(() => setReady(true))
  }, [])

  if (!ready || loading || !routine) return <p style={{ padding: 16 }}>Loading…</p>

  if (phone) {
    return (
      <>
        <PhoneWeek
          routine={routine}
          templates={templates}
          instances={instances}
          initialWeekday={localNow(routine.timezone).weekday}
          onSelectInstance={(instanceId) => open({ kind: 'instance', instanceId })}
        />
        <Overlays routine={routine} templates={templates} instances={instances} />
      </>
    )
  }

  return (
    <PlannerDnd routineId={routine.id}>
      <main style={{ padding: 16 }}>
        <RoutineSwitcher
          routines={routines}
          active={routine}
          onOpenSettings={() => open({ kind: 'routine-settings' })}
        />
        <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
          <TemplatePalette
            templates={templates}
            instances={instances}
            onEdit={(templateId) => open({ kind: 'template', templateId })}
            onNew={() => open({ kind: 'new-template' })}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <WeekGrid
              routine={routine}
              templates={templates}
              instances={instances}
              onSelectInstance={(instanceId) => open({ kind: 'instance', instanceId })}
            />
          </div>
        </div>
      </main>
      <Overlays routine={routine} templates={templates} instances={instances} />
    </PlannerDnd>
  )
}
```

This supersedes the partial edits in Tasks 12, 14, 16, 17, and 18 — those steps built the file up incrementally so each task stayed runnable; this is where it lands.

- [ ] **Step 9: Verify on a phone-sized viewport and commit**

Run: `npm run dev`, open DevTools device toolbar at iPhone width.
- The day opens on today with the now banner on top.
- `›` and `‹` step through the week and wrap around.
- Tapping an empty slot opens the sheet; picking Piano places it.
- Tapping the 23:00 slot and picking Beach shows the out-of-bounds error inside the sheet.

Run: `npx vitest run && npm run typecheck`
Expected: PASS; typecheck silent.

```bash
git add src/ui src/app
git commit -m "feat(phone): single-day view, now banner, and tap-to-place slot sheet"
```

---

## Task 21: PWA installability

**Files:**
- Create: `public/logo.svg`
- Modify: `vite.config.ts`, `index.html`, `package.json`

- [ ] **Step 1: Create `public/logo.svg`**

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="96" fill="#18181b"/>
  <rect x="96" y="128" width="96" height="96" rx="12" fill="#38BDF8"/>
  <rect x="208" y="128" width="96" height="192" rx="12" fill="#F87171"/>
  <rect x="320" y="128" width="96" height="128" rx="12" fill="#34D399"/>
  <rect x="96" y="240" width="96" height="144" rx="12" fill="#FBBF24"/>
  <rect x="320" y="272" width="96" height="112" rx="12" fill="#B388FF"/>
</svg>
```

- [ ] **Step 2: Generate the icon set**

Run: `npx @vite-pwa/assets-generator@latest --preset minimal-2023 public/logo.svg`
Expected: writes `public/pwa-64x64.png`, `public/pwa-192x192.png`, `public/pwa-512x512.png`, `public/maskable-icon-512x512.png`, and `public/apple-touch-icon-180x180.png`.

- [ ] **Step 3: Add the plugin to `vite.config.ts`**

```ts
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon-180x180.png'],
      manifest: {
        name: 'Calendizer',
        short_name: 'Calendizer',
        description: 'Weekly routine planner',
        theme_color: '#18181b',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
      },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
  },
})
```

- [ ] **Step 4: Add the iOS meta tags to `index.html`**

Inside `<head>`, after the viewport tag:

```html
    <meta name="theme-color" content="#18181b" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="Calendizer" />
    <link rel="apple-touch-icon" href="/apple-touch-icon-180x180.png" />
```

`apple-mobile-web-app-capable` is what makes the home-screen launch drop Safari's chrome. Without it the app opens in a normal browser tab and none of this feels native.

- [ ] **Step 5: Verify the built manifest and service worker**

Run: `npm run build && npm run preview`
Expected: `dist/manifest.webmanifest` and `dist/sw.js` exist. Open the preview URL, then DevTools → Application → Manifest: no errors, icons listed, "Installable" shown.

To confirm on the phone, serve the build over HTTPS on the LAN (`npx vite preview --host` behind a tunnel, or deploy) and use Share → Add to Home Screen. Launching from the icon should show no address bar.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(pwa): manifest, icons, service worker, and iOS home-screen meta"
```

---

## Task 22: End-to-end drag and resize

**Files:**
- Create: `playwright.config.ts`, `e2e/planner.spec.ts`
- Modify: `package.json`

dnd-kit's pointer sensor cannot be driven meaningfully in jsdom, so drag and resize get real-browser coverage. Everything else is already covered by unit tests.

- [ ] **Step 1: Install Playwright**

Run: `npm i -D @playwright/test && npx playwright install chromium`
Expected: browser downloads and the package appears in `devDependencies`.

- [ ] **Step 2: Create `playwright.config.ts`**

```ts
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 1280, height: 900 },
  },
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env['CI'],
    timeout: 120_000,
  },
})
```

- [ ] **Step 3: Add the script to `package.json`**

```json
    "test:e2e": "playwright test"
```

- [ ] **Step 4: Write `e2e/planner.spec.ts`**

```ts
import { expect, test, type Page } from '@playwright/test'

/** Each test starts from a fresh seed. */
test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => indexedDB.deleteDatabase('calendizer'))
  await page.reload()
  await expect(page.getByRole('columnheader', { name: 'Po' })).toBeVisible()
})

async function dragTo(page: Page, source: string, target: string) {
  const from = page.locator(source)
  const to = page.locator(target)
  const a = (await from.boundingBox())!
  const b = (await to.boundingBox())!
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  // Two moves: the first clears dnd-kit's 4px activation distance.
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10, { steps: 5 })
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 })
  await page.mouse.up()
}

test('drags a template from the palette into the week', async ({ page }) => {
  const tuesday = page.getByTestId('day-column-1')
  await expect(tuesday.getByText('Piano')).toHaveCount(0)

  const piano = page.locator('[data-testid^="template-card-"]', { hasText: 'Piano' })
  await dragTo(page, `[data-testid="${await piano.getAttribute('data-testid')}"]`,
    '[data-testid="day-column-1"] [data-slot-start="660"]')

  await expect(tuesday.getByText('Piano')).toHaveCount(1)
})

test('moves an existing instance to another day', async ({ page }) => {
  await expect(page.getByTestId('day-column-0').getByText('Brusle')).toHaveCount(1)

  const brusle = page.getByTestId('day-column-0').locator('[data-instance-id]', { hasText: 'Brusle' })
  const id = await brusle.getAttribute('data-instance-id')
  await dragTo(page, `[data-instance-id="${id}"]`,
    '[data-testid="day-column-2"] [data-slot-start="660"]')

  await expect(page.getByTestId('day-column-0').getByText('Brusle')).toHaveCount(0)
  await expect(page.getByTestId('day-column-2').getByText('Brusle')).toHaveCount(1)
})

test('allows a drop onto a pinned instance', async ({ page }) => {
  const piano = page.locator('[data-testid^="template-card-"]', { hasText: 'Piano' })
  await dragTo(page, `[data-testid="${await piano.getAttribute('data-testid')}"]`,
    '[data-testid="day-column-0"] [data-slot-start="510"]')

  // 08:30 Monday holds the pinned wake-up block; the two share the column.
  await expect(page.getByTestId('day-column-0').getByText('Piano')).toHaveCount(1)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('refuses a drop that runs past the end of the day', async ({ page }) => {
  const beach = page.locator('[data-testid^="template-card-"]', { hasText: 'Beach' })
  await dragTo(page, `[data-testid="${await beach.getAttribute('data-testid')}"]`,
    '[data-testid="day-column-0"] [data-slot-start="1380"]')

  await expect(page.getByRole('alert')).toContainText(/bounds/i)
  await expect(page.getByTestId('day-column-0').getByText('Beach')).toHaveCount(0)
})

test('resizes an instance by dragging its bottom edge', async ({ page }) => {
  const brusle = page.getByTestId('day-column-0').locator('[data-instance-id]', { hasText: 'Brusle' })
  const before = (await brusle.boundingBox())!.height

  const handle = brusle.locator('[aria-label="resize"]')
  const box = (await handle.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 28, { steps: 5 })
  await page.mouse.up()

  await expect(async () => {
    expect((await brusle.boundingBox())!.height).toBeGreaterThan(before)
  }).toPass()

  await page.reload()
  await expect(async () => {
    expect((await page.getByTestId('day-column-0')
      .locator('[data-instance-id]', { hasText: 'Brusle' })
      .boundingBox())!.height).toBeGreaterThan(before)
  }).toPass()
})
```

The final reload assertion is the point of the test: it proves the resize was persisted, not just rendered.

- [ ] **Step 5: Run the suite**

Run: `npm run test:e2e`
Expected: PASS, 4 tests.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "test(e2e): playwright coverage for drag, move, pinned rejection, and resize"
```

---

## Final verification

- [ ] **Run everything**

```bash
npm run typecheck
npx vitest run
npm run test:e2e
npm run build
```

Expected: typecheck silent; ~100 unit tests pass across `src/domain`, `src/data`, `src/app`, and `src/ui`; 4 e2e tests pass; build succeeds with a manifest and service worker in `dist/`.

- [ ] **Confirm the v1 scope is met**

| Spec requirement | Where |
|---|---|
| Templates: name, icon, colour, default duration | Tasks 7, 12, 17 |
| Name/icon/colour propagate to all instances | Task 17 (live query re-render) |
| Three-way duration propagation with counts | Tasks 5, 7, 17 |
| `customDuration` set on instance resize | Tasks 7, 15, 16 |
| Global library, archive flag + unarchive toggle, usage sort | Tasks 12, 17 |
| Times as branded integer minutes | Task 2 |
| Instance never wraps; day may exceed 1440 | Tasks 3, 8, 18, 19 |
| Bounds are routine settings, with per-day overrides | Tasks 3, 18 |
| Pinned: undraggable, undroppable-onto | Tasks 3, 7, 14, 15 |
| Free overlaps allowed and shown side by side | Tasks 4, 11 |
| Desktop drag, move, resize | Tasks 13, 14, 15, 22 |
| Phone: one day, now banner, mode A sheet | Tasks 19, 20 |
| Multiple routines, duplication | Tasks 7, 18 |
| Local-only persistence behind a port | Tasks 6, 7 |
| PWA installable to the iOS home screen | Task 21 |
| Seed fixture from the original spreadsheet | Task 8 |

- [ ] **Deploy** (optional, but the only way to install on the phone)

Run: `npx vercel --prod` or `npx netlify deploy --prod --dir dist`
Then on the iPhone: open the URL in Safari → Share → Add to Home Screen → launch from the icon and confirm there is no address bar.

---

## Known risks

Real, accepted for v1, listed so they are not rediscovered as surprises.

- **Click versus drag on palette cards.** A `<button>` carrying dnd-kit's listeners serves both. The 4px activation distance separates them, but keyboard activation of a draggable button is weak. If it misbehaves, split the card into a drag surface plus a small explicit edit affordance.
- **Resizing into an overlap reflows lanes mid-drag.** Widths change under the cursor as a cluster forms. Cosmetic, but it will look jumpy. Fix if it becomes annoying by freezing lane widths while a resize is active.
- **Tombstones are never purged.** Spec §4 calls for a 30-day purge; no task implements it because nothing in v1 reads deleted rows. Add it with the sync engine in v2, where unbounded tombstones actually cost something.
- **`timezone` is stored but not editable.** Seeded from the browser at routine creation and never surfaced in settings. Only matters once `/now` exists in v2; add the field then.
- **Client-clock last-write-wins.** Not exercised in v1 (no sync), but `updatedAt` comes from `Date.now()` on the writing device. Fine for one user; it would not survive a second writer.
- **No IndexedDB migration story.** The Dexie schema is at version 1. Any change to the stores in v2 needs a `version(2).upgrade()` block, since existing installs hold real data.

## Deferred to later plans

- **v2** — Supabase auth and sync, `GET /ics/:token` with `TZID`-anchored `RRULE`, `GET /now/:token` (reuses `currentAndNext` and `localNow` from Task 19 unchanged), Scriptable widget script.
- **v3** — Suggester scoring (`src/domain/suggest.ts`), mode B gap highlighting, top-3 suggestions in the slot sheet.
- **Later** — Dated exceptions, phone drag, usage stats.

