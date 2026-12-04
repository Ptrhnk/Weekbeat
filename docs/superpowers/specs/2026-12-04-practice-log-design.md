# Practice log

## Why

Part of the routine is education: practising self-expression, for example, by
recording a session and listening back. Progress shows only when today's
recording can be compared with older ones, next to notes on what to improve.
The playbook says how to practise an activity; the practice log records how
each session went. It belongs to the activity, like the playbook.

## Goals

- An activity can keep a log of dated entries. Every block of the activity
  shows the same log in its panel, under the playbook.
- An entry has a date, optional notes (text) and optional audio recordings.
  Many entries are text only; an entry needs at least one of the two.
- Audio comes in two ways:
  - dragging a file in, mainly from the Mac's Voice Memos app (memos recorded
    on the iPhone sync there through iCloud);
  - recording in the app with the computer's microphone.
- Recordings play back in the panel, beside their notes.
- Recordings are kept on the computer and backed up to the user's Supabase
  account when signed in, so a wiped browser or another computer gets them back.
- A "Copy for Claude" button on the log copies the activity's playbook and the
  entries' notes, so Claude can coach and suggest playbook changes.

## Non-goals

- Video.
- Editing on the phone. The phone is for reading (see Phone below).
- Transcription, or sending audio to Claude. Claude gets dates and notes only.
- Converting audio. Files are stored exactly as they came in.
- A log on a single block. The log lives on the activity.
- A phone widget, and a full-screen block card on the phone (later, separate).

## Anti-goals

- Losing recordings. Old sessions are the point of the feature, so a failed
  upload must never drop the local copy, and removing an entry asks first.
- Turning the panel into clutter for activities that have no log: those show
  only a small prompt to start one.

## Approaches

Where recordings live:

- **Kept on the computer and backed up to Supabase Storage (picked).** Works
  offline, survives a wiped browser, and the free plan's 1 GB holds about 35
  hours of Voice Memos audio (about 0.5 MB a minute). Costs an upload queue and
  a private storage bucket.
- On the computer only: simplest, but clearing site data or switching browser
  loses every recording.
- Links to files kept elsewhere (iCloud, Drive): no storage work, but playback
  leaves the app, which defeats easy comparing.

Where Claude gets the notes:

- **A Copy for Claude button on the log itself (picked).** Coaching is about
  one activity.
- A checkbox in the routine-wide Copy for Claude: floods a planning chat with
  every activity's notes.

## Design

### Panel

```
Practice log                    [Copy for Claude] [● Record] [+ Entry]
 ┌ Thu 4 Dec ─────────────────────────────┐
 │ ▶ ━━━━━━━━━━━━━━━━━━━━━━━  4:12        │
 │ Rushed the opening. Pause after the    │
 │ first sentence.                        │
 └────────────────────────────────────────┘
 ┌ Mon 1 Dec ─────────────────────────────┐
 │ Read the speech aloud twice. Felt      │
 │ flat, try standing up next time.       │
 └────────────────────────────────────────┘
   Drop a recording here to add an entry
```

- Section under the playbook, newest entry first. The panel already scrolls.
- An activity with no entries shows one quiet prompt, like the playbook's:
  "Start a practice log for every X block".
- **+ Entry** opens a new entry dated today with its notes field focused.
- **Record** records from the microphone into a new entry dated today (or into
  the entry being edited). A stop button and a running time show while it
  records. The browser asks for microphone permission the first time.
- **Dropping** an audio file on the section creates a new entry dated by the
  file's recording date (its last-modified date), so a memo recorded on
  Tuesday and added on Thursday lands under Tuesday. Dropping it on an entry
  adds it to that entry. Non-audio files are refused with a message.
- Each entry: its date (editable), its recordings (a player each, with
  duration and a remove control), and its notes, rendered with the same light
  markdown as the playbook. Editing notes works like the block note: an edit
  control, Save and Discard, and closing the panel mid-edit saves.
- Removing a recording or an entry asks for confirmation inline (not a browser
  dialog). It cannot be undone.
- The panel's larger view shows the log too.

### Data

- New Dexie table `logEntries`, synced like the others (jsonb row in a new
  Supabase table `log_entries`, RLS by owner, soft delete):
  `{ id, templateId, date: 'YYYY-MM-DD', text?, recordings: Recording[],
  updatedAt, deletedAt, dirty }`.
- `Recording = { id, name, mime, durationSec, sizeBytes }`. The row holds only
  this description, never audio.
- New local Dexie table `audio`: `{ id (= recording id), blob, uploaded }`. Not
  synced as rows.
- Entries go with their activity: archiving keeps them, deleting the activity
  soft-deletes them.

### Audio backup

- Supabase Storage bucket `recordings`, private. Files at
  `<userId>/<recordingId>`; storage policies let a user read and write only
  their own folder.
- After a recording is added, and on each sync while signed in, every
  `audio` row with `uploaded: false` is uploaded, then marked uploaded. A
  failure leaves it local and retries on the next sync.
- Playing a recording whose blob is missing locally (other computer, wiped
  browser) downloads it from the bucket and keeps it locally.
- Removing a recording deletes the local blob and, when signed in, the stored
  file. A removal made offline deletes the stored file on the next sync.
- Files over 50 MB (Supabase free plan's per-file limit) are refused with a
  message saying so.

### Copy for Claude (log)

Copies, as text: the activity name, its playbook (if any), then the entries
newest first (date, then notes; text-only and audio-only entries alike, audio
entries marked as "(recording, 4:12)"), then a short ask: review my practice
notes, coach me, and if the playbook should change, write its whole new
version as `Playbook: <activity name>`. Capped at the newest 30 entries.

### Phone

The phone sheet shows the log read-only: dates, notes and players. No
recording, dropping or editing there.

## Setup the user does once

Run the new migration (`supabase/migrations/0002_practice_log.sql`) in the
Supabase SQL editor. It creates `log_entries` with the same RLS and trigger as
the other tables, plus the `recordings` bucket and its policies. The README's
setup steps gain this step.

## Left to the builder

- Recording format: whatever MediaRecorder supports (webm/opus in Chrome,
  mp4/aac in Safari); store the blob with its mime type.
- How the date is picked (native date input is fine).
- Player look: native `<audio controls>` styled to fit is acceptable for a
  first version.
- First step: check that dragging a memo out of the Mac's Voice Memos app
  into a browser delivers a file. If it doesn't, a "Choose file" button is the
  fallback (keep one anyway for accessibility).
