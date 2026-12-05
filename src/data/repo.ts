import { canPlace, dayBounds } from '@/domain/collision'
import { applyDurationChange, type PropagationMode } from '@/domain/propagation'
import { currentSeason } from '@/domain/season'
import { SLOT } from '@/domain/time'
import type { Instance, Min, Routine, Season, Template, Weekday } from '@/domain/types'
import { db } from './db'
import { clearHistory } from './history'
import { serializeRoutineICS } from './ics'
import { serializeRoutineFile, type RoutineFile } from './routineFile'

export const now = () => Date.now()
const newId = () => crypto.randomUUID()
const newToken = () => crypto.randomUUID().replace(/-/g, '')

/** Every write goes through this so v2's sync engine has a change set. */
export function touched<T extends object>(patch: T) {
  return { ...patch, updatedAt: now(), dirty: true }
}

async function liveInstances(routineId: string): Promise<Instance[]> {
  const rows = await db.instances.where('routineId').equals(routineId).toArray()
  return rows.filter((i) => i.deletedAt === null)
}

async function requireRoutine(id: string): Promise<Routine> {
  const routine = await db.routines.get(id)
  if (!routine || routine.deletedAt !== null) throw new Error(`routine not found: ${id}`)
  return routine
}

async function requireInstance(id: string): Promise<Instance> {
  const instance = await db.instances.get(id)
  if (!instance || instance.deletedAt !== null) throw new Error(`instance not found: ${id}`)
  return instance
}

async function requireTemplate(id: string): Promise<Template> {
  const template = await db.templates.get(id)
  if (!template || template.deletedAt !== null) throw new Error(`template not found: ${id}`)
  return template
}

// ---------------------------------------------------------------- templates

export async function createTemplate(input: {
  name: string
  icon: string
  color: string
  defaultDurationMin: number
}): Promise<Template> {
  const existing = await db.templates.toArray()
  const sortIndex = existing.reduce((max, t) => Math.max(max, t.sortIndex ?? -1), -1) + 1
  const template: Template = {
    id: newId(),
    ...input,
    archived: false,
    sortIndex, // append to the end of the palette
    ...touched({}),
    deletedAt: null,
  }
  await db.templates.add(template)
  return template
}

/**
 * What a brand-new library opens with. Enough to place a first day without
 * inventing a whole week for someone — the meals that anchor most routines,
 * plus work.
 */
const STARTER_ACTIVITIES = [
  { name: 'Breakfast', icon: 'egg-fried', color: '#F97316', defaultDurationMin: 30 },
  { name: 'Lunch',     icon: 'utensils',  color: '#F59E0B', defaultDurationMin: 60 },
  { name: 'Dinner',    icon: 'beef',      color: '#EC4899', defaultDurationMin: 60 },
  { name: 'Work',      icon: 'briefcase', color: '#2563EB', defaultDurationMin: 120 },
] as const

/**
 * Create the starter activities, but only into a library that has never held
 * anything. The guard counts tombstones too: a user who deletes all four is
 * saying they do not want them, and should not meet them again on their next
 * routine.
 */
export async function createStarterActivities(): Promise<Template[]> {
  const created: Template[] = []
  await db.transaction('rw', db.templates, async () => {
    if (await db.templates.count() > 0) return
    for (const activity of STARTER_ACTIVITIES) created.push(await createTemplate({ ...activity }))
  })
  return created
}

/**
 * Reorder the palette: move the active template to the over template's slot and
 * renumber every template's sortIndex contiguously.
 */
export async function moveTemplateOrder(activeId: string, overId: string): Promise<void> {
  if (activeId === overId) return
  await db.transaction('rw', db.templates, async () => {
    const ordered = (await db.templates.toArray())
      .filter((t) => t.deletedAt === null)
      .sort((a, b) => a.sortIndex - b.sortIndex)
    const from = ordered.findIndex((t) => t.id === activeId)
    const to = ordered.findIndex((t) => t.id === overId)
    if (from === -1 || to === -1) return
    const [moved] = ordered.splice(from, 1)
    ordered.splice(to, 0, moved!)
    await Promise.all(ordered.map((t, i) => db.templates.update(t.id, touched({ sortIndex: i }))))
  })
}

export async function updateTemplate(
  id: string,
  patch: Partial<Pick<Template, 'name' | 'icon' | 'color' | 'archived' | 'playbook'>>,
): Promise<void> {
  // An empty playbook removes the key (Dexie deletes a property set to
  // undefined), so "has a playbook" stays a plain truthiness check.
  const playbook = patch.playbook === undefined ? {} : { playbook: patch.playbook.trim() || undefined }
  await db.templates.update(id, touched({ ...patch, ...playbook }))
}

