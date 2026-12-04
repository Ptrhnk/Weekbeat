# Block Notes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a placed block carry a free-text note (ideas, links) that comes in through Paste from Claude, shows and edits in the app, and goes back out through Copy for Claude.

**Architecture:** `Instance` gains an optional `note` string. Sync needs no change: Supabase stores every row as a jsonb blob (`supabase/migrations/0001_init.sql`), and Dexie does not index the field, so no DB version bump. The text format gains `Note:` lines under a block; the routine file carries `note` per placement. One shared `NoteField` component renders the note (URLs clickable) and edits it in the desktop popover and the phone sheet; `InstanceBlock` shows a small icon when a note exists.

**Tech Stack:** React, TypeScript, Dexie, Vitest + Testing Library, lucide icons via `@/ui/icons/icons`.

**Spec:** `docs/superpowers/specs/2026-12-04-block-notes-design.md`

## Global Constraints

- Note marker is `Note:` (also accept `Notes:`), case-insensitive, one note line per text line, attached to the nearest block above it in the same day.
- Plain text only. URLs (`http://`, `https://`) render as links with `target="_blank" rel="noreferrer"`. No markdown rendering.
- Empty or whitespace-only note means no note: the `note` key is absent from the row.
- No Supabase migration, no Dexie version bump.
- Copying, repeating, duplicating a block or routine carries the note. These already spread the source instance (`repo.ts` `copyInstances`, `repeatDaily`, `duplicateRoutine`); do not strip it.
- Code comments explain why, never chat formatting.

## Review Focus

1. A URL containing `__` or backticks (`https://ex.com/a__b`) must survive the paste unchanged. The existing `clean()` strips `__` and backticks anywhere, so note text must not go through it. Test in Task 2.
2. A `Note:` line before any block of the current day (right after `Mon`, or under the `Routine:` line) must be skipped, not attached to the previous day's last block. Test in Task 2.
3. A note line that contains a time range (`Note: 10:00-10:15 warm-up`) must become note text, not a dropped block or a new block. Test in Task 2.
4. Closing the popover or sheet while the note textarea still has focus (click outside, ×) must not lose the typed text. Test in Task 3.
5. Pressing Enter inside the note textarea must add a newline, not close the popover. `enterConfirms` already ignores TEXTAREA; Test in Task 3.

---

### Task 1: Note on the instance, in repo and routine file

**Files:**
- Modify: `src/domain/types.ts` (Instance)
- Modify: `src/data/repo.ts` (new `setInstanceNote`, `importRoutineFile` instance mapping ~line 653)
- Modify: `src/data/routineFile.ts` (type, `serializeRoutineFile`, `parseRoutineFile`)
- Test: `src/data/repo.test.ts`, `src/data/routineFile.test.ts`

**Interfaces:**
- Produces: `Instance.note?: string` with doc comment "Free text from the user or Claude. Absent when empty."
- Produces: `setInstanceNote(id: string, note: string): Promise<void>` in `repo.ts`. Trims; empty after trim removes the key (Dexie `update` with `note: undefined`); same value as stored is a no-op (row stays clean, `updatedAt` unchanged); otherwise `touched({ note })`. Throws like the other instance writers when the id is unknown (`requireInstance`).
- Produces: `RoutineFile['placements'][number].note?: string`.

- [ ] **Step 1: Write the failing tests**

In `repo.test.ts`, a `describe('setInstanceNote')` with:
- `stores a trimmed note and marks the row dirty`: `setInstanceNote(id, '  scales in G \n')` then row `note === 'scales in G'`, `dirty === true`.
- `removes the note when cleared`: set `'x'`, then `'   '`; `'note' in row === false`.
- `leaves the row untouched when the note is unchanged`: set `'x'`, record `updatedAt`, set `'x'` again; `updatedAt` equal.
- `copies carry the note`: set note on an instance, `copyInstances([id], 1, 0)`; the copy's `note` equals the source's.

