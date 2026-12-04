# Practice Log Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each activity keeps a practice log of dated entries (notes, audio recordings, or both), shown in the block panel, with recordings backed up to Supabase Storage.

**Architecture:** Entries are a new synced Dexie table (`logEntries`), mirrored to a new jsonb table `log_entries` exactly like the existing three. Audio blobs live in a separate local-only Dexie table (`audio`) and are uploaded to a private Storage bucket by a small queue that runs after each row sync. The UI is one new `PracticeLog` component placed under the playbook in the desktop panel, read-only on the phone sheet.

**Tech Stack:** React 18, TypeScript, Dexie (fake-indexeddb in tests), Vitest + Testing Library, Supabase JS (Postgres + Storage), Playwright for a temporary e2e check.

**Spec:** `docs/superpowers/specs/2026-12-04-practice-log-design.md`

## Global Constraints

- Audio is stored exactly as it came in; no conversion.
- Max file size per recording: 50 MB (`50 * 1024 * 1024` bytes). Refusal message: `That recording is over 50 MB, the most one file can be.`
- A dropped file's entry date is the file's `lastModified`, as a local `YYYY-MM-DD`.
- Copy for Claude on the log: newest 30 entries at most.
- Storage path: `<userId>/<recordingId>`, bucket `recordings`, private.
- Removing an entry or a recording asks inline first (no `window.confirm`). Cannot be undone.
- A failed upload never drops the local blob.
- Phone: log is read-only (dates, notes, players).
- Every user-facing string is sentence case, plain words; tooltips use `data-tip`, not `title`.
- Commits carry no Claude trailer.

## Review Focus

1. **Signing out with recordings not yet uploaded** must not lose them: sign-out drains the upload queue first and refuses, like unsaved rows, if that fails. (Task 4)
2. **Activities that change id** (deleted then undone, merged as duplicates, claimed on first sign-in) must keep their log: entries follow the activity. (Task 2)
3. **A recording whose audio isn't on this computer** (other computer, wiped browser) while offline or signed out shows a plain message in place of the player, never a crash. (Task 7)
4. **A Voice Memos file with an empty MIME type** is still accepted by its extension (`.m4a`) and stored as `audio/mp4`. (Task 5)
5. **Closing the panel mid-recording** keeps what was recorded: the recorder stops and saves on unmount. (Task 8)

---

### Task 1: Types and local tables

**Files:**
- Modify: `src/domain/types.ts` (after `Instance`)
- Modify: `src/data/db.ts` (new `version(8)`, two new table fields)
- Test: `src/data/db.test.ts`

**Interfaces:**
- Produces:
  - `type Recording = { id: string; name: string; mime: string; durationSec: number; sizeBytes: number }`
  - `type LogEntry = Synced & { id: string; templateId: string; date: string /* YYYY-MM-DD */; text?: string; recordings: Recording[] }`
  - `type AudioRow = { id: string /* = recording id */; blob: Blob | null; uploaded: boolean; removed: boolean }`
  - `db.logEntries: Table<LogEntry, string>` indexed `'id, templateId, updatedAt'`
  - `db.audio: Table<AudioRow, string>` indexed `'id'`

- [ ] **Step 1: Write the failing test** `it('stores log entries and audio rows')`: put a `LogEntry` and an `AudioRow`, read them back by id, and `db.logEntries.where('templateId').equals(t).count()` is 1.
- [ ] **Step 2: Run** `pnpm exec vitest run src/data/db.test.ts` and expect FAIL (`logEntries` undefined).
- [ ] **Step 3: Add the types, and `this.version(8).stores({...existing three, logEntries: 'id, templateId, updatedAt', audio: 'id'})`** with no upgrade function. Comment: audio rows are local-only and never synced as rows.
- [ ] **Step 4: Run** the same command and expect PASS. Then run `pnpm typecheck` and expect 0 errors.
- [ ] **Step 5: Commit** `feat: log entry and audio tables`

### Task 2: Practice log data functions and cascades

**Files:**
- Create: `src/data/practiceLog.ts`
- Modify: `src/data/repo.ts`: export `touched` and `now`; extend `deleteTemplate`, `restoreTemplate`, `mergeDuplicateActivities`, `snapshotLocalIds`, `claimLocalData` and `clearLocalData` (add `db.logEntries` and `db.audio` to their transactions)
- Test: `src/data/practiceLog.test.ts`, `src/data/repo.test.ts`

