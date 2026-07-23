import { format } from '@/domain/time'
import type { Bounds } from './geometry'
import { slotStarts } from './geometry'

export function TimeGutter({ bounds }: { bounds: Bounds }) {
  return (
    <div className="time-gutter" data-testid="time-gutter">
      {slotStarts(bounds).map((start) => {
        // Only the hour carries a label; the :30 rows keep their box (so the
        // gutter stays aligned with the day columns) but read blank.
        const onHour = start % 60 === 0
        return (
          <div
            className={`time-gutter__label${onHour ? '' : ' time-gutter__label--half'}`}
            key={start}
          >
            {onHour ? format(start) : ''}
          </div>
        )
      })}
    </div>
  )
}