In `routineFile.test.ts`:
- `round-trips a placement note`: set a note on one seeded instance, `serializeRoutineFile` → `JSON.stringify` → `parseRoutineFile`; that placement's `note` equals it, and placements without notes have no `note` key.
- `ignores a non-string note`: a placement with `note: 42` parses with no `note` key.
- `importRoutineFile keeps notes` (in `repo.test.ts` next to the existing import tests): import a file whose first placement has `note: 'https://ex.com'`; the created instance has that note.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/data/repo.test.ts src/data/routineFile.test.ts`
Expected: FAIL (`setInstanceNote` is not a function, `note` undefined).

- [ ] **Step 3: Implement**

Add the type field, `setInstanceNote`, and carry `note` through serialize (only when present), parse (`typeof p.note === 'string' && p.note.trim() !== ''` → `note: p.note.trim()`), and `importRoutineFile`'s instance mapping (spread `...(p.note ? { note: p.note } : {})`). `ROUTINE_FILE_VERSION` stays 1: the field is optional, and older readers ignore it.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/data && pnpm typecheck`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/domain/types.ts src/data/repo.ts src/data/routineFile.ts src/data/repo.test.ts src/data/routineFile.test.ts
git commit -m "feat: blocks can carry a note"
```

### Task 2: `Note:` lines in the Claude text format

**Files:**
- Modify: `src/data/routineText.ts` (`parseRoutineText`, `formatRoutineText`)
- Modify: `src/data/claudeInstructions.ts`
- Test: `src/data/routineText.test.ts`, `src/data/claudeInstructions.test.ts`

**Interfaces:**
- Consumes: `Instance.note`, `RoutineFile` placement `note` (Task 1).
- Produces: `parseRoutineText` placements carry `note` when the text has `Note:` lines under the block. `formatRoutineText` writes `Note: <line>` for each line of a block's note, right after the block line.

- [ ] **Step 1: Write the failing tests**

In `routineText.test.ts`, a helper `notes(text)` returning `file.placements.map((p) => p.note)`, then:
- `attaches Note lines to the block above`: `'Mon\n07:00-08:00 Gym\nNote: scales in G\nNote: https://ex.com/a\n08:30-09:00 Reading'` → `['scales in G\nhttps://ex.com/a', undefined]`.
- `reads markdown-dressed note lines`: `'Mon\n07:00-08:00 Gym\n- **Note:** legs\n> notes: core'` → `['legs\ncore']`.
- `keeps URLs intact`: `'Mon\n07:00-08:00 Gym\nNote: https://ex.com/a__b_c'` → `['https://ex.com/a__b_c']`.
- `skips a note with no block above it in the day`: `'Mon\n07:00-08:00 Gym\nTue\nNote: orphan\n09:00-10:00 Gym'` → `[undefined, undefined]`, and `dropped` is empty.
- `reads a time inside a note as text`: `'Mon\n07:00-08:00 Gym\nNote: 07:00-07:10 warm-up'` → `['07:00-07:10 warm-up']`, one placement, `dropped` empty.
- `formatRoutineText writes notes back`: a routine whose Mon 07:00 Gym instance has `note: 'a\nb'` formats to contain `'07:00-08:00 Gym\nNote: a\nNote: b'`; parsing that output returns the same note.

In `claudeInstructions.test.ts`: `explains the Note format`: text contains `'Note:'` and no longer contains `'No notes inside the block lines'`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/data/routineText.test.ts src/data/claudeInstructions.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

In the parse loop, test each raw line against a note pattern **before** `clean()`, so note text keeps `__`, backticks and `*`:

```ts
/** "Note: …" under a block, optionally list-, quote- or bold-dressed. The text
 *  after the marker is kept raw: cleaning would strip "__" out of URLs. */
const NOTE_RE = /^(?:[-•+*>]\s+|\d+[.)]\s+)?(?:\*\*|__)?notes?\s*:\s*(?:\*\*|__)?\s*(.*)$/i
```

Keep a `lastBlock: Block | null` that is set on each pushed block and reset to `null` on every day line. A note line appends to `lastBlock.note` (joined with `\n`) or is skipped when `lastBlock` is null. Add `note?: string` to the local `Block` type, trim at the end, and pass it to placements when non-empty. The after-midnight shift mutates the same `Block` objects, so notes follow.

In `formatRoutineText`, append one `Note: <line>` per line of `i.note` after the block line (skip blank lines). Keep the sort by start: carry the note lines with their block.

In `buildClaudeInstructions`, add a `Note:` line under `07:00-08:00 Gym` in the example (`Note: start with 10 minutes of mobility`), and replace the rule `No notes inside the block lines.` with:

```
- To add ideas or a link to a block, put lines starting with "Note:" right under it. Only where it helps; most blocks need none.
```

Keep "Leave out days or times with nothing planned." as its own rule.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/data && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/data/routineText.ts src/data/routineText.test.ts src/data/claudeInstructions.ts src/data/claudeInstructions.test.ts
git commit -m "feat: paste and copy block notes as Note: lines"
```

