import { useEffect, useState } from 'react'
import { seedIfEmpty } from '@/data/seed'
import { localNow } from '@/domain/now'
import type { Instance, Routine, Template } from '@/domain/types'
import { PlannerDnd } from '@/ui/dnd/PlannerDnd'
import { SelectionBadge } from '@/ui/grid/SelectionBadge'
import { WeekGrid } from '@/ui/grid/WeekGrid'
import { InstancePopover } from '@/ui/instance/InstancePopover'
import { NewTemplateDialog, TemplateEditor } from '@/ui/palette/TemplateEditor'
import { TemplatePalette } from '@/ui/palette/TemplatePalette'
import { PhoneWeek } from '@/ui/phone/PhoneWeek'
import { RoutineSettings } from '@/ui/routines/RoutineSettings'
import { RoutineSwitcher } from '@/ui/routines/RoutineSwitcher'
import { useUi } from './store'
import { usePhoneLayout } from './useMediaQuery'
import { usePersistentToggle } from './usePersistentToggle'
import { useRoutineData } from './useRoutineData'

function Overlays({
  routine, templates, instances,
}: { routine: Routine; templates: Template[]; instances: Instance[] }) {
  const editing = useUi((s) => s.editing)
  const close = useUi((s) => s.close)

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
    // Attach on the next tick so the click that opened the panel does not
    // immediately close it.
    const id = setTimeout(() => document.addEventListener('pointerdown', onDown), 0)
    return () => { clearTimeout(id); document.removeEventListener('pointerdown', onDown) }
  }, [editing.kind, close])

  if (editing.kind === 'instance') {
    const instance = instances.find((i) => i.id === editing.instanceId)
    const template = instance && templates.find((t) => t.id === instance.templateId)
    if (!instance || !template) return null
    return <InstancePopover key={instance.id} instance={instance} template={template} onClose={close} />
  }

  if (editing.kind === 'template') {
    const template = templates.find((t) => t.id === editing.templateId)
    // Keyed on the id so switching template→template remounts with fresh local
    // state instead of keeping the previous template's name/icon/colour/duration.
    return template
      ? <TemplateEditor key={template.id} template={template} iconStyle={routine.iconStyle} onClose={close} />
      : null
  }

  if (editing.kind === 'new-template') return <NewTemplateDialog iconStyle={routine.iconStyle} onClose={close} />
  if (editing.kind === 'routine-settings') return <RoutineSettings routine={routine} onClose={close} />

  return null
}

export function App() {
  const [ready, setReady] = useState(false)
  const { routine, routines, templates, instances, loading } = useRoutineData()
  const open = useUi((s) => s.open)
  const editing = useUi((s) => s.editing)
  const selection = useUi((s) => s.selection)
  const draggingId = useUi((s) => s.draggingId)
  const toggleSelect = useUi((s) => s.toggleSelect)
  const clearSelection = useUi((s) => s.clearSelection)
  const phone = usePhoneLayout()
  const [halfHourLines, setHalfHourLines] = usePersistentToggle('calendizer:halfHourLines', true)

  const editingInstanceId = editing.kind === 'instance' ? editing.instanceId : undefined
  const editingTemplateId = editing.kind === 'template' ? editing.templateId : undefined
  // The rest of a group follows a drag only when the grabbed block is part of it.
  const movingIds =
    draggingId && selection.length > 1 && selection.includes(draggingId)
      ? selection.filter((id) => id !== draggingId)
      : []

  useEffect(() => {
    seedIfEmpty().then(() => setReady(true))
  }, [])

  // Escape drops a group selection.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') clearSelection()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [clearSelection])

  if (!ready || loading || !routine) return <p style={{ padding: 16 }}>Loading…</p>

  if (phone) {
    return (
      <>
        <PhoneWeek
          routine={routine}
          templates={templates}
          instances={instances}
          initialWeekday={localNow(routine.timezone).weekday}
          onSelectInstance={(instanceId) => open({ kind: 'instance', instanceId })}
        />
        <Overlays routine={routine} templates={templates} instances={instances} />
      </>
    )
  }

  return (
    <PlannerDnd routineId={routine.id}>
      <main style={{ display: 'flex', flexDirection: 'column', height: '100vh', padding: 16 }}>
        <RoutineSwitcher
          routines={routines}
          active={routine}
          onOpenSettings={() => open({ kind: 'routine-settings' })}
        >
          <button
            type="button"
            className="routine-bar__toggle"
            aria-pressed={halfHourLines}
            onClick={() => setHalfHourLines(!halfHourLines)}
          >
            30-min lines
          </button>
        </RoutineSwitcher>
        {/* The bar stays put; the palette and the grid each scroll on their own. */}
        <div style={{ display: 'flex', gap: 16, alignItems: 'stretch', flex: 1, minHeight: 0 }}>
          <div style={{ flex: 'none', overflowY: 'auto' }}>
            <TemplatePalette
              templates={templates}
              instances={instances}
              editingTemplateId={editingTemplateId}
              onEdit={(templateId) => open({ kind: 'template', templateId })}
              onNew={() => open({ kind: 'new-template' })}
            />
          </div>
          <div style={{ flex: 1, minWidth: 0, overflow: 'auto' }}>
            <WeekGrid
              routine={routine}
              templates={templates}
              instances={instances}
              showHalfHourLines={halfHourLines}
              editingInstanceId={editingInstanceId}
              selection={selection}
              movingIds={movingIds}
              onSelectInstance={(instanceId) => open({ kind: 'instance', instanceId })}
              onToggleSelectInstance={toggleSelect}
            />
          </div>
        </div>
        <SelectionBadge count={selection.length} onClear={clearSelection} />
      </main>
      <Overlays routine={routine} templates={templates} instances={instances} />
    </PlannerDnd>
  )
}