/**
 * Change a template's default duration and propagate to instances across
 * every routine, since the library is global but bounds are per-routine.
 * Returns the ids of instances whose new duration had to be clamped to fit.
 */
export async function changeTemplateDuration(
  templateId: string,
  newDurationMin: number,
  mode: PropagationMode,
  /** Confine the propagation to one routine; the default is every routine. */
  scope?: { routineId: string },
  /**
   * Blocks picked one by one, whatever the mode: `include` resizes a block even
   * if sized by hand or the mode is "none"; `exclude` leaves one as it is.
   */
  picks: { include?: string[]; exclude?: string[] } = {},
): Promise<{ clamped: string[] }> {
  // Validated here as well as in the domain: with no live routine the loop below
  // never runs, and an invalid duration would reach the template unchecked.
  if (newDurationMin % SLOT !== 0 || newDurationMin < SLOT) {
    throw new Error(`duration must be a positive multiple of ${SLOT}`)
  }
  await requireTemplate(templateId)

  const clamped: string[] = []
  await db.transaction('rw', db.routines, db.templates, db.instances, async () => {
    await db.templates.update(templateId, touched({ defaultDurationMin: newDurationMin }))

    const routines = (await db.routines.toArray())
      .filter((r) => r.deletedAt === null)
      // The library is global, so a duration change reaches every week that
      // places the activity. Scoping it is how you fix this week's rhythm
      // without touching the routine you keep for the other half of the year.
      .filter((r) => scope === undefined || r.id === scope.routineId)
    const include = new Set(picks.include)
    const exclude = new Set(picks.exclude)
    const collected: string[] = []
    for (const routine of routines) {
      const instances = (await liveInstances(routine.id)).filter((i) => !exclude.has(i.id))
      const result = applyDurationChange(routine, instances, templateId, newDurationMin, mode)
      const reached = new Set([...result.updates.map((u) => u.id), ...result.clamped])
      const extra = applyDurationChange(
        routine, instances.filter((i) => include.has(i.id) && !reached.has(i.id)), templateId, newDurationMin, 'all',
      )
      collected.push(...result.clamped, ...extra.clamped)
      for (const update of [...result.updates, ...extra.updates]) {
        await db.instances.update(update.id, touched({
          durationMin: update.durationMin,
          customDuration: update.customDuration,
        }))
      }
    }
    clamped.push(...collected)
  })

  return { clamped }
}

/**
 * Place several activities into one day, each starting where the last one ends.
 *
 * Dropping a selection onto a slot means "these, from here" — so they stack in
 * the order given rather than landing on top of each other. Placing stops at the
 * first one that will not fit before the day ends, and the caller is told how
 * many were left behind: silently dropping half a selection is worse than
 * saying so.
 */
export async function addInstanceRun(input: {
  routineId: string
  templateIds: string[]
  weekday: Weekday
  startMin: Min
}): Promise<{ added: number; skipped: number }> {
  const routine = await requireRoutine(input.routineId)
  const { end } = dayBounds(routine, input.weekday)

  let cursor: number = input.startMin
  let added = 0

  for (const templateId of input.templateIds) {
    const template = await requireTemplate(templateId)
    if (cursor + template.defaultDurationMin > end) break
    await addInstance({
      routineId: input.routineId,
      templateId,
      weekday: input.weekday,
      startMin: cursor as Min,
    })
    cursor += template.defaultDurationMin
    added++
  }

  return { added, skipped: input.templateIds.length - added }
}

/**
 * Fold activities that share a name down to one each, repointing every
 * placement at the survivor.
 *
 * Which one survives matters: an activity already placed in the routine you are
 * looking at is the one whose colour and length you have been working with, so
 * it wins. Failing that, the one with the most placements anywhere; failing
 * that, the one earliest in the palette.
 *
 * Placements are moved before the losers are tombstoned, and deliberately not
 * through `deleteTemplate` — that cascades to instances, which here would
 * delete the very placements being rescued.
 */
