import { currentAndNext, localNow } from '@/domain/now'
import { format } from '@/domain/time'
import type { Instance, Routine, Template } from '@/domain/types'

export function NowBanner({
  routine, instances, templatesById,
}: { routine: Routine; instances: Instance[]; templatesById: Map<string, Template> }) {
  const { weekday, nowMin } = localNow(routine.timezone)
  const { current, next, remainingMin } = currentAndNext(instances, weekday, nowMin)

  const label = (instance: Instance | undefined) => {
    const template = instance && templatesById.get(instance.templateId)
    return template ? `${template.icon} ${template.name}` : null
  }

  return (
    <div className="now-banner">
      <div>
        {current
          ? `${label(current)} · ${remainingMin} min left`
          : 'Nothing scheduled right now'}
      </div>
      {next && (
        <div className="now-banner__next">
          Next: {label(next)} at {format(next.startMin)}
        </div>
      )}
    </div>
  )
}
