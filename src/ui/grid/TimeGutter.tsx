import { format } from '@/domain/time'
import type { Bounds } from './geometry'
import { isOddSlot, slotStarts } from './geometry'

export function TimeGutter({ bounds }: { bounds: Bounds }) {
  return (
    <div className="time-gutter" data-testid="time-gutter">
      {slotStarts(bounds).map((start) => {
        // Only the hour carries a label; the :30 rows keep their box (so the
        // gutter stays aligned with the day columns) but read blank.
        const onHour = start % 60 === 0
        const className = [
          'time-gutter__label',
          onHour ? '' : 'time-gutter__label--half',
          // The zebra band runs through the label too: the hour is the thing
          // you track a row back to, so cutting it out breaks the stripe at the
          // one place it is being read from.
          isOddSlot(start) ? 'time-gutter__label--odd-slot' : '',
        ].filter(Boolean).join(' ')

        return (
          <div className={className} key={start}>
            {onHour ? format(start) : ''}
          </div>
        )
      })}
    </div>
  )
}