export async function mergeDuplicateActivities(
  preferredRoutineId?: string,
): Promise<{ groups: number; removed: number; movedInstances: number }> {
  let groups = 0
  let removed = 0
  let movedInstances = 0

  await db.transaction('rw', db.templates, db.instances, db.logEntries, async () => {
    const templates = (await db.templates.toArray())
      .filter((t) => t.deletedAt === null)
      .sort((a, b) => a.sortIndex - b.sortIndex)
    const instances = (await db.instances.toArray()).filter((i) => i.deletedAt === null)

    const placements = new Map<string, number>()
    const inRoutine = new Map<string, number>()
    for (const i of instances) {
      placements.set(i.templateId, (placements.get(i.templateId) ?? 0) + 1)
      if (preferredRoutineId && i.routineId === preferredRoutineId) {
        inRoutine.set(i.templateId, (inRoutine.get(i.templateId) ?? 0) + 1)
      }
    }

    const byName = new Map<string, Template[]>()
    for (const t of templates) {
      const key = activityKey(t.name)
      byName.set(key, [...(byName.get(key) ?? []), t])
    }

    for (const sharing of byName.values()) {
      if (sharing.length < 2) continue
      groups++

      const keeper = [...sharing].sort((a, b) =>
        (inRoutine.get(b.id) ?? 0) - (inRoutine.get(a.id) ?? 0)
        || (placements.get(b.id) ?? 0) - (placements.get(a.id) ?? 0)
        || a.sortIndex - b.sortIndex,
      )[0]!

      for (const loser of sharing) {
        if (loser.id === keeper.id) continue
        for (const i of instances.filter((x) => x.templateId === loser.id)) {
          await db.instances.update(i.id, touched({ templateId: keeper.id }))
          movedInstances++
        }
        // The practice log goes with the placements, so no session is lost.
        const entries = (await db.logEntries.where('templateId').equals(loser.id).toArray())
          .filter((e) => e.deletedAt === null)
        for (const e of entries) await db.logEntries.update(e.id, touched({ templateId: keeper.id }))
        await db.templates.update(loser.id, touched({ deletedAt: now() }))
        removed++
      }
    }
  })

  return { groups, removed, movedInstances }
}

/** Exactly what one `deleteTemplate` buried, so `restoreTemplate` can undo that
 *  call and nothing else. */
export type TemplateDeletion = {
  templateId: string; deletedAt: number; instanceIds: string[]; logEntryIds: string[]
}

export async function deleteTemplate(id: string): Promise<TemplateDeletion> {
  await requireTemplate(id)
  const deletedAt = now()
  const instanceIds: string[] = []
  const logEntryIds: string[] = []
  await db.transaction('rw', db.templates, db.instances, db.logEntries, async () => {
    await db.templates.update(id, touched({ deletedAt }))
    const affected = (await db.instances.where('templateId').equals(id).toArray())
      .filter((i) => i.deletedAt === null)   // never restamp an existing tombstone
    for (const instance of affected) {
      await db.instances.update(instance.id, touched({ deletedAt }))
      instanceIds.push(instance.id)
    }
    // The log is buried with the activity but its audio stays, so undo brings
    // every session back whole.
    const entries = (await db.logEntries.where('templateId').equals(id).toArray())
      .filter((e) => e.deletedAt === null)
    for (const entry of entries) {
      await db.logEntries.update(entry.id, touched({ deletedAt }))
      logEntryIds.push(entry.id)
    }
  })
  return { templateId: id, deletedAt, instanceIds, logEntryIds }
}

/**
 * Undo one `deleteTemplate`, activity and placements alike.
 *
 * Works from the ids that call buried rather than from its timestamp: a
 * placement the user deleted by hand in the same millisecond carries the same
 * stamp, and matching on it would quietly resurrect that too.
 */
export async function restoreTemplate(deletion: TemplateDeletion): Promise<void> {
  await db.transaction('rw', db.templates, db.instances, db.logEntries, async () => {
    const template = await db.templates.get(deletion.templateId)
    if (!template) return
    await db.templates.update(deletion.templateId, touched({ deletedAt: null }))
    for (const instanceId of deletion.instanceIds) {
      await db.instances.update(instanceId, touched({ deletedAt: null }))
    }
    for (const entryId of deletion.logEntryIds) {
      await db.logEntries.update(entryId, touched({ deletedAt: null }))
    }
  })
}

// -------------------------------------------------------------- local store

/** Live rows in the local database, for deciding whether there is anything to claim. */
export async function countLocalData(): Promise<{ routines: number; activities: number }> {
  const [routines, templates] = await Promise.all([db.routines.toArray(), db.templates.toArray()])
  return {
    routines: routines.filter((r) => r.deletedAt === null).length,
    activities: templates.filter((t) => t.deletedAt === null).length,
  }
}

/** The local rows present at a moment in time — used to tell anonymous work
 *  apart from rows an account's sync has since delivered. */
export type LocalSnapshot = {
  routines: string[]; templates: string[]; instances: string[]; logEntries: string[]
}