**Interfaces:**
- Consumes: Task 1 types and tables.
- Produces (all in `practiceLog.ts`):
  - `MAX_RECORDING_BYTES = 50 * 1024 * 1024`
  - `class RecordingTooLarge extends Error` (message exactly as in Global Constraints)
  - `addLogEntry(templateId: string, date: string, text: string): Promise<LogEntry>`: text trimmed, must be non-empty (throws otherwise)
  - `updateLogEntry(id: string, patch: { date?: string; text?: string }): Promise<void>`: empty text removes the key; if that leaves neither text nor recordings, the entry is soft-deleted
  - `addRecording(entryId: string, blob: Blob, meta: { name: string; mime: string; durationSec: number }): Promise<Recording>`
  - `addRecordingAsEntry(templateId: string, date: string, blob: Blob, meta: same): Promise<LogEntry>`: one transaction
  - `removeRecording(entryId: string, recordingId: string): Promise<void>`: drops it from the row; the audio row becomes `{ blob: null, removed: true }`; same empty-entry rule as `updateLogEntry`
  - `deleteLogEntry(id: string): Promise<void>`: soft delete and mark all its recordings removed
  - `liveEntries(templateId: string): Promise<LogEntry[]>`: not deleted, sorted `date` desc then `updatedAt` desc
  - `repo.TemplateDeletion` gains `logEntryIds: string[]`; `LocalSnapshot` gains `logEntries: string[]`

- [ ] **Step 1: Write failing tests in `practiceLog.test.ts`:**
  - `adds a text entry and lists newest date first`: entries dated `2026-12-01` and `2026-12-04` come back `['2026-12-04', '2026-12-01']`.
  - `refuses a recording over 50 MB`: a `new Blob([new Uint8Array(MAX_RECORDING_BYTES + 1)])` rejects with `RecordingTooLarge`, and no audio row is written.
  - `adding a recording stores the blob locally, not uploaded`: `db.audio.get(rec.id)` gives `{ uploaded: false, removed: false }` with a blob.
  - `removing the last recording of a text-less entry deletes the entry`: `liveEntries` is empty and the audio row is `{ blob: null, removed: true }`.
  - `deleting an entry marks its recordings removed`.
- [ ] **Step 2: Write failing tests in `repo.test.ts`:**
  - `deleting an activity buries its log and undo restores it`: `deleteTemplate`, then `liveEntries` is empty; `restoreTemplate`, then it is back.
  - `merging duplicate activities moves the log to the keeper`.
  - `claiming local data re-keys log entries onto the claimed activity`: an anonymous entry ends up with a new id and the new (or merged) `templateId`; its recordings and audio rows are unchanged.
  - `clearing local data empties log entries and audio`.
- [ ] **Step 3: Run** `pnpm exec vitest run src/data/practiceLog.test.ts src/data/repo.test.ts` and expect the new tests to FAIL.
- [ ] **Step 4: Implement `practiceLog.ts` and the repo changes.** Every row write goes through `touched`. `deleteTemplate` never restamps an existing tombstone (same rule as instances). In `claimLocalData`, an entry whose activity didn't survive is dropped, like instances are.
- [ ] **Step 5: Run** the same command and expect PASS. Run `pnpm test` and expect no `Errors` line.
- [ ] **Step 6: Commit** `feat: practice log data, kept with its activity through delete, merge and claim`

### Task 3: Sync log entries

