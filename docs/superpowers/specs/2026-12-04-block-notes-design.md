# Block notes

## Why

The routine is planned in a Claude chat, and those chats produce ideas for
what to practise in a given session ("scales in G, then the Blackbird intro",
a link to a lesson). Those ideas should land in Weekbeat with the routine,
attached to the blocks they belong to, instead of staying behind in the chat.

## Goals

- A block (one placed instance, e.g. Monday 07:00 Guitar) can carry a note:
  free text, links included. Most blocks have none.
- Paste from Claude imports notes along with the week.
- Notes are visible and editable in the app, and pasting into the editor works.
- Copy for Claude sends existing notes, so Claude sees the current ideas.

## Non-goals

- Files or attachments.
- Rich text. No markdown rendering beyond making URLs clickable.
- Notes on activities or on whole routines.

## Anti-goals

- Chat prose around the routine must not leak into notes. Only explicitly
  marked lines become notes.

## Approaches

- **`Note:` lines under a block (picked).** A line starting with `Note:`
  attaches to the nearest block above it in the same day. Survives both ways
  of copying a Claude reply: the copy button (raw markdown) and selecting the
  rendered text.
- Indented lines under a block: indentation is lost when copying rendered text.
- Markdown blockquote (`> `) lines: the `>` disappears when copying rendered
  text, and the line then reads as chatter.

## Design

- **Format.** Several `Note:` lines under one block join with newlines into one
  note. The `Note:` prefix is matched case-insensitively after the usual
  markdown cleaning (list markers, bold). A `Note:` line with no block above it
  in the current day is skipped.
- **Data.** `Instance` gets an optional `note` (string). Empty means no note.
  Supabase gets a nullable `note` column on instances via a new migration;
  sync reads and writes it. Rows without it read as no note.
- **Routine file.** Placements carry an optional `note`, so file export/import
  and Paste from Claude keep notes.
- **Claude instructions.** Explain the `Note:` format and replace "No notes
  inside the block lines" accordingly. `formatRoutineText` writes each block's
  note back as `Note:` lines, one per note line.
- **UI.** A block with a note shows a small note icon on the grid. The desktop
  instance popover and the phone instance sheet show the note with URLs as
  clickable links (open in a new tab) and let you edit it in a textarea.
- **Copies.** Duplicating or copying a block copies its note.

## Left to the builder

- Exact placement and styling of the note icon and editor.
- Save-on-blur vs explicit save for the textarea, following how the popover
  already saves other edits.
- Note length limit, if any.
