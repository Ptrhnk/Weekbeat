# Calendizer — Design Spec

**Date:** 2026-07-22
**Status:** Approved, ready for implementation planning

## 1. Problem

A weekly routine planner built around an unusual inversion of the normal calendar
model: you define *what* you do and *how long it takes* first, then place those
definitions into a week. The week is a repeating template, not a dated calendar —
the same seven days every week, with no concept of "the 14th" in v1.

The existing workflow is a Google Sheet: a bank of coloured, named, duration-sized
blocks at the top, and a Po–Ne grid below with 30-minute rows that those blocks get
copied into. The app replaces that sheet.

Two usage contexts:

- **Desktop** — planning. Drag blocks from a palette onto the week.
- **iPhone** — consumption and quick edits. No dragging; tap-driven placement.
  Installed to the home screen so it looks and launches like a native app.

## 2. Platform decision

**Vite + React + PWA.** Not React Native.

The requirement as stated — "webapp that can be added to the iPhone home screen and
look native" — is the definition of a PWA. React Native produces a native binary
distributed through TestFlight or the App Store; "add to home screen" does not apply
to it. `react-native-web` can emit a PWA, but a custom time-grid with desktop
drag-and-drop fights RN's primitives rather than using them.

### Accepted consequences

- **No home-screen or lock-screen widget from the PWA itself.** WidgetKit is
  Swift-only. Mitigated by the two endpoints in §9.
- **No Live Activities / Dynamic Island.** No workaround; accepted.
- **Push notifications** require the app to be installed to the home screen
  (iOS 16.4+). No background sync. Accepted for v1.
- **Escape hatch:** Capacitor can wrap the identical Vite build later, at which
  point a native widget extension becomes possible without rewriting the app.

## 3. Core concepts

Three entities, and the relationships between them are the whole design.

- **Template** — a library entry: name, icon, colour, default duration. Global,
  shared across all routines. "Piano, 🎹, pink, 1h."
- **Instance** — a template placed into a routine's week at a weekday and start
  time. "Piano on Tuesday at 10:00 for 1h."
- **Routine** — a named week: its instances, its day bounds, its settings.
  "Summer 2026", "Winter", "Injured".

### Template → instance propagation

- **Name, icon, and colour propagate silently to all instances, always.** Renaming
  "Brusle" renames it everywhere. This is the primary reason templates exist.
- **Duration is seeded from the template at drop time**, then owned by the instance.
- **Changing a template's default duration prompts** with three choices:
  1. Apply to all instances
  2. Apply only to instances still at the old duration — i.e. `customDuration === false`
     (**default**; the UI shows the affected count)
  3. Template only; leave every instance alone
- **Editing one instance's duration** affects only that instance, with no prompt, and
  sets `customDuration = true` — permanently excluding it from choice 2 above.

`customDuration` is stored, never derived. It cannot be computed by comparing against
the template, because the template's own duration moves.

### Library scope

One global template library. Routines are week layouts only; switching routines does
not change the palette. Templates that fall out of use get `archived = true`, hiding
them from the palette without deleting the instances that reference them. The palette
sorts by usage in the current routine, so seasonal templates sink on their own.

## 4. Data model

```ts
type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6   // 0 = Monday, matching Po–Ne

type Routine = {
  id: string
  name: string
  timezone: string                // IANA, e.g. "Europe/Prague"
  dayStart: Min                   // 480 = 08:00
  dayEnd: Min                     // 1410 = 23:30; may exceed 1440, capped 1740
  dayOverrides: Partial<Record<Weekday, { start?: Min; end?: Min }>>
  suggesterMode: 'tap-slot' | 'pick-template'   // default 'tap-slot'
  publicToken: string             // for /ics and /now URLs; revocable
  isActive: boolean
  updatedAt: number
  deletedAt: number | null
  dirty: boolean
}

type Template = {
  id: string
  name: string
  icon: string                    // emoji
  color: string                   // hex
  defaultDurationMin: number      // multiple of 30
  archived: boolean
  updatedAt: number
  deletedAt: number | null
  dirty: boolean
}

type Instance = {
  id: string
  routineId: string
  templateId: string
  weekday: Weekday
  startMin: Min                   // always % 30 === 0
  durationMin: number             // multiple of 30
  customDuration: boolean
  pinned: boolean
  updatedAt: number
  deletedAt: number | null
  dirty: boolean
}
```

