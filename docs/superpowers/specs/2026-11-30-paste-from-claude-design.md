# Weekbeat — paste a routine from Claude

**Date:** 2026-11-30
**Branch:** `main`
**Status:** approved, ready for plan

The user talks their week through with Claude in the normal Claude app, then
turns the plan Claude settles on into a brand-new routine in one step, on the
phone as easily as on a computer. Weekbeat never calls the Claude API.

Decisions were made interactively; this spec records the resolved form only.

---

## 1. Why

The user likes to discuss their routine with Claude before committing to it.
Once a plan is agreed, rebuilding it block by block in the grid is the friction.
The existing file Import does not solve it on a phone: it needs Claude's reply
saved as a file first, then picked from disk.

**Goal:** copy Claude's reply, paste it into Weekbeat, get the whole week as a
new routine.

**Non-goals:** a chat inside Weekbeat; Weekbeat calling the Claude API;
editing an existing routine from pasted text; Claude choosing icons or colours.

**Anti-goal:** a format the user cannot read in the chat. They must be able to
check and correct the plan with Claude before applying it.

---

## 2. Approaches

| approach | trade-off | outcome |
| --- | --- | --- |
| Discuss in the normal Claude app, paste the result into Weekbeat | one copy-paste; no key, no per-message cost, no sign-in, works offline | **picked** |
| Chat panel inside Weekbeat via a Supabase Edge Function | Claude sees the week directly; costs per message, needs sign-in, biggest build | rejected: the user already discusses in the Claude app |
| Custom connector so Claude writes into Weekbeat | smoothest to use; needs a server and auth between Claude and Weekbeat | rejected: heaviest to build for the same result |

Format choice: **readable lines** over JSON-with-readable-times. The user can
read and argue with the lines in the chat; Claude rarely breaks them.

---

## 3. The format

```
Routine: Winter focus
Mon
07:00-08:00 Gym
08:30-12:00 Deep work
23:00-00:30 Reading
Tue
...
```

- `Routine: <name>` sets the name. Missing → a fallback name (builder's call).
- A day line starts a day: English short or full names (`Mon`, `Monday`) or
  the app's Czech labels (`Po`…`Ne`), case-insensitive, an optional trailing
  `:` allowed.
- A block line is `HH:MM-HH:MM <activity name>`. An end earlier than or equal
  to the start runs past midnight (`23:00-00:30` is 90 minutes).
- Every other line is ignored: Claude's prose, blank lines, code fences,
  list bullets before a block (`- 07:00-08:00 Gym` is a block).
- A line that starts like a time but does not parse (`7am Gym`) is reported as
  dropped, not silently ignored.
- A block line before any day line is dropped and reported.

---

## 4. The two buttons

Both live in the routine overview header, next to **Import**, which stays as
it is. The overview is reachable on the phone, so both work there.

**Copy instructions for Claude** copies one text block to the clipboard:

- the format rules above, written for Claude, asking it to answer with the
  routine in this format when the user asks to apply the plan;
- the names of the user's live activities, so Claude reuses them;
- the active routine written in the same format, so Claude can discuss the
  week as it is today.

The user pastes it once into a Claude Project's instructions, or at the top of
a single chat.

**Paste from Claude** opens a dialog with a text box. Under it, a live summary
of what would be created: name, days, blocks, new activities, plus warnings
for overlapping blocks and the list of dropped lines. **Create routine** is
disabled while there are no blocks. It builds the routine and switches to it.

---

## 5. How it is built

The pasted text is parsed into the existing `RoutineFile` and handed to
`repo.importRoutineFile`. That already matches activities by name, creates the
missing ones, de-duplicates the routine name and makes the new routine active.

Builder's calls, decided during design:

- **Day start/end** fit the earliest start and latest end of the blocks,
  rounded out to whole hours. No blocks → the existing import defaults.
- **New activities** get a default icon and a colour from the existing palette;
  their default duration is their most common block length.
- **Overlapping blocks are imported anyway**; the summary warns about them.
- **Timezone and season** come from the device and `currentSeason()`, as the
  file import already does.

Left to the builder: the fallback routine name, the exact wording of the
instructions block, and the dialog's styling (follow the existing dialogs).