export async function snapshotLocalIds(): Promise<LocalSnapshot> {
  const [routines, templates, instances, logEntries] = await Promise.all([
    db.routines.toArray(), db.templates.toArray(), db.instances.toArray(), db.logEntries.toArray(),
  ])
  return {
    routines: routines.map((r) => r.id),
    templates: templates.map((t) => t.id),
    instances: instances.map((i) => i.id),
    logEntries: logEntries.map((e) => e.id),
  }
}

/** Activities are matched across libraries by name, ignoring case and padding. */
const activityKey = (name: string) => name.trim().toLowerCase()

/**
 * Fold anonymous local work into the signed-in account's library.
 *
 * Call after pulling the account's rows, passing the ids that were local
 * beforehand: everything in `mine` is anonymous, everything else arrived from
 * the account.
 *
 * Two things have to happen and they are easy to confuse:
 *
 * Re-keying. The server's primary key is the row id and it is global across
 * accounts, so a row that already exists under another account cannot be
 * upserted by this one — the key collides and RLS rejects it. Claimed rows
 * therefore become new rows. Routines also take a new public token, since two
 * accounts must never share a link that exposes a week.
 *
 * Merging. An activity the account already has under the same name is reused
 * rather than duplicated, and the claimed placements are pointed at it — the
 * account's colour and default length win. Without this, claiming a device
 * holding the four starter activities into an account that has its own leaves
 * eight, half of them duplicates, in a library shared by every routine.
 *
 * Routines are never merged: two weeks with the same name are plausibly
 * different weeks.
 */
export async function claimLocalData(mine: LocalSnapshot): Promise<{ merged: number; added: number }> {
  let merged = 0
  let added = 0

  await db.transaction('rw', db.routines, db.templates, db.instances, db.logEntries, async () => {
    const mineRoutines = new Set(mine.routines)
    const mineTemplates = new Set(mine.templates)
    const mineInstances = new Set(mine.instances)
    const mineEntries = new Set(mine.logEntries)

    const [routines, templates, instances, entries] = await Promise.all([
      db.routines.toArray(), db.templates.toArray(), db.instances.toArray(), db.logEntries.toArray(),
    ])
    const live = <T extends { deletedAt: number | null }>(rows: T[]) => rows.filter((r) => r.deletedAt === null)

    const claimedRoutines = live(routines).filter((r) => mineRoutines.has(r.id))
    const claimedTemplates = live(templates).filter((t) => mineTemplates.has(t.id))
    const claimedInstances = live(instances).filter((i) => mineInstances.has(i.id))
    const claimedEntries = live(entries).filter((e) => mineEntries.has(e.id))

    const accountByName = new Map(
      live(templates).filter((t) => !mineTemplates.has(t.id)).map((t) => [activityKey(t.name), t.id]),
    )

    const routineIds = new Map(claimedRoutines.map((r) => [r.id, newId()]))
    const templateIds = new Map<string, string>()
    for (const t of claimedTemplates) {
      const existing = accountByName.get(activityKey(t.name))
      if (existing) { templateIds.set(t.id, existing); merged++ } else { templateIds.set(t.id, newId()); added++ }
    }

    // Everything anonymous goes, tombstones included: a deletion means nothing
    // to an account that never saw the row.
    await db.routines.bulkDelete(mine.routines)
    await db.templates.bulkDelete(mine.templates)
    await db.instances.bulkDelete(mine.instances)
    await db.logEntries.bulkDelete(mine.logEntries)

    await db.routines.bulkAdd(claimedRoutines.map((r) => ({
      ...r, id: routineIds.get(r.id)!, publicToken: newToken(), ...touched({}),
    })))
    await db.templates.bulkAdd(
      claimedTemplates
        .filter((t) => !accountByName.has(activityKey(t.name)))
        .map((t) => ({ ...t, id: templateIds.get(t.id)!, ...touched({}) })),
    )
    await db.instances.bulkAdd(
      claimedInstances
        // An instance whose routine or activity did not survive has nothing to
        // point at; it would be orphaned rather than claimed.
        .filter((i) => routineIds.has(i.routineId) && templateIds.has(i.templateId))
        .map((i) => ({
          ...i,
          id: newId(),
          routineId: routineIds.get(i.routineId)!,
          templateId: templateIds.get(i.templateId)!,
          ...touched({}),
        })),
    )
    // Log entries follow their activity. Recording ids stay as they are: the
    // audio was never uploaded under another account, so nothing collides.
    await db.logEntries.bulkAdd(
      claimedEntries
        .filter((e) => templateIds.has(e.templateId))
        .map((e) => ({ ...e, id: newId(), templateId: templateIds.get(e.templateId)!, ...touched({}) })),
    )
  })
  // Every claimed row has a new id, so no step points at anything any more.
  clearHistory()

  return { merged, added }
}