### Why times are integers, not `"HH:MM"`

`Min` is minutes from local midnight. Strings fail in specific, quiet ways:

- **Carry bugs.** `"09:45" + 30` naively yields `"09:75"`.
- **Sort depends on perfect zero-padding.** One code path emitting `"9:30"` makes it
  sort after `"10:00"`, silently reordering a day column.
- **Past midnight breaks.** Sleep at 00:30 as `"00:30"` sorts *before* `"08:00"` and
  renders at the top of the grid. As `1470` it sorts correctly with no special case.
- **Collision runs per drag frame.** `aStart < bEnd && bStart < aEnd` is three integer
  comparisons; strings require four parses first, at 60fps, per block in the column.
- **The suggester needs arithmetic.** `median(startMin)` is meaningless on strings.
- **Strings invite `Date`.** A weekly template has no date and therefore no timezone.
  Introducing `Date` into grid math inherits DST: twice a year 02:30 either does not
  exist or exists twice.

### Why tombstones

`deletedAt` on all three entities. Without them, deleting a template on the laptop and
pulling on the phone resurrects it. Tombstones purge locally after 30 days.

### Why `timezone` lives on the routine

The `/now` endpoint runs on a UTC edge server and must answer "what weekday and minute
is it for this user." It uses `routine.timezone`, seeded once from
`Intl.DateTimeFormat().resolvedOptions().timeZone` at creation — not the requesting
device's timezone. The phone travels; the routine does not. Wake up is 08:30 Prague
even when you are in Lisbon.

## 5. Domain rules

### Time

```ts
type Min = number & { readonly __brand: 'Min' }
const SLOT = 30

parse(hhmm: string): Min
format(t: Min): string          // 1470 → "00:30"  (Math.floor(t / 60) % 24)
snap(t: number): Min            // Math.round(t / SLOT) * SLOT
add(t: Min, d: number): Min
```

The brand prevents a raw `number` being stored as a time — it catches the exact class
of bug where a pixel offset reaches `startMin`. Zero runtime cost.

`"HH:MM"` strings exist in exactly three places, all at system edges:
`<input type="time">`, grid gutter labels, and the `.ics` serializer.

### Day boundary

**An instance belongs to the weekday it starts on and may extend past 1440. It never
wraps into the next column.**

- `dayEnd` may exceed 1440, capped at 1740 (29:00).
- Invariant: `dayStart ≤ startMin` and `startMin + durationMin ≤ dayEnd`, using that
  weekday's override if present.
- Collision is therefore always within a single weekday. No cross-column logic exists
  anywhere in the codebase.
- A Monday 23:00 + 2h block renders in Monday's column, hanging below the 24:00 line,
  with the gutter reading `00:00`, `00:30`.

### Wake, sleep, and bounds

Grid bounds are **routine settings**, not derived from events. Deleting an event can
never reflow the grid.

"Wake up / walk" is an ordinary template with a 30-minute duration, placed like any
other. It is punctual *and* durational — a normal event with a start you rarely move.
Sleep is simply `dayEnd`; placing a visible "Sleep" template is optional.

### Pinned

`pinned` marks the fixed frame of the day — wake, cardio, breakfast, work blocks.

**Pinned means protected from accidental movement, and nothing more.** A pinned
instance cannot be dragged or moved until it is explicitly unpinned. It does not
reserve its ground: anything may be placed overlapping it.

The stricter reading — pinned instances rejecting drops — was tried and dropped.
It bought little (the frame is not actually threatened by a block landing on top
of it) and cost a lot: `setPinned` could then create a state that placement
validation treated as unreachable, and duration propagation had to clamp against
pins to avoid generating geometry that `canPlace` would reject.

### Overlap

Overlaps are **always allowed**, pinned or not. The column splits side-by-side and
the blocks get an amber left border. Rejecting mid-drag drops reads as broken; the
warning conveys the same information without blocking.

