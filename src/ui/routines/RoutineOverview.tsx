import { X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useUi } from '@/app/store'
import { usePersistentChoice } from '@/app/usePersistentChoice'
import { useInstancesByRoutine } from '@/app/useRoutineData'
import * as repo from '@/data/repo'
import { record } from '@/data/history'
import { COPY_PARTS, buildClaudeInstructions, type CopyPart } from '@/data/claudeInstructions'
import { RoutineFileError, parseRoutineFile } from '@/data/routineFile'
import { formatRoutineText } from '@/data/routineText'
import {
  ROUTINE_SORTS, ROUTINE_SORT_LABELS, isRoutineSort,
} from '@/domain/routineSort'
import { SEASON_LABELS, currentSeason, groupRoutinesBySeason } from '@/domain/season'
import type { Instance, Routine, Template } from '@/domain/types'
import { ICON_CATEGORIES } from '@/ui/icons/icons'
import { PasteRoutineDialog } from './PasteRoutineDialog'
import { RoutineTile } from './RoutineTile'
import './routines.css'

const NONE: Instance[] = []

const COPY_LABELS: Record<CopyPart, string> = { rules: 'Rules', routine: 'Routine', both: 'Both' }
const COPIED: Record<CopyPart, string> = { rules: 'rules', routine: 'routine', both: 'rules and routine' }

export type RoutineOverviewProps = {
  routines: Routine[]
  activeId: string
  templates: Template[]
  onClose: () => void
  onNew: () => void
}

/**
 * Full-screen picker: every routine as a tile showing its own week. Choosing one
 * activates it and closes, which is why the overlay is the only way in and out —
 * there is no state here worth keeping between openings.
 */