/**
 * Empty the local database outright — rows and tombstones alike.
 *
 * Signing out uses this so one account's week cannot follow the next one in.
 * Callers must push anything outstanding first: this is not a soft delete and
 * nothing here is recoverable from the client afterwards.
 */
export async function clearLocalData(): Promise<void> {
  await db.transaction('rw', [db.routines, db.templates, db.instances, db.logEntries, db.audio], async () => {
    await db.audio.clear()
    await db.logEntries.clear()
    await db.instances.clear()
    await db.templates.clear()
    await db.routines.clear()
  })
  // Undo after this would put the erased rows back, marked to upload into
  // whichever account signs in next.
  clearHistory()
}

// ----------------------------------------------------------------- routines

export async function createRoutine(input: {
  name: string
  timezone?: string
  dayStart?: Min
  dayEnd?: Min
  season?: Season
}): Promise<Routine> {
  const routine: Routine = {
    id: newId(),
    name: input.name,
    timezone: input.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    // 09:00 → 00:30. Both seasons start the same; a routine that wants a
    // different shape edits its bounds.
    dayStart: input.dayStart ?? (540 as Min),
    dayEnd: input.dayEnd ?? (1470 as Min),
    dayOverrides: {},
    suggesterMode: 'tap-slot',
    // The half of the year you are in, not a fixed default: a routine made
    // in July belongs to summer whether it came from the dialog or straight
    // from the first-run screen.
    season: input.season ?? currentSeason(),
    publicToken: newToken(),
    isActive: true,
    createdAt: now(),
    // Creating a routine switches to it, which counts as using it.
    lastUsedAt: now(),
    ...touched({}),
    deletedAt: null,
  }
  await db.transaction('rw', db.routines, async () => {
    const others = await db.routines.toArray()
    for (const other of others) {
      if (other.isActive) await db.routines.update(other.id, touched({ isActive: false }))
    }
    await db.routines.add(routine)
  })
  return routine
}

export async function updateRoutine(
  id: string,
  patch: Partial<Pick<Routine, 'name' | 'dayStart' | 'dayEnd' | 'dayOverrides' | 'timezone' | 'suggesterMode' | 'season'>>,
): Promise<void> {
  await db.routines.update(id, touched(patch))
}

/**
 * Issue a fresh public token, which is what the `/ics` and `/now` links are
 * keyed by — so this is the revoke: every previously shared link stops
 * resolving, including calendar subscriptions already added on someone's phone.
 */
/**
 * Move every live routine to the device's zone. The app shows "now" in the
 * device's zone already; this keeps the server-side /ics feed and /now widget,
 * which only know the stored zone, telling the same time. Returns how many moved.
 */
export async function followDeviceTimezone(timezone: string): Promise<number> {
  let moved = 0
  await db.transaction('rw', db.routines, async () => {
    for (const routine of await db.routines.toArray()) {
      if (routine.deletedAt !== null || routine.timezone === timezone) continue
      await db.routines.update(routine.id, touched({ timezone }))
      moved++
    }
  })
  return moved
}

export async function rotatePublicToken(id: string): Promise<string> {
  await requireRoutine(id)
  const publicToken = newToken()
  await db.routines.update(id, touched({ publicToken }))
  return publicToken
}

export async function setActiveRoutine(id: string): Promise<void> {
  await db.transaction('rw', db.routines, async () => {
    const target = await db.routines.get(id)
    if (!target || target.deletedAt !== null) throw new Error(`routine not found: ${id}`)
    for (const routine of await db.routines.toArray()) {
      const shouldBeActive = routine.id === id
      if (routine.isActive !== shouldBeActive) {
        await db.routines.update(routine.id, touched({ isActive: shouldBeActive }))
      }
    }
    // Stamped even when the target was already active, so re-opening a routine
    // keeps it at the front of the last-used order.
    await db.routines.update(id, touched({ lastUsedAt: now() }))
  })
}

export async function duplicateRoutine(id: string, name: string): Promise<Routine> {
  const source = await requireRoutine(id)
  const copy: Routine = {
    ...source,
    id: newId(),
    name,
    publicToken: newToken(),
    isActive: true,
    // The spread would otherwise carry the source's stamps onto a routine that
    // was made just now and switched to just now.
    createdAt: now(),
    lastUsedAt: now(),
    ...touched({}),
    deletedAt: null,
  }
  await db.transaction('rw', db.routines, db.instances, async () => {
    for (const routine of await db.routines.toArray()) {
      if (routine.isActive) await db.routines.update(routine.id, touched({ isActive: false }))
    }
    await db.routines.add(copy)
    const sourceInstances = await liveInstances(id)
    await db.instances.bulkAdd(
      sourceInstances.map((i) => ({ ...i, id: newId(), routineId: copy.id, ...touched({}), deletedAt: null })),
    )
  })
  return copy
}

