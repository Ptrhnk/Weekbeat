# Paste a Routine from Claude Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The user copies Claude's reply in the Claude app, pastes it into Weekbeat, and gets the whole week as a new routine, on phone or computer.

**Architecture:** A pure text parser turns readable lines (`Mon` / `07:00-08:00 Gym`) into the existing `RoutineFile`, which `repo.importRoutineFile` already knows how to turn into a routine. A matching formatter writes the active routine in the same lines, so a "Copy for Claude" button can hand Claude the format rules plus the current week. Two buttons in the routine overview header expose both.

**Tech Stack:** React 19, TypeScript, Dexie, Vitest + Testing Library (`fake-indexeddb`), pnpm.

**Spec:** `docs/superpowers/specs/2026-11-30-paste-from-claude-design.md`

## Global Constraints

- No Claude API calls, no new dependencies, no Supabase changes.
- The file **Import** button and `parseRoutineFile` stay unchanged.
- The pasted text always becomes a **new** routine via `repo.importRoutineFile`; nothing existing is edited.
- Day names: English short/full (`Mon`, `Monday`), Czech labels `Po Út St Čt Pá So Ne` and full Czech names (`pondělí`…`neděle`), case-insensitive, optional trailing `:`.
- Block line: `HH:MM-HH:MM <activity name>`; end ≤ start runs past midnight; end `24:00` is allowed and means midnight.
- Day start/end fit the blocks, rounded out to whole hours; `dayEnd` capped at `MAX_DAY_END` (1740). No blocks → `540` / `1470`.
- New activities: icon `suggestIcon(name) ?? defaultIcon()`, colour cycled from `SWATCHES`, default duration = their most common block length (ties → the shorter).
- Fallback routine name when no `Routine:` line: `From Claude`.
- Overlaps are imported, never dropped; the dialog only warns.
- Don't stage `package.json` or `pnpm-lock.yaml`. They carry an unrelated pnpm bump.

## Review Focus

- **Markdown-dressed lines.** Claude often writes `## Monday`, `**Mon**`, `- 07:00–08:00 Gym` (en dash) or `**Routine:** Winter`. All of these must parse (Task 1 test `reads markdown-dressed lines`).
- **Prose that starts with a digit.** A line like `3 workouts a week keeps you fresh` is chatter, not a dropped block. Only lines that start with something time-like (`\d{1,2}[:.]\d{2}` or `\d{1,2}\s*(am|pm)`) count as dropped (Task 1 test `does not report prose as dropped`).
- **Names differing only in case/spaces** (`gym ` vs library `Gym`) must reuse the library activity, matching `importRoutineFile`'s `trim().toLowerCase()` rule (Task 1 test `reuses library activities by case-insensitive name`).
- **A paste with no blocks** (user copied the wrong message) must not create an empty routine (Task 3 test `keeps Create disabled until a block parses`).
- **Clipboard refused** (iOS Safari without user gesture, permissions) must show a toast, not throw (Task 2 test `survives a clipboard the browser refuses`).

---

### Task 1: Parse and format routine text

**Files:**
- Create: `src/data/routineText.ts`
- Test: `src/data/routineText.test.ts`

**Interfaces:**
- Consumes: `RoutineFile`, `ROUTINE_FILE_FORMAT`, `ROUTINE_FILE_VERSION` from `src/data/routineFile.ts`; `format`, `MAX_DAY_END` from `src/domain/time.ts`; `WEEKDAYS`, `WEEKDAY_LABELS` from `src/domain/types.ts`.
- Produces:
  ```ts
  export type TextImportStyle = { iconFor: (name: string) => string; colors: readonly string[] }
  export type RoutineTextResult = {
    file: RoutineFile
    /** Names of activities the library does not have yet, in first-seen order. */
    newActivities: string[]
    /** Original lines that looked like a block but could not be used. */
    dropped: string[]
    /** Pairs of blocks on the same weekday whose spans intersect. */
    overlaps: number
  }
  export function parseRoutineText(text: string, library: Template[], style: TextImportStyle): RoutineTextResult
  export function formatRoutineText(routine: Routine, templates: Template[], instances: Instance[]): string
  ```
  `library` is live templates only (caller filters `deletedAt === null`).

- [ ] **Step 0: Branch and commit the spec**

```bash
git checkout -b feat/paste-from-claude
git add docs/superpowers/specs/2026-11-30-paste-from-claude-design.md docs/superpowers/plans/2026-11-30-paste-from-claude.md
git commit -m "docs: spec pasting a routine from Claude"
```