Placement is therefore rejected for exactly three reasons: outside the day's
bounds, not aligned to the 30-minute grid, or a duration below one slot.

## 6. Desktop UI

Palette left, grid right.

```
┌─────────────┬──────────────────────────────────────────┐
│ [Summer ▾]  │      Po    Út    St    Čt    Pá   So  Ne │
│             │ 08:00                                     │
│ 🏋 Hrazda   │ 08:30 ▓Wake ▓Wake ▓Wake  🔒               │
│    1h30     │ 09:00 ▓Kard ▓Kard ▓Kard  🔒               │
│ 🎹 Piano    │ 09:30 ▓Brek ▓Brek ▓Brek                   │
│    1h       │ 10:00                                     │
│ ⛸ Brusle    │  …                                        │
│    1h       │ 15:00              ┌──────┐               │
│ 🏖 Beach    │ 15:30              │Hrazda│               │
│    2h       │ 16:00              └──────┘               │
│ + New       │                                           │
└─────────────┴──────────────────────────────────────────┘
```

- Palette cards sorted by usage in the current routine, descending. Archived templates
  behind a toggle.
- **Drag palette card → grid.** Live ghost sized to template duration, snapping to
  30-minute cells. Drop commits.
- **Drag an existing block** to move it. **Bottom-edge handle** resizes in 30-minute
  steps.
- Pinned blocks show a lock and cannot be dragged until unpinned; drops onto them
  are accepted like any other overlap.
- Click a block → popover: duration, pin toggle, reset-to-template-duration, delete.
- Click a palette card → template editor. A `defaultDurationMin` change fires the
  three-way propagation prompt with the affected count shown.
- Columns with per-day bound overrides render the union range, greying cells outside
  that day's own bounds.

## 7. Phone UI

One day, full width. Swipe left/right between days; vertical scroll is time.

Header shows a "now" line plus a banner: **current event, minutes remaining, what's
next.**

**No dragging on phone in v1.** A 30-minute cell on a 390pt viewport is a ~24pt target
with a thumb covering it. Tap flows are strictly better. Long-press-drag may come
later.

### Suggester modes

A setting on the routine, defaulting to A.

- **A — tap-slot (default).** Tap an empty slot → bottom sheet with a search field and
  templates sorted by usage → tap a template → placed at that slot with the template's
  duration. From v3 onward the suggester's top 3 are pinned above the list; in v1 the
  sheet is the usage-sorted list alone.
- **B — pick-template.** Tap the ⊕ FAB → pick a template → every valid gap in the week
  highlights, shaded by suggester ranking → tap a gap → placed.

Long-press a block → sheet: move, duration, pin, delete.

## 8. Suggester

Weighted counts over the user's own placements. Not machine learning, and fully
inspectable — a suggester you cannot interrogate is one you cannot tune.

For template `T` in routine `R`, enumerate candidate `(weekday d, startMin s)` pairs
where `s % 30 === 0` and the placement fits within that day's bounds. Let `P` be the
existing instances of `T` in `R`.

```
score = 0.35 · dayAffinity        // share of P already on weekday d
      + 0.25 · timeAffinity       // exp(−|s − median(P.startMin)| / 120)
      + 0.20 · neighborAffinity   // how often T sits adjacent (gap ≤ 30) to whatever
                                  //   T would be touching at this slot
      + 0.10 · gapFit             // min(1, durationMin / lengthOfFreeGap)
      − 0.40 · overlapsAnything   // 1 if it lands on an existing instance
```

- **Median, not mean**, for `timeAffinity` — one outlying 22:00 Piano should not drag
  the centre.
- **`neighborAffinity`** captures the real structure of the week: cardio follows wake
  up, breakfast follows cardio. Adjacency counts are learned from the routine, never
  hardcoded.
- **`gapFit`** prefers tight fits, so a 1h event fills a 1h hole instead of cratering
  the only 3h block.
- Weights are named constants in a single file. Tuning means editing five numbers.
- **Cold start** (`P` empty): rank by `gapFit` and earliest-free, and label the results
  "no history yet" rather than implying knowledge.
