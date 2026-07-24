import { SLOT, format } from '@/domain/time'
import type { Min } from '@/domain/types'

export type TimeStepperProps = {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}

/**
 * A narrow "HH:MM" field stepped in 30-minute increments by the arrows inside it.
 * The value is raw minutes, so an end past midnight (e.g. 1470 → "00:30") is just
 * a larger number — no string parsing, no ambiguity.
 */
export function TimeStepper({ label, value, min, max, onChange }: TimeStepperProps) {
  return (
    <div className="time-stepper">
      <input aria-label={label} readOnly value={format(value as Min)} />
      <div className="time-stepper__arrows">
        <button
          type="button"
          aria-label={`${label} up`}
          onClick={() => onChange(Math.min(max, value + SLOT))}
        >
          ▲
        </button>
        <button
          type="button"
          aria-label={`${label} down`}
          onClick={() => onChange(Math.max(min, value - SLOT))}
        >
          ▼
        </button>
      </div>
    </div>
  )
}