**Files:**
- Create: `supabase/migrations/0002_practice_log.sql`
- Modify: `src/data/sync/engine.ts` (`Snapshot`, `dirtyRows`, `isEmpty`, `clearDirty`, `applyPulled`), `src/data/sync/supabase-backend.ts`, `src/app/App.tsx:283` (change signal), `supabase/README.md` (new step after step 1)
- Test: `src/data/sync/engine.test.ts`, `src/data/sync/supabase-backend.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces: `Snapshot = { templates; routines; instances; logEntries: LogEntry[] }`; backend pushes and pulls table `'log_entries'`.

- [ ] **Step 1: Write failing tests:** engine: `pushes a dirty log entry and pulls a newer one` (fake backend, same pattern as the existing instance test). Backend: `upserts log entries into log_entries`.
- [ ] **Step 2: Run** `pnpm exec vitest run src/data/sync` and expect FAIL.
- [ ] **Step 3: Implement.** In `App.tsx`, add a `useLiveQuery(() => db.logEntries.toArray(), [], [])` and pass it in the `useSync` change signal, so an edit syncs about 2 s later.
- [ ] **Step 4: Write the migration.** It has two parts:
  - **Table:** `log_entries`, with the same columns, RLS policy `own_rows`, trigger and index as `0001_init.sql` (loop over `array['log_entries']`).
  - **Storage:** `insert into storage.buckets (id, name, public) values ('recordings', 'recordings', false) on conflict do nothing;` plus policies on `storage.objects` for select, insert, update and delete, each `bucket_id = 'recordings' and (storage.foldername(name))[1] = auth.uid()::text`.

  The script must be safe to run twice. Add README step "1b. Practice log": run `migrations/0002_practice_log.sql` in the SQL editor.
- [ ] **Step 5: Run** `pnpm exec vitest run src/data/sync` and expect PASS. Then `pnpm typecheck`.
- [ ] **Step 6: Commit** `feat: sync practice log entries; migration adds the table and a private recordings bucket`

### Task 4: Audio backup queue

**Files:**
- Create: `src/data/sync/audioBackup.ts`
- Modify: `src/app/useSync.ts` (run after `sync`, drain before sign-out, register the remote)
- Test: `src/data/sync/audioBackup.test.ts`

**Interfaces:**
- Consumes: Task 1 `db.audio`, Task 2 recording metadata (`mime` is read from the entry's `Recording`).
- Produces:
  - `interface AudioStore { upload(path: string, blob: Blob, mime: string): Promise<void>; download(path: string): Promise<Blob>; remove(paths: string[]): Promise<void> }`
  - `supabaseAudioStore(client: SupabaseClient): AudioStore` (uses `client.storage.from('recordings')`, upload with `upsert: true`)
  - `syncAudio(store: AudioStore, userId: string): Promise<{ failed: number }>`: uploads rows with `uploaded: false` that have a blob, then marks them uploaded. Removes stored files for `removed: true` rows, then deletes those rows. Each row is tried on its own: one failure doesn't stop the rest.
  - `setAudioRemote(remote: { store: AudioStore; userId: string } | null): void`
  - `recordingBlob(id: string): Promise<Blob | null>`: the local blob, or, if a remote is set, downloads it, caches it as `uploaded: true` and returns it. Returns null when it's neither local nor reachable.

- [ ] **Step 1: Write failing tests** with an in-memory fake store:
  - `uploads pending audio and marks it uploaded`
  - `a failed upload keeps the blob and stays pending` (the fake throws once)
  - `removes stored files for removed recordings and forgets them`
  - `recordingBlob downloads and caches a missing blob`
  - `recordingBlob is null when not local and no remote is set`
- [ ] **Step 2: Run** `pnpm exec vitest run src/data/sync/audioBackup.test.ts` and expect FAIL.
- [ ] **Step 3: Implement**, then wire into `useSync`:
  - After each successful `sync(...)`, call `syncAudio`.
  - On session change, call `setAudioRemote({ store, userId })`, and `setAudioRemote(null)` when signed out.
  - In `signOut`, after the row sync succeeds, run `syncAudio`. If `failed > 0`, return `{ error: 'Some recordings are not backed up yet. Check your connection and try again.' }` without clearing.
- [ ] **Step 4: Run** the same command and expect PASS. Run `pnpm test` and expect no `Errors` line.
- [ ] **Step 5: Commit** `feat: back up recordings to Supabase Storage; sign-out waits for them`

### Task 5: Audio file helpers

**Files:**
- Create: `src/ui/practice/audioFiles.ts`
- Test: `src/ui/practice/audioFiles.test.ts`

**Interfaces:**
- Produces:
  - `isAudioFile(file: File): boolean`: `type` starts with `audio/`, or the name ends in `.m4a .mp3 .wav .aac .ogg .opus .webm .caf`
  - `audioMime(file: File): string`: `file.type`, or by extension (`.m4a` gives `audio/mp4`), falling back to `application/octet-stream`
  - `fileDate(file: File): string`: local `YYYY-MM-DD` of `lastModified`
  - `todayDate(): string`
  - `readDurationSec(blob: Blob): Promise<number>`: loads the metadata of an `<audio>` element from an object URL. It resolves 0 on error, or after 5 s, and always revokes the URL.

- [ ] **Step 1: Write failing tests:** `accepts a Voice Memos file with no MIME type` (`new File([], 'New Recording 3.m4a', { type: '' })` gives true and `audio/mp4`); `refuses a PDF`; `fileDate uses the local calendar day of lastModified` (`lastModified: new Date(2026, 11, 2, 23, 30).getTime()` gives `'2026-12-02'`).
- [ ] **Step 2: Run** `pnpm exec vitest run src/ui/practice/audioFiles.test.ts` and expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command and expect PASS.
- [ ] **Step 5: Commit** `feat: audio file helpers for the practice log`

### Task 6: Copy for Claude text

**Files:**
- Create: `src/data/practiceCopy.ts`
- Test: `src/data/practiceCopy.test.ts`

**Interfaces:**
- Consumes: `LogEntry`.
- Produces: `buildPracticeCopy(input: { name: string; playbook?: string; entries: LogEntry[] }): string` (entries already newest first; takes the first 30).

Exact output (sections separated by one blank line, a section left out when empty):

```
My practice log for <name> in Weekbeat.

