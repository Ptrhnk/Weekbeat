import { useEffect, useState } from 'react'
import { seedIfEmpty } from '@/data/seed'
import { PlannerDnd } from '@/ui/dnd/PlannerDnd'
import { WeekGrid } from '@/ui/grid/WeekGrid'
import { InstancePopover } from '@/ui/instance/InstancePopover'
import { NewTemplateDialog, TemplateEditor } from '@/ui/palette/TemplateEditor'
import { TemplatePalette } from '@/ui/palette/TemplatePalette'
import { RoutineSettings } from '@/ui/routines/RoutineSettings'
import { RoutineSwitcher } from '@/ui/routines/RoutineSwitcher'
import { useRoutineData } from './useRoutineData'
import { useUi } from './store'

export function App() {
  const [ready, setReady] = useState(false)
  const { routine, routines, templates, instances, loading } = useRoutineData()
  const open = useUi((s) => s.open)
  const editing = useUi((s) => s.editing)
  const close = useUi((s) => s.close)

  useEffect(() => {
    seedIfEmpty().then(() => setReady(true))
  }, [])

  if (!ready || loading || !routine) return <p style={{ padding: 16 }}>Loading…</p>

  return (
    <PlannerDnd routineId={routine.id}>
      <div style={{ padding: '16px 16px 0' }}>
        <RoutineSwitcher
          routines={routines}
          active={routine}
          onOpenSettings={() => open({ kind: 'routine-settings' })}
        />
      </div>
      <main style={{ display: 'flex', gap: 16, padding: 16, alignItems: 'flex-start' }}>
        <TemplatePalette
          templates={templates}
          instances={instances}
          onEdit={(templateId) => open({ kind: 'template', templateId })}
          onNew={() => open({ kind: 'new-template' })}
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          <WeekGrid
            routine={routine}
            templates={templates}
            instances={instances}
            onSelectInstance={(instanceId) => open({ kind: 'instance', instanceId })}
          />
        </div>
      </main>

      {editing.kind === 'instance' && (() => {
        const instance = instances.find((i) => i.id === editing.instanceId)
        const template = instance && templates.find((t) => t.id === instance.templateId)
        if (!instance || !template) return null
        return <InstancePopover instance={instance} template={template} onClose={close} />
      })()}

      {editing.kind === 'template' && (() => {
        const template = templates.find((t) => t.id === editing.templateId)
        return template ? <TemplateEditor template={template} onClose={close} /> : null
      })()}

      {editing.kind === 'new-template' && (
        <NewTemplateDialog onClose={close} />
      )}

      {editing.kind === 'routine-settings' && (
        <RoutineSettings routine={routine} onClose={close} />
      )}
    </PlannerDnd>
  )
}