export function RoutineOverview({ routines, activeId, templates, onClose, onNew }: RoutineOverviewProps) {
  const instancesByRoutine = useInstancesByRoutine()
  const templatesById = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates])
  const [sort, setSort] = usePersistentChoice('calendizer:routineSort', 'newest', isRoutineSort)
  const groups = useMemo(() => groupRoutinesBySeason(routines, sort), [routines, sort])
  const season = currentSeason()
  const showToast = useUi((s) => s.showToast)
  const [pasting, setPasting] = useState(false)

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  // Import lives here rather than in a routine's own settings: it makes a
  // routine, so it belongs with the other routines.
  const fileInput = useRef<HTMLInputElement>(null)
  async function importFile(file: File) {
    try {
      const parsed = parseRoutineFile(await file.text())
      const result = await record('Import routine', () => repo.importRoutineFile(parsed))
      const activities = result.added > 0
        ? `${result.added} new activit${result.added === 1 ? 'y' : 'ies'}`
        : 'no new activities'
      showToast(`Imported ${result.routine.name} — ${result.placements} placements, ${activities}`)
      onClose()
    } catch (e) {
      showToast(e instanceof RoutineFileError ? e.message : 'That routine could not be imported.')
    }
  }

  // Hands a Claude chat the format, the week as it stands, or both, so the plan
  // it settles on can come back through Paste from Claude.
  async function copyForClaude(copyPart: CopyPart) {
    const routine = routines.find((r) => r.id === activeId)
    const live = templates.filter((t) => t.deletedAt === null)
    const current = routine ? formatRoutineText(routine, live, instancesByRoutine.get(activeId) ?? NONE) : ''
    const activities = live.filter((t) => !t.archived).map((t) => t.name)
    const playbooks = live
      .filter((t) => !t.archived && t.playbook)
      .map((t) => ({ name: t.name, text: t.playbook! }))
    try {
      const icons = ICON_CATEGORIES.flatMap((c) => c.icons)
      await navigator.clipboard.writeText(buildClaudeInstructions({ activities, current, icons, playbooks }, copyPart))
      showToast(`Copied ${COPIED[copyPart]} — paste it into Claude`)
    } catch {
      showToast("Couldn't copy to the clipboard")
    }
  }

  async function activate(routineId: string) {
    if (routineId !== activeId) await repo.setActiveRoutine(routineId)
    onClose()
  }

  return (
    <div className="routine-overview" onPointerDown={onClose}>
      <div
        className="routine-overview__panel"
        role="dialog"
        aria-label="Routines"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <header className="routine-overview__head">
          <h2>Routines</h2>

          <div className="routine-overview__actions">
            <button type="button" onClick={() => fileInput.current?.click()}>Import</button>
            {/* One labelled group: each button copies its own part, so there is
                no separate mode to set first. */}
            <div className="routine-overview__copy" role="group" aria-labelledby="copy-for-claude">
              <span id="copy-for-claude" className="routine-overview__copy-label">Copy for Claude</span>
              <div className="routine-overview__segmented">
                {COPY_PARTS.map((part) => (
                  <button
                    key={part}
                    type="button"
                    className="routine-overview__segment"
                    onClick={() => void copyForClaude(part)}
                  >
                    {COPY_LABELS[part]}
                  </button>
                ))}
              </div>
            </div>
            <button type="button" onClick={() => setPasting(true)}>Paste from Claude</button>
          </div>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            aria-label="Import routine"
            className="routine-overview__file"
            onChange={(event) => {
              const picked = event.target.files?.[0]
              // Cleared so picking the same file twice fires change both times.
              event.target.value = ''
              if (picked) void importFile(picked)
            }}
          />
          <button type="button" className="routine-overview__close" aria-label="Close routines" data-tip="Close" onClick={onClose}>
            <X size={16} />
          </button>
        </header>

        {/* Its own row, apart from the actions: it arranges the tiles below
            rather than doing anything. The phone moves it under the tiles. */}
        <div className="routine-overview__sort-bar">
          <span className="routine-overview__sort-label" id="sort-routines">Sort</span>
          <div className="routine-overview__segmented" role="group" aria-labelledby="sort-routines">
            {ROUTINE_SORTS.map((mode) => (
              <button
                key={mode}
                type="button"
                className="routine-overview__segment"
                aria-pressed={sort === mode}
                onClick={() => setSort(mode)}
              >
                {ROUTINE_SORT_LABELS[mode]}
              </button>
            ))}
          </div>
        </div>

        {/* Inside the panel, whose stopPropagation keeps the overview open
            while the dialog's own backdrop closes only the dialog. */}
        {pasting && (
          <PasteRoutineDialog templates={templates} onClose={() => setPasting(false)} onCreated={onClose} />
        )}

        {/* Both sections are always drawn, empty or not — they are the shape of
            the screen, not a summary of what happens to exist. */}
        {groups.map((group) => (
          <section key={group.season} className="routine-overview__season">
            <h3>{SEASON_LABELS[group.season]}</h3>
            {group.routines.length === 0 && group.season !== season ? (
              <p className="routine-overview__empty">
                No {SEASON_LABELS[group.season].toLowerCase()} routines yet.
              </p>
            ) : (
              <div className="routine-overview__grid">
                {group.routines.map((routine) => (
                  <RoutineTile
                    key={routine.id}
                    routine={routine}
                    instances={instancesByRoutine.get(routine.id) ?? NONE}
                    templatesById={templatesById}
                    active={routine.id === activeId}
                    canDelete={routines.length > 1}
                    onPick={(routineId) => void activate(routineId)}
                  />
                ))}
                {/* Only under the season you are actually in: a new routine
                    belongs to now, and an invitation to start a winter week in
                    July is an invitation to file it wrong. */}
                {group.season === season && (
                  <button
                    type="button"
                    className="routine-tile routine-tile--new"
                    aria-label={`New ${SEASON_LABELS[group.season].toLowerCase()} routine`}
                    onClick={onNew}
                  >
                    <span aria-hidden>+</span>
                  </button>
                )}
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  )
}
