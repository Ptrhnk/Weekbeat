import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight, Redo2, Settings, Undo2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { db } from '@/data/db'
import * as repo from '@/data/repo'
import { record } from '@/data/history'
import { seedEnabled, seedIfEmpty } from '@/data/seed'
import { dayBounds } from '@/domain/collision'
import { deviceTimezone, localNow } from '@/domain/now'
import { groupRoutinesBySeason } from '@/domain/season'
import { instancesInRange } from '@/domain/selection'
import { SLOT } from '@/domain/time'
import type { Instance, Min, Routine, Template, Weekday } from '@/domain/types'
import { BatchInstancePanel } from '@/ui/instance/BatchInstancePanel'
import { Toast } from '@/ui/common/Toast'
import { useModifierKey, MODIFIER_LABEL } from '@/ui/common/useModifierKey'
import { PlannerDnd } from '@/ui/dnd/PlannerDnd'
import { SelectionBadge } from '@/ui/grid/SelectionBadge'
import { WeekGrid } from '@/ui/grid/WeekGrid'
import { useLasso } from '@/ui/grid/useLasso'
import { InstancePopover } from '@/ui/instance/InstancePopover'
import { ActivityEditor } from '@/ui/palette/ActivityEditor'
import { NewTemplateDialog, TemplateEditor } from '@/ui/palette/TemplateEditor'
import { TemplatePalette } from '@/ui/palette/TemplatePalette'
import {
  MAX_PALETTE_WIDTH, MIN_PALETTE_WIDTH, usePaletteWidth,
} from '@/ui/palette/usePaletteWidth'
import { PhoneBar } from '@/ui/phone/PhoneBar'
import { PhoneInstanceSheet } from '@/ui/phone/PhoneInstanceSheet'
import { PhoneWeek } from '@/ui/phone/PhoneWeek'
import { SlotPopover } from '@/ui/suggester/SlotPopover'
import { FirstRoutine } from '@/ui/routines/FirstRoutine'
import { NewRoutineDialog } from '@/ui/routines/NewRoutineDialog'
import { RoutineOverview } from '@/ui/routines/RoutineOverview'
import { RoutineSettings } from '@/ui/routines/RoutineSettings'
import { AboutDialog } from '@/ui/about/AboutDialog'
import { RoutineSwitcher } from '@/ui/routines/RoutineSwitcher'
import { ClaimDialog } from '@/ui/sync/ClaimDialog'
import { SyncControl } from '@/ui/sync/SyncControl'
import { useHistory } from './useHistory'
import { useSync } from './useSync'
import { setEditingTransition, useUi } from './store'
import { usePhoneLayout } from './useMediaQuery'
import { usePersistentToggle } from './usePersistentToggle'
import { fadeNextClose, panelTransition } from '@/ui/motion/panelMorph'
import { ModalBackdrop } from '@/ui/instance/ModalBackdrop'
import { noteOrigins } from '@/ui/motion/useBoardGlide'
import { landed } from '@/ui/dnd/dragMath'
import { CLOSE } from '@/ui/motion/spring'

// Every open and close, from any caller, morphs the panel out of its block and
// back (or applies at once where motion is off).
setEditingTransition(panelTransition)
import { useRoutineData } from './useRoutineData'