Playbook: <name>
<playbook>

Sessions, newest first:

<date as "Thu 4 Dec 2026">
(recording, 4:12)
<text>

<next entry…>

Review my sessions and coach me: what is improving, what to work on next. If the playbook should change, write its whole new version under a line "Playbook: <name>", so I can paste it into Weekbeat.
```

Each recording of an entry gets its own `(recording, m:ss)` line, before the entry's text.

- [ ] **Step 1: Write failing tests:** `lists sessions newest first with recordings marked`; `leaves out the playbook when there is none`; `copies at most 30 sessions` (35 entries in, 30 date lines out).
- [ ] **Step 2: Run** `pnpm exec vitest run src/data/practiceCopy.test.ts` and expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command and expect PASS.
- [ ] **Step 5: Commit** `feat: Copy for Claude text for a practice log`

### Task 7: PracticeLog component

**Files:**
- Create: `src/ui/practice/PracticeLog.tsx`, `src/ui/practice/RecordingPlayer.tsx`, `src/ui/practice/practice.css`
- Test: `src/ui/practice/PracticeLog.test.tsx`

**Interfaces:**
- Consumes: Tasks 2, 4 (`recordingBlob`), 5 and 6; `RichText`; `useUi((s) => s.showToast)`.
- Produces: `PracticeLog({ template, readOnly }: { template: Template; readOnly?: boolean })` and `RecordingPlayer({ recording }: { recording: Recording })`.

Behaviour (copy is exact):

**→ Section:** `<section aria-label="Practice log" data-no-drag>`. Its muted heading row reads "Practice log", with icon buttons on the right:
- Copy for Claude (`data-tip="Copy for Claude"`)
- Record (Task 8 fills it in; render a slot)
- Choose file (hidden `<input type="file" accept="audio/*,.m4a">`)
- Add entry (`aria-label="Add entry"`)

**→ No entries:** only a dashed prompt button, "Start a practice log for every {name} block". It opens the new-entry draft. In readOnly with no entries, render nothing.

**→ New entry draft (not saved until Save):** a date input (`aria-label="Session date"`, defaults to today), a textarea (`aria-label="Session notes"`, autofocus), and Discard / Save buttons. Save calls `addLogEntry`.

**→ Entry card:**
- Header: the date as "Thu 4 Dec", with edit and remove icon buttons.
- Body: one `RecordingPlayer` per recording, then the notes as `RichText`.
- Edit: date input plus notes textarea, and Save / Discard. Closing the panel mid-edit saves (same pattern as `PlaybookEditor`).
- Remove: an inline confirm row, "Remove this entry? It can't be undone.", with buttons Remove and Keep. Each recording has its own remove button with the same confirm, worded "Remove this recording?".

**→ Drop:**
- On the section: `addRecordingAsEntry(template.id, fileDate(file), …)` for each audio file.
- On an entry card: `addRecording(entry.id, …)`.
- While a file is dragged over, the target shows a dashed outline and "Drop to add".
- A non-audio file gives the toast `That isn't an audio file.`
- `RecordingTooLarge` gives its message as a toast.
- Choose file behaves like a drop on the section.

**→ RecordingPlayer:** native `<audio controls preload="metadata">`, fed by an object URL from `recordingBlob(id)`, revoked on unmount. Shows the name and `m:ss` duration. When the blob is null it shows the text `This recording isn't on this computer. Sign in to fetch it.`

**→ readOnly:** no buttons, no drop, no editing.

