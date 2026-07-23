import { format } from '@/domain/time'
import type { Bounds } from './geometry'
import { slotStarts } from './geometry'

export function TimeGutter({ bounds }: { bounds: Bounds }) {
  return (
    <div className="time-gutter" data-testid="time-gutter">
      {slotStarts(bounds).map((start) => (
        <div className="time-gutter__label" key={start}>
          {format(start)}
        </div>
      ))}
    </div>
  )
}