- Suppress a day that already contains `T`, unless `T` historically appears twice in a
  day.

Returns the **top 3, each with a reason string**:
*"Út 10:00 — Piano is on Tuesdays 3×, usually right after Breakfast."*

## 9. Sync and widget endpoints

### Sync engine

Local-first: IndexedDB is the source of truth, the UI never awaits the network,
Supabase mirrors. Deliberately simple because there is exactly one writer.

1. Push every local row with `dirty: true` → Supabase upsert. The server stamps
   `server_updated_at`.
2. Pull rows where `server_updated_at > lastPulledWatermark`.
3. Conflict → higher client `updatedAt` wins. With one user this effectively never
   fires; it exists so a stale phone cannot clobber a fresh laptop.
4. Triggers: app focus, debounced 2s after any mutation, and a 5-minute timer. Offline
   writes stay dirty and drain on reconnect.

Auth is Supabase magic link, one screen. RLS on all three tables: `user_id = auth.uid()`.

### Endpoints

Supabase Edge Function, public, keyed by `publicToken`.

**`GET /ics/:token`** — one `VEVENT` per instance:

```
BEGIN:VEVENT
DTSTART;TZID=Europe/Prague:20260720T083000
DTEND;TZID=Europe/Prague:20260720T090000
RRULE:FREQ=WEEKLY
SUMMARY:🚶 Wake up / walk
END:VEVENT
```

**Never emit a UTC `DTSTART`.** A `Z`-suffixed anchor shifts the entire week by an hour
on the last Sunday of October, every year. A `TZID`-anchored `DTSTART` with
`FREQ=WEEKLY` recurs at that **wall-clock local time** indefinitely, with the client
re-resolving the offset per occurrence — which is exactly the intent, since the routine
is defined in wall-clock terms. A `VTIMEZONE` block ships alongside for strict
validators.

`DTSTART` anchors to the most recent Monday before the routine's creation, in
`routine.timezone`. Instances extending past 1440 produce a `DTEND` on the following
calendar day via a single isolated `addMinutesInZone(date, min, tz)` function.

Subscribing once in iOS Settings → Calendar → Add Subscribed Calendar yields Apple's
Calendar widget, lock screen entries, Siri, and alerts for near-zero effort.

**`GET /now/:token`** → `{ current, next, remainingMin }`. The server does the time
math so a Scriptable widget stays around 40 lines:

```ts
const { weekday, nowMin } = localNow(routine.timezone)

const isCurrent = (i: Instance) =>
  (i.weekday === weekday         && i.startMin <= nowMin        && nowMin        < i.startMin + i.durationMin) ||
  (i.weekday === (weekday + 6) % 7 && i.startMin <= nowMin + 1440 && nowMin + 1440 < i.startMin + i.durationMin)
```

The second clause is the payoff for blocks-never-wrap: at 00:30 Tuesday, a Monday 23:00
work block is still correctly reported as current, with no wrapping in the data model.

### Widget strategy

`.ics` and Scriptable are complementary, not alternatives, and share one backend.

- **`.ics`** gives Apple's Calendar widget — zero design control, near-zero effort,
  plus Siri and lock screen for free.
- **Scriptable** is the only no-native-code path to a widget you design yourself:
  `ListWidget`, stacks, SF Symbols, template colours, a progress bar for time
  remaining. Supports lock-screen accessory widgets (iOS 16+).

Scriptable's known limits, accepted: widget refresh timing is at iOS's discretion
(`refreshAfterDate` is a hint, degrading under Low Power Mode); the dev loop runs
through an iCloud Drive folder with no hot reload; no Live Activities. It is a
single-maintainer third-party app, which is why shipping `.ics` too is cheap insurance.

### Security

The `/ics` and `/now` URLs are **unauthenticated by necessity** — iOS Calendar
subscriptions cannot carry auth headers. `publicToken` is a random 32-character
identifier **separate from the routine's UUID**, so it can be rotated from settings
without rebuilding any data. Worst case on leak is disclosure of a gym schedule.
Rotation invalidates the old URL immediately.

## 10. Module layout

