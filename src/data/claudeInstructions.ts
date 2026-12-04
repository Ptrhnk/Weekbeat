/**
 * What "Copy for Claude" puts on the clipboard. `rules` is the format plus the
 * activity and icon names: stable, so it suits a Claude Project's instructions.
 * `routine` is only the week as it stands, for a chat that already has the
 * rules. `both` hands a fresh chat everything at once.
 */
export type CopyPart = 'rules' | 'routine' | 'both'

export const COPY_PARTS: readonly CopyPart[] = ['rules', 'routine', 'both']

export const isCopyPart = (value: unknown): value is CopyPart =>
  typeof value === 'string' && (COPY_PARTS as readonly string[]).includes(value)

type Playbook = { name: string; text: string }
type Input = { activities: string[]; current: string; icons: string[]; playbooks?: Playbook[] }

export function buildClaudeInstructions(input: Input, part: CopyPart = 'both'): string {
  const playbooks = playbooksText(input.playbooks ?? [])
  if (part === 'routine') return `My current routine in Weekbeat:\n\n${input.current}\n${playbooks}`
  const rules = rulesText(input)
  return part === 'rules' ? rules : `${rules}\nCurrent routine:\n${input.current}\n${playbooks}`
}

/** Activity playbooks, in the same "Playbook: <name>" shape the rules ask
 *  Claude to write, so it can build on them and hand them back. Data like the
 *  week, so it travels with the routine and never with the rules alone. */
function playbooksText(playbooks: Playbook[]): string {
  if (playbooks.length === 0) return ''
  const sections = playbooks.map((p) => `Playbook: ${p.name}\n${p.text}`).join('\n\n')
  return `\nMy activity playbooks:\n\n${sections}\n`
}

function rulesText(input: Input): string {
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

Notes and playbooks:
- A note belongs to one block: what to do in that session ("Note: Hot Ones, episode 3").
- A playbook belongs to an activity and shows on every block of it: lasting guidance such as levels, steps, examples or links.
- When an activity deserves a playbook, write it after the routine, one section per activity, starting with a line "Playbook: <activity name>" and then plain markdown (headings, lists, **bold**, links). I paste it into that activity in Weekbeat (Edit activity, Playbook). Keep it short enough to read in a minute.
- When you change a playbook I shared, write the whole new version, not only the changed part. Leave out playbooks that did not change.

My activities: ${input.activities.join(', ') || '(none yet)'}

Icons: ${input.icons.join(', ')}
`
}