/** The routine's live schedule as an iCalendar (`.ics`) string, for export. */
export async function routineIcs(id: string): Promise<string> {
  const routine = await requireRoutine(id)
  const templates = await db.templates.toArray()
  const templatesById = new Map(templates.map((t) => [t.id, t]))
  const instances = await liveInstances(id)
  return serializeRoutineICS(routine, instances, templatesById)
}

/** One routine as a portable file — see `routineFile.ts` for what travels. */
export async function exportRoutineFile(id: string): Promise<RoutineFile> {
  const routine = await requireRoutine(id)
  const [templates, instances] = await Promise.all([db.templates.toArray(), liveInstances(id)])
  return serializeRoutineFile(routine, templates.filter((t) => t.deletedAt === null), instances)
}

export type RoutineImport = {
  routine: Routine
  /** Activities the library already had under this name, reused rather than duplicated. */
  merged: number
  /** Activities the file brought that the library did not have. */
  added: number
  placements: number
}

/**
 * Add an imported routine to this device, switching to it.
 *
 * The file's activities are matched against the library by name — the same rule
 * the account claim uses — so importing a week that shares "Lunch" with the
 * library places against the existing Lunch instead of growing a second one.
 * Where a name is new the activity is created, archived flag and all: a file
 * that places an activity the user has since archived should still open.
 *
 * Nothing is overwritten. An import always makes a new routine, even when one
 * of the same name is already here, because two weeks called "Summer" are
 * plausibly different weeks; the name is suffixed rather than reused.
 */
export async function importRoutineFile(file: RoutineFile): Promise<RoutineImport> {
  let merged = 0
  let added = 0
  let routine!: Routine
  let placements = 0

  await db.transaction('rw', db.routines, db.templates, db.instances, async () => {
    const [allRoutines, allTemplates] = await Promise.all([db.routines.toArray(), db.templates.toArray()])
    const liveTemplates = allTemplates.filter((t) => t.deletedAt === null)
    const byName = new Map(liveTemplates.map((t) => [activityKey(t.name), t.id]))
    let sortIndex = liveTemplates.reduce((max, t) => Math.max(max, t.sortIndex ?? -1), -1) + 1

    // Index in the file → template id in this library.
    const fresh: Template[] = []
    const templateIds = file.activities.map((activity) => {
      const existing = byName.get(activityKey(activity.name))
      if (existing) { merged++; return existing }
      const template: Template = {
        id: newId(),
        name: activity.name,
        icon: activity.icon,
        color: activity.color,
        defaultDurationMin: activity.defaultDurationMin,
        archived: activity.archived,
        ...(activity.playbook ? { playbook: activity.playbook } : {}),
        sortIndex: sortIndex++,
        ...touched({}),
        deletedAt: null,
      }
      // Registered as we go, so a file listing the same name twice lands on one row.
      byName.set(activityKey(activity.name), template.id)
      added++
      fresh.push(template)
      return template.id
    })
    await db.templates.bulkAdd(fresh)

    const taken = new Set(allRoutines.filter((r) => r.deletedAt === null).map((r) => r.name))
    let name = file.routine.name
    for (let n = 2; taken.has(name); n++) name = `${file.routine.name} (${n})`

    routine = {
      id: newId(),
      name,
      timezone: file.routine.timezone,
      dayStart: file.routine.dayStart as Min,
      dayEnd: file.routine.dayEnd as Min,
      dayOverrides: file.routine.dayOverrides,
      suggesterMode: file.routine.suggesterMode,
      season: file.routine.season ?? currentSeason(),
      publicToken: newToken(),
      isActive: true,
      // Made now, on this device: the file's own dates describe the export, not
      // a routine this library has ever had.
      createdAt: now(),
      lastUsedAt: now(),
      ...touched({}),
      deletedAt: null,
    }
    for (const other of allRoutines) {
      if (other.isActive) await db.routines.update(other.id, touched({ isActive: false }))
    }
    await db.routines.add(routine)

    const instances: Instance[] = file.placements.map((p) => ({
      id: newId(),
      routineId: routine.id,
      templateId: templateIds[p.activity]!,
      weekday: p.weekday as Weekday,
      startMin: p.startMin as Min,
      durationMin: p.durationMin,
      customDuration: p.customDuration,
      ...(p.note ? { note: p.note } : {}),
      ...touched({}),
      deletedAt: null,
    }))
    await db.instances.bulkAdd(instances)
    placements = instances.length
  })

  return { routine, merged, added, placements }
}