- [ ] **Step 1: Write the failing tests** in `src/data/routineText.test.ts`. Use a `style` of `{ iconFor: () => 'circle', colors: ['#111111', '#222222'] }` and a small hand-built `library` (`Gym`, default 60, icon `dumbbell`, colour `#F43F5E`). Tests:
  - `reads name, days and blocks`: `Routine: Winter focus\nMon\n07:00-08:00 Gym\nTue\n09:00-09:30 Reading` gives name `Winter focus`, placements `{weekday:0,startMin:420,durationMin:60}` and `{weekday:1,startMin:540,durationMin:30}`.
  - `accepts English and Czech day names`: `Monday:`, `wed`, `Čt`, `neděle` map to 0, 2, 3, 6.
  - `runs past midnight when end is not after start`: `23:00-00:30 Reading` gives `startMin 1380, durationMin 90`. `22:00-24:00 X` gives duration 120.
  - `reads markdown-dressed lines`: `**Routine:** Winter`, `## Monday`, `**Tue**`, `- 07:00–08:00 Gym`, `* 08:00 - 09:00 Gym`, and lines of ```` ``` ```` all parse; name is `Winter`.
  - `ignores chatter and reports broken blocks`: `Here is your week!`, a blank line and `Let me know` are ignored. `7am Gym`, `07:00 Gym` and a valid block before any day line all land in `dropped`, verbatim.
  - `does not report prose as dropped`: `3 workouts a week keeps you fresh` is neither a placement nor in `dropped`.
  - `reuses library activities by case-insensitive name`: ` gym ` yields one activity named `Gym` with icon `dumbbell` and colour `#F43F5E`, and `newActivities` is `[]`. A 90-minute Gym block has `customDuration: true`, a 60-minute one `false`.
  - `styles new activities`: two new names get colours `#111111`, `#222222` in first-seen order. Default duration is the most common length (`30,30,60` → 30; tie `30,60` → 30).
  - `fits the day to the blocks`: blocks `07:15-08:00` and `22:00-23:30` → `dayStart 420`, `dayEnd 1440`. `23:00-06:00` → `dayEnd 1740`. No blocks → `540`/`1470`.
  - `falls back to a name`: no `Routine:` line → `From Claude`.
  - `counts overlaps`: `Mon 07:00-08:00 Gym` + `Mon 07:30-08:30 Run` → `overlaps: 1`; the same times on different days → 0.
  - `round-trips the seed routine`: `seedIfEmpty()`, then `formatRoutineText` on the active routine, then `parseRoutineText` against the live library. The result has the same `(weekday,startMin,durationMin,activity name)` multiset as the live instances, and `newActivities` is `[]`.
  - `formats days in order and skips empty ones`: output starts `Routine: <name>\nMon\n`. It has no day header for a day with no blocks. Blocks are sorted by start, and a block running past midnight prints e.g. `23:00-00:30`.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm vitest run src/data/routineText.test.ts`
Expected: FAIL, `Cannot find module './routineText'`.

- [ ] **Step 3: Implement `src/data/routineText.ts`.** Clean each line by stripping `*`, `_`, `#` and backticks, trimming, then a leading bullet `^[-•]\s*`. Day lines: a lookup map from lowercased names to `Weekday` (`WEEKDAY_LABELS` plus English and full Czech), after removing a trailing `:`. Block regex: `^(\d{1,2}):(\d{2})\s*[-–—]\s*(\d{1,2}):(\d{2})\s+(.+)$`; reject hours > 24, minutes > 59, or start `24:xx`. `formatRoutineText` writes `HH:MM-HH:MM` with `format()` on start and `start+duration`. Days and blocks come from live instances (`deletedAt === null`) of that routine.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm vitest run src/data/routineText.test.ts && pnpm typecheck`
Expected: all PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/data/routineText.ts src/data/routineText.test.ts
git commit -m "feat: read and write a routine as plain lines"
```

---

### Task 2: "Copy for Claude"

**Files:**
- Create: `src/data/claudeInstructions.ts`
- Modify: `src/ui/routines/RoutineOverview.tsx` (header, next to Import)
- Test: `src/data/claudeInstructions.test.ts`, `src/ui/routines/RoutineOverview.test.tsx`

**Interfaces:**
- Consumes: `formatRoutineText` (Task 1); `useInstancesByRoutine` (already in the overview); `useUi().showToast`.
- Produces: `export function buildClaudeInstructions(input: { activities: string[]; current: string }): string`

- [ ] **Step 1: Write the failing tests.**
  - `claudeInstructions.test.ts › includes the format, the activities and the current week`: the output contains `Routine:`, an example block line matching `/^\d{2}:\d{2}-\d{2}:\d{2} /m`, every passed activity name, and the `current` string verbatim.
  - `RoutineOverview.test.tsx › copies instructions for Claude`: mock `navigator.clipboard.writeText` (pattern from `SharingRow.test.tsx:25`) and click the button named `Copy for Claude`. `writeText` gets a string containing `Routine: ${active.name}` and the name of a live template. The toast message matches `/copied/i`.
  - `RoutineOverview.test.tsx › survives a clipboard the browser refuses`: `writeText` rejects. A toast matching `/couldn.t copy/i` shows, and nothing throws.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm vitest run src/data/claudeInstructions.test.ts src/ui/routines/RoutineOverview.test.tsx`
Expected: FAIL (missing module, missing button).