```
src/
  domain/          ← zero I/O, fully unit-tested
    time.ts        Min type, parse/format/snap/add
    collision.ts   overlap detection and reporting, bounds invariant
    propagation.ts template-duration-change rules
    suggest.ts     scoring and reason strings
    types.ts
  data/
    db.ts          Dexie schema
    repo.ts        the only module that touches storage
    sync/engine.ts push dirty → pull since watermark → LWW
    ics.ts         VEVENT / VTIMEZONE serialization
  ui/
    grid/          WeekGrid, DayColumn, InstanceBlock, TimeGutter
    palette/       TemplatePalette, TemplateCard, TemplateEditor
    suggester/     SlotSheet (A), GapHighlight (B), Suggestions
    routines/      RoutineSwitcher, RoutineSettings
  app/
```

Collision, propagation, and suggestion are where bugs will actually live. All three are
pure functions over plain data — no mocking, no DOM, fast tests. `repo.ts` is the
persistence port, which is what lets v1 ship local-only and v2 add a sync adapter
without touching the UI.

Data reaches components through Dexie `useLiveQuery`, so a write re-renders every
subscriber automatically — no cache invalidation, no stale palette after a rename.
Zustand holds only ephemeral UI state: drag state, modals, active routine. The line
between the two never blurs.

## 11. Stack

```
Vite + React 19 + TypeScript
├── vite-plugin-pwa (Workbox)  manifest, service worker, offline, apple-touch-icon
├── @dnd-kit/core              desktop drag-and-drop
├── Dexie + dexie-react-hooks  IndexedDB, live queries
├── Zustand                    UI state only
└── supabase-js                auth + sync
Supabase
├── Postgres, 3 tables, RLS user_id = auth.uid()
└── Edge Function: GET /ics/:token, GET /now/:token
```

Static hosting on Vercel or Netlify. HTTPS is required for PWA installation; both
provide it.

v1 pulls in neither `supabase-js` nor any Supabase project — it runs entirely on Dexie
behind the persistence port. The Supabase half of this stack arrives in v2.

## 12. Testing

- **`domain/`** — full unit coverage on collision, propagation, and suggestion.
- **Fixture from the original spreadsheet.** The real week — work blocks, the
  wake/cardio/breakfast stack, Hrazda twice, seasonal Beach — becomes the golden
  fixture for suggester output. Real data catches real regressions.
- **DST golden tests**, pinned to the dates that actually break things:
  - 2026-03-29, Prague spring-forward: 02:30 does not exist.
  - 2026-10-25, Prague fall-back: 02:30 occurs twice.
  - A `23:00 + 120min` instance produces the correct `DTEND` on the next calendar day.
  - `format(1470) === "00:30"`, and it sorts after `format(1380)`.
  - **An occurrence generated in July and one generated in December both land at 08:30
    local.** This single assertion is the entire DST guarantee.
- **`data/sync`** — tested against an in-memory fake. No network in tests.
- **Two Playwright specs** for drag-drop and resize, since dnd-kit is the one thing
  unit tests cannot reach.

## 13. Scope

| Milestone | Contents |
|---|---|
| **v1** | Templates and palette, week grid, desktop drag-and-drop, phone mode A, pinned instances, multiple routines, local-only Dexie persistence. Usable end to end on the laptop. |
| **v2** | Supabase auth and sync, `/ics`, `/now`, Scriptable widget script committed in-repo. |
| **v3** | Suggester mode B, suggester scoring, propagation prompt polish. |
| **Later** | Dated exceptions, phone drag, usage stats. |

v1 ships with the persistence port already abstracted, so v2 adds an adapter rather
than changing any UI.

## 14. Explicitly out of scope for v1

- **Dated exceptions** ("skip Piano on the 14th"). The model stays a pure weekly
  template. When wanted, this is an additive `Exception` table keyed by ISO date,
  requiring no migration of the entities in §4. Named here so it does not get
  half-designed into the schema.
- **Multi-user, sharing, collaboration.** The sync engine assumes exactly one writer.
- **Live Activities, Dynamic Island, native widgets.** See §2.
- **Phone drag-and-drop.** See §7.