export async function deleteRoutine(id: string): Promise<void> {
  const deletedAt = now()
  await db.transaction('rw', db.routines, db.instances, async () => {
    const target = await db.routines.get(id)
    if (!target || target.deletedAt !== null) throw new Error(`routine not found: ${id}`)

    await db.routines.update(id, touched({ deletedAt, isActive: false }))
    for (const instance of await liveInstances(id)) {
      await db.instances.update(instance.id, touched({ deletedAt }))
    }

    // Something must stay active, or the app has nothing to render.
    if (target.isActive) {
      const survivor = (await db.routines.toArray())
        .filter((r) => r.deletedAt === null && r.id !== id)
        .sort((a, b) => b.updatedAt - a.updatedAt)[0]
      if (survivor) await db.routines.update(survivor.id, touched({ isActive: true }))
    }
  })
}

// ---------------------------------------------------------------- instances

function assertPlaceable(
  routine: Routine,
  instances: Instance[],
  placement: { weekday: Weekday; start: Min; duration: number; ignoreId?: string },
): void {
  const result = canPlace(routine, instances, placement)
  if (result.ok) return
  const messages = {
    'out-of-bounds': 'placement is outside the day bounds',
    'unaligned': 'placement is not aligned to the 30-minute grid',
    'invalid-duration': 'duration must be at least 30 minutes',
  } as const
  throw new Error(messages[result.reason])
}

export async function addInstance(input: {
  routineId: string
  templateId: string
  weekday: Weekday
  startMin: Min
  durationMin?: number
}): Promise<Instance> {
  const routine = await requireRoutine(input.routineId)
  const template = await requireTemplate(input.templateId)

  const durationMin = input.durationMin ?? template.defaultDurationMin
  assertPlaceable(routine, await liveInstances(routine.id), {
    weekday: input.weekday, start: input.startMin, duration: durationMin,
  })

  const instance: Instance = {
    id: newId(),
    routineId: input.routineId,
    templateId: input.templateId,
    weekday: input.weekday,
    startMin: input.startMin,
    durationMin,
    customDuration: input.durationMin !== undefined && input.durationMin !== template.defaultDurationMin,
    ...touched({}),
    deletedAt: null,
  }
  await db.instances.add(instance)
  return instance
}

export async function moveInstance(id: string, weekday: Weekday, startMin: Min): Promise<void> {
  const instance = await requireInstance(id)
  const routine = await requireRoutine(instance.routineId)
  assertPlaceable(routine, await liveInstances(routine.id), {
    weekday, start: startMin, duration: instance.durationMin, ignoreId: id,
  })
  await db.instances.update(id, touched({ weekday, startMin }))
}

/**
 * Move a set of instances by the same (weekday, start) delta, all-or-nothing.
 * Overlaps are legal, so only bounds/alignment are validated. A throw inside the
 * transaction rolls the whole batch back, so a partial group move never persists.
 */
export async function moveInstances(
  ids: string[],
  deltaWeekday: number,
  deltaStartMin: number,
): Promise<void> {
  if (ids.length === 0) return
  await db.transaction('rw', db.routines, db.instances, async () => {
    const moving = await Promise.all(ids.map((id) => requireInstance(id)))
    const routine = await requireRoutine(moving[0]!.routineId)
    const live = await liveInstances(routine.id)
    for (const instance of moving) {
      const weekday = instance.weekday + deltaWeekday
      if (weekday < 0 || weekday > 6) throw new Error('weekday out of range')
      assertPlaceable(routine, live, {
        weekday: weekday as Weekday,
        start: (instance.startMin + deltaStartMin) as Min,
        duration: instance.durationMin,
        ignoreId: instance.id,
      })
    }
    for (const instance of moving) {
      await db.instances.update(instance.id, touched({
        weekday: (instance.weekday + deltaWeekday) as Weekday,
        startMin: (instance.startMin + deltaStartMin) as Min,
      }))
    }
  })
}

/** Read a single live instance (throws if missing). Used by the group-drag drop. */
export async function getInstance(id: string): Promise<Instance> {
  return requireInstance(id)
}

/**
 * Copy an instance to the same start time on every other weekday. Best-effort:
 * a day that already holds this template at this time, or where the copy would
 * fall outside that day's bounds, is skipped. Returns how many copies were made.
 */
