import { format } from '@/domain/time'
import type { Bounds } from './geometry'
import { isOddSlot, slotStarts } from './geometry'

export type TimeGutterProps = {
  bounds: Bounds
  /** Pixels down the grid where "now" falls, or null when it is off the board. */
  nowTop?: number | null
  nowLabel?: string
}

export function TimeGutter({ bounds, nowTop, nowLabel }: TimeGutterProps) {
  return (
    <div className="time-gutter" data-testid="time-gutter">
      {/* The line itself runs behind seven columns of block borders and gets
          lost among them. The clock is what anchors it. */}
      {nowTop != null && nowLabel && (
        <div className="time-gutter__now" style={{ top: `${nowTop}px` }} data-testid="now-chip">
          {nowLabel}
        </div>
      )}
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
