import { useEffect, useState } from 'react'
import { seedIfEmpty } from '@/data/seed'
import { localNow } from '@/domain/now'
import type { Instance, Routine, Template } from '@/domain/types'
import { PlannerDnd } from '@/ui/dnd/PlannerDnd'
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

  if (editing.kind === 'instance') {
    const instance = instances.find((i) => i.id === editing.instanceId)
    const template = instance && templates.find((t) => t.id === instance.templateId)
    if (!instance || !template) return null
    return <InstancePopover instance={instance} template={template} onClose={close} />
  }

  if (editing.kind === 'template') {
    const template = templates.find((t) => t.id === editing.templateId)
    return template ? <TemplateEditor template={template} onClose={close} /> : null
  }

  if (editing.kind === 'new-template') return <NewTemplateDialog onClose={close} />
  if (editing.kind === 'routine-settings') return <RoutineSettings routine={routine} onClose={close} />

  return null
}

export function App() {
  const [ready, setReady] = useState(false)
  const { routine, routines, templates, instances, loading } = useRoutineData()
  const open = useUi((s) => s.open)
  const phone = usePhoneLayout()
  const [halfHourLines, setHalfHourLines] = usePersistentToggle('calendizer:halfHourLines', true)

  useEffect(() => {
    seedIfEmpty().then(() => setReady(true))
  }, [])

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
              onSelectInstance={(instanceId) => open({ kind: 'instance', instanceId })}
            />
          </div>
        </div>
      </main>
      <Overlays routine={routine} templates={templates} instances={instances} />
    </PlannerDnd>
  )
}
