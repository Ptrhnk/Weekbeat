import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Min } from '@/domain/types'
import { TimeGutter } from './TimeGutter'

const bounds = { start: 480 as Min, end: 600 as Min } // 08:00 → 10:00, four slots

describe('TimeGutter', () => {
  it('labels the whole hours only', () => {
    render(<TimeGutter bounds={bounds} />)
    expect(screen.getByText('08:00')).toBeInTheDocument()
    expect(screen.getByText('09:00')).toBeInTheDocument()
    expect(screen.queryByText('08:30')).not.toBeInTheDocument()
    expect(screen.queryByText('09:30')).not.toBeInTheDocument()
  })

  it('keeps a row box for every slot so the columns stay aligned', () => {
    const { container } = render(<TimeGutter bounds={bounds} />)
    expect(container.querySelectorAll('.time-gutter__label')).toHaveLength(4)
    expect(container.querySelectorAll('.time-gutter__label--half')).toHaveLength(2)
  })
})