export async function repeatDaily(id: string): Promise<{ added: number }> {
  const source = await requireInstance(id)
  const routine = await requireRoutine(source.routineId)
  let added = 0
  await db.transaction('rw', db.routines, db.instances, async () => {
    const live = await liveInstances(routine.id)
    for (let day = 0; day <= 6; day++) {
      const weekday = day as Weekday
      if (weekday === source.weekday) continue
      const already = live.some((i) =>
        i.templateId === source.templateId && i.weekday === weekday && i.startMin === source.startMin)
      if (already) continue
      const result = canPlace(routine, live, {
        weekday, start: source.startMin, duration: source.durationMin,
      })
      if (!result.ok) continue
      const copy: Instance = { ...source, id: newId(), weekday, ...touched({}), deletedAt: null }
      await db.instances.add(copy)
      live.push(copy)
      added += 1
    }
  })
  return { added }
}

/**
 * Copy a set of instances to a position shifted by the same (weekday, start)
 * delta — the Alt-drag duplicate. The originals are untouched; each copy keeps
 * its template and duration. All-or-nothing: if any copy would
 * land out of bounds, none are created.
 */
export async function copyInstances(
  ids: string[],
  deltaWeekday: number,
  deltaStartMin: number,
): Promise<string[]> {
  if (ids.length === 0) return []
  const copies: Instance[] = []
  await db.transaction('rw', db.routines, db.instances, async () => {
    const sources = await Promise.all(ids.map((id) => requireInstance(id)))
    const routine = await requireRoutine(sources[0]!.routineId)
    const live = await liveInstances(routine.id)
    copies.length = 0
    for (const source of sources) {
      const weekday = source.weekday + deltaWeekday
      if (weekday < 0 || weekday > 6) throw new Error('weekday out of range')
      const startMin = (source.startMin + deltaStartMin) as Min
      assertPlaceable(routine, live, { weekday: weekday as Weekday, start: startMin, duration: source.durationMin })
      const copy: Instance = {
        ...source,
        id: newId(),
        weekday: weekday as Weekday,
        startMin,
        ...touched({}),
        deletedAt: null,
      }
      copies.push(copy)
      live.push(copy)
    }
    await db.instances.bulkAdd(copies)
  })
  return copies.map((c) => c.id)
}

export async function resizeInstance(id: string, durationMin: number): Promise<void> {
  const instance = await requireInstance(id)
  const routine = await requireRoutine(instance.routineId)
  assertPlaceable(routine, await liveInstances(routine.id), {
    weekday: instance.weekday, start: instance.startMin, duration: durationMin, ignoreId: id,
  })
  await db.instances.update(id, touched({ durationMin, customDuration: true }))
}

/**
 * Move an instance's top edge: change its start and duration together so the end
 * stays put.
 */
export async function reshapeInstance(id: string, startMin: Min, durationMin: number): Promise<void> {
  const instance = await requireInstance(id)
  const routine = await requireRoutine(instance.routineId)
  assertPlaceable(routine, await liveInstances(routine.id), {
    weekday: instance.weekday, start: startMin, duration: durationMin, ignoreId: id,
  })
  await db.instances.update(id, touched({ startMin, durationMin, customDuration: true }))
}

export async function resetInstanceDuration(id: string): Promise<void> {
  const instance = await requireInstance(id)
  const template = await requireTemplate(instance.templateId)
  const routine = await requireRoutine(instance.routineId)
  // Restoring a template default is a resize like any other, and the template's
  // duration may have grown since this instance was placed.
  assertPlaceable(routine, await liveInstances(routine.id), {
    weekday: instance.weekday,
    start: instance.startMin,
    duration: template.defaultDurationMin,
    ignoreId: id,
  })
  await db.instances.update(id, touched({
    durationMin: template.defaultDurationMin,
    customDuration: false,
  }))
}

/**
 * Set or clear a block's note. Stored trimmed; an empty note removes the key
 * rather than storing '', so "has a note" is a plain truthiness check. An
 * unchanged note writes nothing, so reopening a note and leaving it does not
 * dirty the row for sync.
 */
export async function setInstanceNote(id: string, note: string): Promise<void> {
  const instance = await requireInstance(id)
  const next = note.trim()
  if (next === (instance.note ?? '')) return
  // Dexie deletes a property that an update sets to undefined.
  await db.instances.update(id, touched({ note: next === '' ? undefined : next }))
}

export async function deleteInstance(id: string): Promise<void> {
  await requireInstance(id)
  await db.instances.update(id, touched({ deletedAt: now() }))
}
