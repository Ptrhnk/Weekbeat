/**
 * The text "Copy for Claude" puts on the clipboard: everything a Claude chat
 * needs to discuss this week and hand back a routine Weekbeat can paste in.
 * Meant to live in a Claude Project's instructions, so it is written to Claude.
 */
export function buildClaudeInstructions(input: { activities: string[]; current: string; icons: string[] }): string {
  return `I plan my weekly routine in an app called Weekbeat. Let's talk it through freely. When I ask you to apply the plan, answer with the whole week in exactly this format, so I can paste it into the app:

Routine: <a short name for this routine>
Mon
07:00-08:00 Gym
Note: start with 10 minutes of mobility
08:30-12:00 Deep work
Tue
...

Rules for that answer:
- Write every day out on its own (Mon, Tue, Wed, Thu, Fri, Sat, Sun). No ranges like "Mon–Fri".
- One block per line: start-end in 24-hour HH:MM, a space, then the activity name.
- A block that crosses midnight keeps its start day: 23:00-00:30 Reading.
- A block that starts after midnight goes under the next day.
- Reuse my existing activity names exactly where they fit. New names are fine too.
- For a new activity (not in my list), add an icon in brackets after the name, the first time it appears: 07:00-07:45 Cardio [heart-pulse]. Pick the closest icon from the list below; never invent one.
- Leave out days or times with nothing planned.
- To add ideas or a link to a block, put lines starting with "Note:" right under it. Only where it helps; most blocks need none.

My activities: ${input.activities.join(', ') || '(none yet)'}

Icons: ${input.icons.join(', ')}

Current routine:
${input.current}
`
}
