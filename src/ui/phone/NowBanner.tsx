import { currentAndNext, deviceTimezone, localNow } from '@/domain/now'
import { format } from '@/domain/time'
import type { Instance, Template } from '@/domain/types'

export function NowBanner({
  instances, templatesById,
}: { instances: Instance[]; templatesById: Map<string, Template> }) {
  const { weekday, nowMin } = localNow(deviceTimezone())
  const { current, next, remainingMin } = currentAndNext(instances, weekday, nowMin)

  const label = (instance: Instance | undefined) => {
    const template = instance && templatesById.get(instance.templateId)
    return template ? template.name : null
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