- [ ] **Step 3: Implement.** `buildClaudeInstructions` returns plain-English instructions addressed to Claude. Discuss freely, and only when the user asks to apply the plan, answer with the routine in this exact format. Write every day out (no `Mon–Fri` ranges). Use 24-hour `HH:MM`. Put a block that starts after midnight under the next day. Reuse these activity names exactly where they fit. After the rules come a worked example, the activity list, then `Current routine:` followed by `current`. Exact wording is the builder's. In the overview, add a `Copy for Claude` button. Activities are the live, unarchived `templates` names. `current` is `formatRoutineText(activeRoutine, templates, instancesByRoutine.get(activeId) ?? [])`. Toasts: `Copied — paste it into Claude` on success, `Couldn't copy to the clipboard` on rejection.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm vitest run src/data/claudeInstructions.test.ts src/ui/routines/RoutineOverview.test.tsx && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/data/claudeInstructions.ts src/data/claudeInstructions.test.ts src/ui/routines/RoutineOverview.tsx src/ui/routines/RoutineOverview.test.tsx
git commit -m "feat: copy the routine and its format for a Claude chat"
```

---

### Task 3: "Paste from Claude" dialog

**Files:**
- Create: `src/ui/routines/PasteRoutineDialog.tsx`
- Modify: `src/ui/routines/RoutineOverview.tsx` (button + local `pasting` state), `src/ui/routines/routines.css` (only if the existing `modal-overlay` / `popover--modal` / `editor__field` classes don't cover it)
- Test: `src/ui/routines/PasteRoutineDialog.test.tsx`, `src/ui/routines/RoutineOverview.test.tsx`

**Interfaces:**
- Consumes: `parseRoutineText`, `TextImportStyle` (Task 1); `repo.importRoutineFile(file): Promise<RoutineImport>`; `suggestIcon`, `defaultIcon` from `@/ui/icons/icons`; `SWATCHES` from `@/ui/palette/TemplateEditor`.
- Produces:
  ```ts
  export type PasteRoutineDialogProps = {
    templates: Template[]
    onClose: () => void
    /** Runs after the routine exists. */
    onCreated: (result: RoutineImport) => void
  }
  export function PasteRoutineDialog(props: PasteRoutineDialogProps): JSX.Element
  ```

- [ ] **Step 1: Write the failing tests** in `PasteRoutineDialog.test.tsx` (seeded db, like `RoutineOverview.test.tsx`). Put text in with `user.click(textarea)` then `user.paste(text)`:
  - `keeps Create disabled until a block parses`: the `Create routine` button is disabled when the box is empty and after pasting `Sounds good!`.
  - `summarises what will be created`: paste `Routine: Test week\nMon\n07:00-08:00 Workout\n07:30-08:00 Sauna\nTue\n7am Run`. The `role="status"` region contains `Test week`, `2 blocks`, `1 new activity`, an overlap warning, and the dropped line `7am Run`.
  - `creates the routine and reports it`: paste a valid two-block text and click `Create routine`. A routine named `Test week` exists in `db.routines` with `isActive: true` and 2 live instances. `onCreated` is called once.
  - `RoutineOverview.test.tsx › opens the paste dialog`: clicking `Paste from Claude` shows a dialog named `Paste from Claude`. After a successful create, the overview's `onClose` is called.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm vitest run src/ui/routines/PasteRoutineDialog.test.tsx src/ui/routines/RoutineOverview.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement.** Follow `NewRoutineDialog`'s modal markup (`modal-overlay`, `popover popover--modal`, `role="dialog"`, `aria-label="Paste from Claude"`). The textarea has `aria-label="Claude's reply"` and `autoFocus`. Re-parse on every change with `useMemo`. Library = `templates.filter(t => t.deletedAt === null)`. Style = `{ iconFor: n => suggestIcon(n) ?? defaultIcon(), colors: SWATCHES }`. The summary under the box shows name · days with blocks · `N blocks` · `N new activities` (singular/plural). It adds `N overlapping blocks` when `overlaps > 0` and a `Skipped:` list of `dropped` lines. Create: `await repo.importRoutineFile(result.file)`, then toast `Created ${routine.name} — ${placements} blocks`, then `onCreated(result)`. In the overview, a `Paste from Claude` button sets `pasting`. The dialog renders inside the panel, so the panel's `stopPropagation` keeps the overview open. `onCreated` closes the overview.

- [ ] **Step 4: Run the full suite and typecheck**

Run: `pnpm test && pnpm typecheck`
Expected: all PASS.

- [ ] **Step 5: Check it on a phone-width screen.** Run `pnpm dev:seed` and open the overview at 390px wide. The header buttons fit without overflowing, and the dialog's textarea and Create button are reachable with the keyboard open. Paste a real Claude reply and confirm the new routine appears.

- [ ] **Step 6: Commit**

```bash
git add src/ui/routines/PasteRoutineDialog.tsx src/ui/routines/PasteRoutineDialog.test.tsx src/ui/routines/RoutineOverview.tsx src/ui/routines/RoutineOverview.test.tsx src/ui/routines/routines.css
git commit -m "feat: paste Claude's plan in as a new routine"
```