function Overlays({
  routine, routines, templates, instances, zebra, onZebraChange, phone,
}: {
  routine: Routine; routines: Routine[]; templates: Template[]; instances: Instance[]
  zebra: boolean; onZebraChange: (value: boolean) => void
  /** Phone layout: the instance editor is a bottom sheet with steppers, not a popover. */
  phone?: boolean
}) {
  const editing = useUi((s) => s.editing)
  const close = useUi((s) => s.close)
  const open = useUi((s) => s.open)
  const selection = useUi((s) => s.selection)
  const clearSelection = useUi((s) => s.clearSelection)

  // Click-away closes the instance panel. A pointerdown on another card/block
  // ([data-editable]) is left alone: its own onClick switches the editor to it.
  // The template panel closes itself via its backdrop, so it can route through
  // its deferred duration prompt — hence the instance-only guard here.
  useEffect(() => {
    if (editing.kind !== 'instance') return
    function onDown(event: PointerEvent) {
      const el = event.target as HTMLElement
      if (el.closest('[data-editable]')) return
      close()
    }
    // Listen straight away: the panel opens on a click, so the press that
    // opened it is already over. Deferring to the next tick lost a quick
    // click-away whenever a busy page ran that timer late.
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [editing.kind, close])

  if (editing.kind === 'instance') {
    const instance = instances.find((i) => i.id === editing.instanceId)
    const template = instance && templates.find((t) => t.id === instance.templateId)
    if (!instance || !template) return null
    if (phone) {
      return (
        <PhoneInstanceSheet
          key={instance.id}
          instance={instance}
          template={template}
          onClose={close}
          onEditTemplate={() => open({ kind: 'template', templateId: template.id })}
        />
      )
    }
    return (
      <InstancePopover
        key={instance.id}
        instance={instance}
        template={template}
        onClose={close}
        routineId={routine.id}
      />
    )
  }

  if (editing.kind === 'template') {
    const template = templates.find((t) => t.id === editing.templateId)
    // Keyed on the id so switching template→template remounts with fresh local
    // state instead of keeping the previous template's name/icon/colour/duration.
    if (!template) return null
    // Desktop: the modal with a preview beside the settings. The phone keeps the
    // compact floating editor; the two-column modal does not fit its width.
    return phone
      ? <TemplateEditor key={template.id} template={template} routineId={routine.id} onClose={close} />
      : <ActivityEditor key={template.id} template={template} routineId={routine.id} onClose={close} />
  }

  if (editing.kind === 'batch') {
    if (selection.length === 0) return null
    return <BatchInstancePanel instanceIds={selection} onClose={close} onClear={clearSelection} />
  }

  if (editing.kind === 'slot') {
    // The phone runs its own sheet from inside PhoneWeek, which owns the tapped
    // slot; this branch is the desktop popover only.
    if (phone) return null
    const at = { weekday: editing.weekday, startMin: editing.startMin }
    return (
      <SlotPopover
        routine={routine}
        weekday={editing.weekday as Weekday}
        startMin={editing.startMin as Min}
        templates={templates}
        instances={instances}
        onClose={close}
        onCreate={(name) => open({ kind: 'new-template', at, name })}
      />
    )
  }

  if (editing.kind === 'new-template') {
    return <NewTemplateDialog routineId={routine.id} at={editing.at} name={editing.name} onClose={close} />
  }
  if (editing.kind === 'new-routine') {
    return <NewRoutineDialog onClose={close} />
  }
  if (editing.kind === 'routine-overview') {
    return (
      <RoutineOverview
        routines={routines}
        activeId={routine.id}
        templates={templates}
        onClose={close}
        onNew={() => open({ kind: 'new-routine' })}
      />
    )
  }
  if (editing.kind === 'about') {
    return <AboutDialog onClose={close} tab={editing.tab} />
  }
  if (editing.kind === 'routine-settings') {
    return (
      <RoutineSettings
        routine={routine}
        canDelete={routines.length > 1}
        zebra={zebra}
        onZebraChange={onZebraChange}
        onClose={close}
        onNew={() => open({ kind: 'new-routine' })}
        onDelete={async () => { await record('Delete routine', () => repo.deleteRoutine(routine.id)); close() }}
      />
    )
  }

  return null
}

/** Desktop only: behind the centred session panel and the activity settings. */
function PanelBackdrop() {
  const on = useUi((s) => s.panelModal || s.editing.kind === 'template')
  return <ModalBackdrop on={on} />
}

export function App() {
  const [ready, setReady] = useState(false)
  const { routine, routines, templates, instances, loading } = useRoutineData()
  const open = useUi((s) => s.open)
  const editing = useUi((s) => s.editing)
  const selection = useUi((s) => s.selection)
  const anchorId = useUi((s) => s.anchorId)
  const dragShift = useUi((s) => s.dragShift)
  const setDragShift = useUi((s) => s.setDragShift)
  const setSelection = useUi((s) => s.setSelection)
  const setAnchor = useUi((s) => s.setAnchor)
  const clearSelection = useUi((s) => s.clearSelection)
  const close = useUi((s) => s.close)
  const pendingPlacement = useUi((s) => s.pendingPlacement)
  const setPendingPlacement = useUi((s) => s.setPendingPlacement)
  // Cmd/Ctrl arms the grid for creating: cursor and slot hover change with it.
  const creating = useModifierKey()
  const phone = usePhoneLayout()
  const [zebra, setZebra] = usePersistentToggle('calendizer:zebraHours', true)
  const [paletteCollapsed, setPaletteCollapsed] = usePersistentToggle('calendizer:paletteCollapsed', false)
  // A step past the rail: no column at all, only the seam to bring it back.
  // Separate from the rail toggle, so showing it again returns to the rail.
  const [paletteHidden, setPaletteHidden] = usePersistentToggle('calendizer:paletteHidden', false)
  const paletteResize = usePaletteWidth()
  // Same order the overview lists, so the arrows walk what the tiles show.
  const orderedRoutines = useMemo(
    () => groupRoutinesBySeason(routines, 'newest').flatMap((g) => g.routines),
    [routines],
  )

  // Routines follow the device's zone, including ones made elsewhere or synced in
  // from another device, so the calendar feed and widget match the app's clock.
  // A no-op once every routine already matches.
  useEffect(() => {
    if (routines.some((r) => r.deletedAt === null && r.timezone !== deviceTimezone())) {
      void repo.followDeviceTimezone(deviceTimezone())
    }
  }, [routines])

  // A dropped move keeps drawing itself until the rows it wrote come back
  // through the live query. Checking the positions rather than counting
  // updates: the query can emit either side of the write's own promise, and a
  // shift retired on the wrong emission is one applied twice.
  useEffect(() => {
    if (dragShift?.settling && landed(dragShift, instances)) setDragShift(null)
  }, [instances, dragShift, setDragShift])

  const editingInstanceId = editing.kind === 'instance' ? editing.instanceId : undefined
  const editingTemplateId = editing.kind === 'template' ? editing.templateId : undefined
  // Plain click opens the editor and drops the anchor here. Cmd/Ctrl-click adds to
  // the group, seeding it from whatever is already selected or being edited so the
  // current item joins the next. Shift-click selects the range from the anchor.
  const selectInstance = (id: string) => open({ kind: 'instance', instanceId: id }, { anchor: id })
  const additiveSelectInstance = (id: string) => {
    const base = selection.length > 0
      ? selection
      : editing.kind === 'instance' ? [editing.instanceId] : []
    setSelection(base.includes(id) ? base.filter((x) => x !== id) : [...base, id])
    setAnchor(id)
    close()
  }
  const rangeSelectInstance = (id: string) => {
    const anchor = anchorId ?? (editing.kind === 'instance' ? editing.instanceId : null)
    setSelection(instancesInRange(instances, anchor, id))
    if (anchor) setAnchor(anchor)
    close()
  }
  // Empty-slot click: the first click just dismisses whatever's open/selected;
  // a clean click on a placeable slot opens the New Activity modal aimed at it.
  // State is snapshotted at press time (below) because the instance panel's own
  // click-away fires on the same press and would otherwise clear it before pointerup.
  const emptyPress = useRef<{ hadEditor: boolean; hadSelection: boolean }>({ hadEditor: false, hadSelection: false })
  const lasso = useLasso(
    (ids) => { setSelection(ids); setAnchor(null) },
    (slot, withModifier) => {
      const { hadEditor, hadSelection } = emptyPress.current
      if (hadSelection) { clearSelection(); return }
      if (hadEditor) { close(); return }
      if (!slot) return
      // A bare click asks "what goes here?" — the suggester answers it with the
      // activities usually done around then, and takes a name it has never seen
      // to the New Activity dialog. ⌘/Ctrl skips straight to that dialog, for
      // when the answer is known to be something new.
      if (!withModifier) {
        open({ kind: 'slot', ...slot })
        return
      }
      open({ kind: 'new-template', at: slot })
      setPendingPlacement({ ...slot, durationMin: 60 }) // 60 = the modal's default
    },
  )

  useEffect(() => {
    // Production starts empty: the fixture is a dev/test convenience, not
    // something to hand a new account.
    if (!seedEnabled) { setReady(true); return }
    seedIfEmpty().then(() => setReady(true))
  }, [])

  // Undo/redo: Cmd/Ctrl+Z, with Shift (or Cmd/Ctrl+Y) to redo.
  const history = useHistory()
  // Log entries mark which activities have a log, and an edit to one wakes the sync.
  const logEntries = useLiveQuery(() => db.logEntries.toArray(), [], [])
  const loggedTemplateIds = useMemo(
    () => new Set(logEntries.filter((e) => e.deletedAt === null).map((e) => e.templateId)),
    [logEntries],
  )

  // Opt-in Supabase sync (same change signal drives the debounced push).
  const syncState = useSync([instances, templates, routines, logEntries])

  // Keyboard control of the selected instance(s): the shift-selected group if
  // there is one, otherwise the single instance whose editor is open. Backspace/
  // Delete removes them; arrows move ±30m (up/down) or ±1 day (left/right). State
  // is read fresh from the store on each keypress, so one stable listener never
  // acts on a stale selection.
  useEffect(() => {
    const ARROWS: Record<string, [number, number]> = {
      ArrowUp: [0, -SLOT], ArrowDown: [0, SLOT], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
    }
    async function onKey(event: KeyboardEvent) {
      const ui = useUi.getState()
      // Escape closes any open panel/modal (New Activity → cancel, no creation) and
      // drops the selection. Blur first so an edit panel still commits its rename.
      if (event.key === 'Escape') {
        (document.activeElement as HTMLElement | null)?.blur()
        ui.clearSelection()
        ui.close()
        return
      }

      // Never hijack typing in a field.
      const el = document.activeElement as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return
      // A full-screen panel hides the week: moving or copying a block there
      // would be blind, and the keys are wanted for selecting the panel's text.
      if (ui.panelModal) return

      const ids = ui.selection.length > 0
        ? ui.selection
        : ui.editing.kind === 'instance' ? [ui.editing.instanceId] : []
      if (ids.length === 0) return

      if (event.key === 'Backspace' || event.key === 'Delete') {
        event.preventDefault()
        await record('Delete', () => Promise.all(ids.map((id) => repo.deleteInstance(id))))
        ui.clearSelection()
        if (ui.editing.kind === 'instance' && ids.includes(ui.editing.instanceId)) {
          // The block is leaving the board: the panel fades where it is.
          fadeNextClose()
          ui.close()
        }
        return
      }

      // Cmd/Ctrl+D duplicates the selection onto the next day and focuses the
      // copies, so pressing it again walks the copy across the week.
      if ((event.metaKey || event.ctrlKey) && (event.key === 'd' || event.key === 'D')) {
        event.preventDefault()
        try {
          // The copies glide out of the blocks they copy.
          noteOrigins(ids)
          const copies = await record('Copy', () => repo.copyInstances(ids, 1, 0))
          if (copies.length === 1) {
            ui.open({ kind: 'instance', instanceId: copies[0]! }, { anchor: copies[0]! })
          } else if (copies.length > 1) {
            ui.setSelection(copies)
            ui.setAnchor(copies[0]!)
            ui.close()
          }
        } catch {
          // e.g. the selection is already on Sunday; nothing to copy onto.
        }
        return
      }

      const delta = ARROWS[event.key]
      if (delta) {
        event.preventDefault()
        try {
          await record('Move', () => repo.moveInstances(ids, delta[0], delta[1]))
        } catch {
          // Rejected by the day's bounds; leave the instance(s) where they are.
        }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  // While the New Activity sketch is up, arrows drive it — even with the name field
  // focused (we preventDefault). Plain: move (up/down ±30m, left/right ±1 day).
  // Shift + up/down: resize the duration ±30m from the bottom edge. All kept inside
  // the day's bounds. Create places at wherever the sketch ended up.
  useEffect(() => {
    if (!routine) return
    const ARROWS: Record<string, [number, number]> = {
      ArrowUp: [0, -SLOT], ArrowDown: [0, SLOT], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
    }
    function onKey(event: KeyboardEvent) {
      const ui = useUi.getState()
      const pending = ui.pendingPlacement
      if (!pending) return
      // The suggester draws the same sketch, but there the arrows belong to its
      // list. Only the New Activity dialog lets them move the slot.
      if (ui.editing.kind === 'slot') return

      // Shift + up/down resizes the sketch from its bottom edge; the start stays put.
      if (event.shiftKey) {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
        event.preventDefault()
        const grow = event.key === 'ArrowDown' ? SLOT : -SLOT
        const b = dayBounds(routine!, pending.weekday as Weekday)
        const durationMin = Math.min(Math.max(SLOT, pending.durationMin + grow), b.end - pending.startMin)
        ui.setPendingPlacement({ ...pending, durationMin })
        return
      }

      // Plain arrows move the sketch: up/down ±30m, left/right ±1 day.
      const delta = ARROWS[event.key]
      if (!delta) return
      event.preventDefault()
      const weekday = Math.min(Math.max(pending.weekday + delta[0], 0), 6) as Weekday
      const b = dayBounds(routine!, weekday)
      const startMin = Math.min(Math.max(pending.startMin + delta[1], b.start), b.end - SLOT)
      ui.setPendingPlacement({ weekday, startMin, durationMin: pending.durationMin })
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [routine])

  if (!ready || loading) return <p style={{ padding: 16 }}>Loading…</p>
  // Nothing to plan against yet — a fresh account, or every routine deleted.
  if (!routine) return <FirstRoutine sync={syncState} />

  if (phone) {
    return (
      <>
        <PhoneBar
          routine={routine}
          sync={syncState}
          onOpenRoutines={() => open({ kind: 'routine-overview' })}
          onOpenSettings={() => open({ kind: 'routine-settings' })}
          onOpenAbout={() => open({ kind: 'about' })}
        />
        <PhoneWeek
          routine={routine}
          templates={templates}
          instances={instances}
          initialWeekday={localNow(deviceTimezone()).weekday}
          onSelectInstance={(instanceId) => open({ kind: 'instance', instanceId })}
        />
        <Overlays routine={routine} routines={routines} templates={templates} instances={instances}
        zebra={zebra} onZebraChange={setZebra} phone />
        {syncState.pendingClaim && (
          <ClaimDialog
            claim={syncState.pendingClaim}
            onResolve={(keep) => void syncState.resolveClaim(keep)}
          />
        )}
        <Toast />
      </>
    )
  }

  return (
    <PlannerDnd routineId={routine.id}>
      {/* Even 12px gutter on every side (matches the routine-bar → table gap).
          The bottom one is out here, not inside the week's scroll, so the
          week's framed box keeps its rounded corners in view. */}
      <main className="planner" style={{ display: 'flex', flexDirection: 'column', height: '100vh', padding: 12 }}>
        <RoutineSwitcher
          active={routine}
          ordered={orderedRoutines}
          onOpenOverview={() => open({ kind: 'routine-overview' })}
          onOpenAbout={() => open({ kind: 'about' })}
        >
          <SyncControl state={syncState} />
        </RoutineSwitcher>
        {/* The bar stays put; the palette and the grid each scroll on their own. */}
        <div
          style={{
            display: 'flex', gap: 3, alignItems: 'stretch', flex: 1, minHeight: 0,
            // A custom property, not an inline width: the wrapper's rail and
            // hidden states have to keep winning over it.
            ['--palette-width' as string]: `${paletteResize.width}px`,
          }}
        >
          {/* Always mounted, so the column animates between full, rail and
              hidden (palette.css). Inert while hidden: out of sight, out of reach. */}
          <div
            className={`palette-wrap${paletteResize.resizing ? ' palette-wrap--resizing' : ''}`}
            data-state={paletteHidden ? 'hidden' : paletteCollapsed ? 'collapsed' : 'full'}
            inert={paletteHidden || undefined}
            style={{
              ['--spring-close' as string]: CLOSE.curve,
              ['--d-spring-close' as string]: `${CLOSE.ms}ms`,
            }}
          >
            <TemplatePalette
              templates={templates}
              instances={instances}
              routineId={routine.id}
              collapsed={paletteCollapsed || paletteHidden}
              hidden={paletteHidden}
              editingTemplateId={editingTemplateId}
              onEdit={(templateId) => open({ kind: 'template', templateId })}
              onNew={() => open({ kind: 'new-template' })}
            />
          </div>
          {/* The seam between the list and the grid does two jobs: drag it to
              resize, or press its carets to step the list down to a rail and
              then out of sight, and back. The carets stop their own pointerdown
              so pressing one never starts a drag. */}
          <div className={`palette-seam${paletteResize.resizing ? ' palette-seam--dragging' : ''}`}>
            {!paletteCollapsed && !paletteHidden && (
              <div
                className="palette-seam__grip"
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize activity list"
                aria-valuenow={paletteResize.width}
                aria-valuemin={MIN_PALETTE_WIDTH}
                aria-valuemax={MAX_PALETTE_WIDTH}
                tabIndex={0}
                onPointerDown={paletteResize.onPointerDown}
                onKeyDown={paletteResize.onKeyDown}
                onDoubleClick={paletteResize.reset}
              />
            )}
            <div className="palette-seam__carets" onPointerDown={(e) => e.stopPropagation()}>
              {paletteHidden ? (
                <button
                  type="button" className="palette-seam__caret"
                  aria-label="show activity list" data-tip="Show activities"
                  onClick={() => setPaletteHidden(false)}
                >
                  <ChevronRight size={16} />
                </button>
              ) : paletteCollapsed ? (
                <>
                  <button
                    type="button" className="palette-seam__caret"
                    aria-label="expand activity list" data-tip="Expand activities"
                    onClick={() => setPaletteCollapsed(false)}
                  >
                    <ChevronRight size={16} />
                  </button>
                  <button
                    type="button" className="palette-seam__caret"
                    aria-label="hide activity list" data-tip="Hide activities"
                    onClick={() => setPaletteHidden(true)}
                  >
                    <ChevronLeft size={16} />
                  </button>
                </>
              ) : (
                <button
                  type="button" className="palette-seam__caret"
                  aria-label="collapse activity list" data-tip="Collapse activities"
                  onClick={() => setPaletteCollapsed(true)}
                >
                  <ChevronLeft size={16} />
                </button>
              )}
            </div>
          </div>
          <div
            // The frame (border, rounded corners) is on this scroll box, not on
            // the table inside it, so the corners stay put while the week scrolls.
            className="week-scroll"
            // A block's larger view or activity settings hold this still and take its wheel.
            data-week-scroll
            onPointerDownCapture={() => {
              const ui = useUi.getState()
              emptyPress.current = { hadEditor: ui.editing.kind !== 'none', hadSelection: ui.selection.length > 0 }
            }}
            onPointerDown={lasso.onPointerDown}
          >
            <WeekGrid
              routine={routine}
              templates={templates}
              instances={instances}
              zebra={zebra}
              creating={creating}
              editingInstanceId={editingInstanceId}
              pulseTemplateId={editingTemplateId}
              pendingPlacement={pendingPlacement}
              selection={selection}
              dragShift={dragShift}
              onSelectInstance={selectInstance}
              onAdditiveSelectInstance={additiveSelectInstance}
              onRangeSelectInstance={rangeSelectInstance}
              loggedTemplateIds={loggedTemplateIds}
              corner={
                // Pressing them must not start a lasso on the grid underneath.
                <div className="history-buttons" onPointerDown={(e) => e.stopPropagation()}>
                  <button
                    type="button" aria-label="Undo"
                    data-tip={`Undo${history.undoLabel ? ` ${history.undoLabel.toLowerCase()}` : ''} (${MODIFIER_LABEL}Z)`}
                    disabled={!history.canUndo} onClick={history.undo}
                  >
                    <Undo2 size={15} />
                  </button>
                  <button
                    type="button" aria-label="Redo"
                    data-tip={`Redo${history.redoLabel ? ` ${history.redoLabel.toLowerCase()}` : ''} (${MODIFIER_LABEL}⇧Z)`}
                    disabled={!history.canRedo} onClick={history.redo}
                  >
                    <Redo2 size={15} />
                  </button>
                </div>
              }
            />
          </div>
        </div>
        <SelectionBadge
          count={selection.length}
          onClear={clearSelection}
          onEdit={() => open({ kind: 'batch' })}
          onDelete={async () => {
            await record('Delete', () => Promise.all(selection.map((id) => repo.deleteInstance(id))))
            clearSelection()
          }}
        />
      </main>
      {/* Out of the bar: settings are reached from here rather than competing
          with the routine controls for a single row. */}
      <button
        type="button"
        className="settings-fab"
        aria-label="Routine settings"
        data-tip="Routine settings"
        onClick={() => open({ kind: 'routine-settings' })}
      >
        <Settings size={17} />
      </button>
      {lasso.marquee}
      <Overlays routine={routine} routines={routines} templates={templates} instances={instances}
        zebra={zebra} onZebraChange={setZebra} />
      <PanelBackdrop />
      {syncState.pendingClaim && (
        <ClaimDialog
          claim={syncState.pendingClaim}
          onResolve={(keep) => void syncState.resolveClaim(keep)}
        />
      )}
      <Toast />
    </PlannerDnd>
  )
}
