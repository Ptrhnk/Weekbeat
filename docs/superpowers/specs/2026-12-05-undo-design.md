# Undo, recorded from actions

## Why

Undo failed in most cases. History was inferred from the database changing: a
watcher snapshotted every table 250 ms after each burst of writes and treated
the difference as one undo step. It could not tell the user's edits from other
writes, and a single "restore in progress" flag got stuck whenever the write it
waited for never came. Reproduced with tests:

- Signed in, every edit is followed about 2 s later by sync clearing its
  `dirty` flags. That became an undo step identical to the current state, so
  undo did nothing, the flag stuck, every further undo was ignored, and the
  next edit could not be undone.
- Undo within 250 ms of an edit reverted two edits.
- Undo after a sync pull deleted or reverted the other device's rows, because
  restoring a whole snapshot rewinds everything in it.
- Undo after adding a practice log entry did nothing and stuck the same way.
- After sign-out, Cmd+Z put the signed-out account's rows back, marked to upload.
- The toast's Undo was recorded as a new edit, so Cmd+Z after it re-applied
  the deletion. Switching routines was an undo step.

The last three undo commits each patched one of these.

## Goals

- Cmd+Z undoes the user's last action and nothing else, at any moment after it,
  signed in or not. Cmd+Shift+Z (or Cmd+Y) redoes it.
- Undo and redo are ordinary edits to sync: fresh `updatedAt`, `dirty: true`.
- The toast's Undo and Cmd+Z are the same step.

## Non-goals

- Undo across reloads (history lives in memory, as before).
- Undo on the phone beyond what the keyboard gives (no new phone buttons).
- Merging repeated nudges into one step: each action is one step.

## Anti-goals

- A recording or practice log entry vanishing on Cmd+Z.
- Undo touching another device's work, or anything the action did not change.
- Undo after sign-out bringing back any account's rows.

## Approaches

- **Record actions (picked).** Each user action runs through
  `record(label, fn)` in one database transaction; the rows it changed are
  diffed before and after, and only the changed fields are kept. Sync, pulls,
  other tabs and navigation never go through it, so they cannot become steps.
- Patch the watcher (ignore `dirty`-only changes, unstick the flag, flush the
  debounce before undo). Keeps the guessing: the next background write breaks it
  again, and whole-snapshot restore still rewinds other devices' rows.
- A hand-written inverse per action (like `restoreTemplate`). Precise, but every
  action needs its own correct inverse, and new features need one too.

## Design

- `src/data/history.ts` holds the undo and redo stacks (in memory, 100 steps).
  `record(label, fn)` runs `fn` inside one read-write transaction over
  routines, templates, instances and log entries, reads those tables before and
  after, and keeps per changed row: before image, after image, and the changed
  fields. `updatedAt`, `dirty`, `isActive` and `lastUsedAt` never count as
  changes. An action that changed nothing records no step; one that throws rolls
  back and records nothing. A new step clears redo.
- Undo writes the step's changed fields back from the before images onto each
  row's current value, with a fresh stamp and `dirty: true`. A row the action
  created is soft-deleted. Rows not in the step, and fields the step did not
  change, are left alone. A row erased since (sign-out, claim) is skipped.
  Redo writes the after images the same way.
- Actions and undos run one at a time, in order (a queue). A `record` inside a
  `record` joins the outer step. A repo call that opens its own transaction and
  throws aborts the outer one, so callers catch errors outside `record`.
- Each step remembers the active routine before and after. Undo or redo of a
  step that touched routines or instances switches to that routine, so the
  change is on screen; template-only steps do not switch. A live routine always
  stays active.
- History clears when local data is erased or re-keyed (sign-out, claim).
- `src/app/useHistory.ts` binds it to React: `canUndo`, `canRedo` and the
  labels for the buttons' tooltips, the Cmd+Z / Cmd+Shift+Z / Cmd+Y keys, and
  tidying after an undo (close a session panel or drop selected sessions that
  no longer exist).
- About 50 UI call sites wrap their writes in `record`. Toasts that offer Undo
  call `undo(stepId)`, which only undoes that exact step while it is the latest;
  the toast closes once it is not.
- Removed: the 250 ms watcher, `remoteWrites.ts` and the pull notification,
  `restoreTemplate`.

## Calls made (correct any)

- The practice log stays out of undo: adding, editing or removing an entry or a
  recording is not a step. Deleting or merging an activity still undoes with the
  log entries it moved or buried.
- Switching routines is not a step.
- Revoking share links is not a step (bringing back a revoked link would be a
  surprise). Creating the first routine and the starter activities is not a step.
- Cmd+Z in a text field stays the field's own undo. While a dialog covers the
  week (activity editor, routine settings, overview, about, new activity, new
  routine), Cmd+Z is left to the dialog, so its unsaved edits are never lost.
- Saving an activity whose new length asks how to resize placed sessions makes
  two steps: the name and look on Save, the length when a choice is picked.
