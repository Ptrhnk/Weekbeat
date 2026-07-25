import { useMemo } from 'react'
import { WEEKDAYS, type Instance, type Routine, type Template } from '@/domain/types'
import { thumbnailBlocks } from './thumbnail'
import './routines.css'

export type RoutineThumbnailProps = {
  routine: Routine
  instances: Instance[]
  templatesById: Map<string, Template>
}

/**
 * A routine's whole week at tile size: seven columns of coloured blocks in their
 * real positions. Purely decorative — the tile around it carries the routine's
 * name, so screen readers get the name and skip the picture.
 */
export function RoutineThumbnail({ routine, instances, templatesById }: RoutineThumbnailProps) {
  const byDay = useMemo(() => {
    const blocks = thumbnailBlocks(routine, instances, templatesById)
    return WEEKDAYS.map((weekday) => blocks.filter((b) => b.weekday === weekday))
  }, [routine, instances, templatesById])

  const empty = byDay.every((day) => day.length === 0)

  return (
    <div className="routine-thumb" aria-hidden="true">
      {byDay.map((blocks, weekday) => (
        <div className="routine-thumb__day" key={weekday}>
          {blocks.map((block) => (
            <span
              key={block.id}
              className="routine-thumb__block"
              style={{
                top: `${block.topPct}%`,
                height: `${block.heightPct}%`,
                left: `${block.leftPct}%`,
                width: `${block.widthPct}%`,
                background: block.color,
              }}
            />
          ))}
        </div>
      ))}
      {empty && <span className="routine-thumb__empty">Empty week</span>}
    </div>
  )
}