- [ ] **Step 1: Write failing tests** (seeded db, same before/after hooks as `InstancePopover.test.tsx`):
  - `shows only a prompt when the activity has no log`
  - `adds a text entry` (prompt, type, Save, then the text is visible and in `liveEntries`)
  - `dropping a memo creates an entry dated by the file` (`fireEvent.drop(section, { dataTransfer: { files: [file], types: ['Files'] } })` with `lastModified` on 2026-12-02 gives a card "Wed 2 Dec")
  - `refuses a file that is not audio`
  - `removing an entry asks first` (Remove, then Keep: still there; Remove, then Remove: gone)
  - `copy for Claude writes the log to the clipboard` (stub `navigator.clipboard.writeText`, assert it was called with text containing `Sessions, newest first:`)
  - `shows a message when a recording is not on this computer`
  - `read-only shows entries without controls`
- [ ] **Step 2: Run** `pnpm exec vitest run src/ui/practice/PracticeLog.test.tsx` and expect FAIL.
- [ ] **Step 3: Implement.** Styles: cards use `--r-card` and `corner-shape: squircle`, matching the playbook; the heading row matches `.playbook__label`.
- [ ] **Step 4: Run** the same command and expect PASS.
- [ ] **Step 5: Commit** `feat: practice log section`

### Task 8: Record from the microphone

**Files:**
- Create: `src/ui/practice/useRecorder.ts`
- Modify: `src/ui/practice/PracticeLog.tsx` (Record button in the slot from Task 7)
- Test: `src/ui/practice/useRecorder.test.ts`, `src/ui/practice/PracticeLog.test.tsx`

**Interfaces:**
- Consumes: Task 2 `addRecordingAsEntry`, Task 5 `todayDate`, `readDurationSec`.
- Produces: `useRecorder(onDone: (blob: Blob, mime: string) => void): { supported: boolean; recording: boolean; elapsedSec: number; error: string | null; start(): Promise<void>; stop(): void }`. `supported` is `typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia`. On unmount while recording, it stops and calls `onDone`. It always stops the stream's tracks.

The Record button: hidden when not supported. While recording, it becomes a stop button with a running `m:ss`. When done, it saves the recording as a new entry dated today, named `Recording <HH:MM>`. If an entry is open for editing, the recording goes into that entry instead (`addRecording`). A denied microphone shows the toast `Weekbeat can't use the microphone. Allow it in the browser's site settings.`

- [ ] **Step 1: Write failing tests** with a stubbed `MediaRecorder` and `getUserMedia`: `records and hands over the blob on stop`; `stops and hands over on unmount`; `reports a denied microphone`. Component test: `recording adds an entry dated today`.
- [ ] **Step 2: Run** `pnpm exec vitest run src/ui/practice` and expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command and expect PASS.
- [ ] **Step 5: Commit** `feat: record a practice session from the microphone`

### Task 9: Place it in the panels and check in a real browser

**Files:**
- Modify: `src/ui/instance/InstancePopover.tsx` (after the playbook block, about line 123), `src/ui/phone/PhoneInstanceSheet.tsx:70`
- Test: `src/ui/instance/InstancePopover.test.tsx`; temporary `e2e/zz-practice.spec.ts` (deleted before commit)

**Interfaces:**
- Consumes: Task 7 `PracticeLog`.

- [ ] **Step 1: Write a failing test** `the panel shows the activity's practice log`: render `InstancePopover`, and `getByRole('region', { name: 'Practice log' })` or the start prompt is present.
- [ ] **Step 2: Run** and expect FAIL. Then add `<PracticeLog template={template} />` in the panel and `<PracticeLog template={template} readOnly />` in the phone sheet. Run again and expect PASS.
- [ ] **Step 3: Temporary e2e check.**
  - Steps: open a block, add a text entry, then drop a generated `.m4a` file (`page.dispatchEvent` with a `DataTransfer` built in the page).
  - Expect: the card shows a player. After a reload, both entries are still there.
  - Take a screenshot of the panel and of the larger view, and look at both.
- [ ] **Step 4: Run** `pnpm test` (Tests and Errors lines), `pnpm typecheck`, and the full `pnpm exec playwright test`. Only the 3 known `routines.spec.ts` failures may remain. Delete the temporary spec.
- [ ] **Step 5: Commit** `feat: practice log in the block panel; read-only on the phone`, then ff-merge to main, push, and delete the branch.

The user then has two manual steps:
1. Run `0002_practice_log.sql` in the Supabase SQL editor.
2. Drag a memo out of the Mac's Voice Memos app onto a block's log. This is the one check automation can't do.