### Task 3: Show and edit notes in the app

**Files:**
- Create: `src/ui/instance/NoteField.tsx` (exports `NoteText` and `NoteField`)
- Create: `src/ui/instance/NoteField.test.tsx`
- Modify: `src/ui/instance/InstancePopover.tsx`, `src/ui/phone/PhoneInstanceSheet.tsx`, `src/ui/grid/InstanceBlock.tsx`
- Modify: `src/ui/instance/instance.css`, `src/ui/grid/grid.css`
- Modify: `README.md` (one line in "Plan your week with Claude": Claude can add `Note:` lines with ideas or links under a block)
- Test: `src/ui/instance/InstancePopover.test.tsx`, `src/ui/grid/InstanceBlock.test.tsx`

**Interfaces:**
- Consumes: `repo.setInstanceNote(id, note)`, `Instance.note` (Task 1).
- Produces: `NoteText({ text }: { text: string })`: renders text with `white-space: pre-wrap`; each `https?://` URL becomes `<a href target="_blank" rel="noreferrer">`, with trailing `.,;:!?)` left outside the link.
- Produces: `NoteField({ instance }: { instance: Instance })`: with a note, shows `NoteText` plus an "Edit note" button; without, an "Add note" button. Editing shows a `<textarea aria-label="Note">` prefilled with the note and focused. Saves via `setInstanceNote` on blur, and on unmount when the draft differs from what was last saved (ref + effect cleanup), then returns to view mode.

- [ ] **Step 1: Write the failing tests**

`NoteField.test.tsx` (seeded DB, like `InstancePopover.test.tsx`):
- `NoteText links URLs`: `render(<NoteText text={'see https://ex.com/x.'} />)`; link `https://ex.com/x` has `href` `https://ex.com/x` and `target` `_blank`; the `.` is outside the link.
- `adds a note`: click "Add note", type `scales`, blur (`userEvent.tab()`); DB row `note === 'scales'`.
- `saves when closed mid-typing`: click "Add note", type `legs`, `unmount()`; DB row `note === 'legs'`.
- `Enter adds a newline`: type `a{Enter}b`, blur; note is `'a\nb'`.
- `clearing removes the note`: instance with note `x`, "Edit note", clear, blur; `'note' in row === false`.

`InstancePopover.test.tsx`:
- `shows the note with a clickable link`: instance with `note: 'https://ex.com'`; a link named `https://ex.com` is in the popover.
- `Enter in the note does not close the popover`: render with an `onClose` spy, "Add note", type `a{Enter}`; spy not called.

`InstanceBlock.test.tsx`:
- `marks a block that has a note`: a block whose instance has a note shows an element labelled `has note`; without a note, none.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/ui/instance src/ui/grid/InstanceBlock.test.tsx`
Expected: FAIL (module `./NoteField` not found).

- [ ] **Step 3: Implement**

Build `NoteField.tsx`. Place `<NoteField instance={instance} />` between the meta line and the actions in both `InstancePopover` and `PhoneInstanceSheet`. In `InstanceBlock`'s title, after the name: `{instance.note && <span className="instance-block__note" aria-label="has note"><Icon name="notebook-pen" size={12} /></span>}`. `PhoneWeek` renders `InstanceBlock`, so phone gets the icon too. Style the note area to fit the existing popover/sheet look; cap the view at a max height with scroll so a long Claude paste does not push the actions off screen.

- [ ] **Step 4: Run all tests and typecheck**

Run: `pnpm test && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: See it work**

Run the app (`pnpm dev:seed`). Copy this, open Routines → Paste from Claude, create the routine:

```
Routine: Notes check
Mon
07:00-08:00 Gym
Note: **legs** day
Note: https://example.com/a__b
```

Expected: Gym block shows the note icon; clicking it shows both lines with the URL clickable and unchanged; editing and clicking outside keeps the edit. Check the phone layout (narrow window) the same way.

- [ ] **Step 6: Commit**

```bash
git add src/ui README.md
git commit -m "feat: show and edit block notes"
```
