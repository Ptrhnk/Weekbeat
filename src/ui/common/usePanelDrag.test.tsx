import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { PointerEvent } from 'react'
import { useUi } from '@/app/store'
import { usePanelDrag } from './usePanelDrag'

/** jsdom's synthetic PointerEvent drops clientX, so hand-build the press and
 *  drive the move with a real MouseEvent, which the window listener reads. */
function press(target: Element, clientX: number, clientY: number) {
  return { target, clientX, clientY, preventDefault() {} } as unknown as PointerEvent<HTMLElement>
}

describe('usePanelDrag', () => {
  beforeEach(() => useUi.setState({ panelOffset: { x: 0, y: 0 } }))

  it('offsets the panel by the pointer delta', () => {
    const { result } = renderHook(() => usePanelDrag())
    expect(result.current.style.transform).toBe('translate(calc(-50% + 0px), calc(-50% + 0px))')

    act(() => result.current.onPointerDown(press(document.createElement('div'), 100, 100)))
    act(() => window.dispatchEvent(new MouseEvent('pointermove', { clientX: 130, clientY: 150 })))

    expect(result.current.style.transform).toBe('translate(calc(-50% + 30px), calc(-50% + 50px))')
  })

  it('ignores a press that lands on a control', () => {
    const { result } = renderHook(() => usePanelDrag())

    act(() => result.current.onPointerDown(press(document.createElement('button'), 100, 100)))
    act(() => window.dispatchEvent(new MouseEvent('pointermove', { clientX: 130, clientY: 150 })))

    expect(result.current.style.transform).toBe('translate(calc(-50% + 0px), calc(-50% + 0px))')
  })

  it('ignores a press on selectable text, so it can be selected', () => {
    const { result } = renderHook(() => usePanelDrag())
    const area = document.createElement('p')
    area.setAttribute('data-no-drag', '')
    const word = document.createElement('span')
    area.appendChild(word)

    act(() => result.current.onPointerDown(press(word, 100, 100)))
    act(() => window.dispatchEvent(new MouseEvent('pointermove', { clientX: 130, clientY: 150 })))

    expect(result.current.style.transform).toBe('translate(calc(-50% + 0px), calc(-50% + 0px))')
  })

  it('stops moving after release', () => {
    const { result } = renderHook(() => usePanelDrag())

    act(() => result.current.onPointerDown(press(document.createElement('div'), 0, 0)))
    act(() => window.dispatchEvent(new MouseEvent('pointermove', { clientX: 10, clientY: 10 })))
    act(() => window.dispatchEvent(new MouseEvent('pointerup')))
    act(() => window.dispatchEvent(new MouseEvent('pointermove', { clientX: 999, clientY: 999 })))

    expect(result.current.style.transform).toBe('translate(calc(-50% + 10px), calc(-50% + 10px))')
  })

  it('keeps the dragged position across a remount (new panel opens where the last was left)', () => {
    const first = renderHook(() => usePanelDrag())
    act(() => first.result.current.onPointerDown(press(document.createElement('div'), 0, 0)))
    act(() => window.dispatchEvent(new MouseEvent('pointermove', { clientX: 40, clientY: 60 })))
    act(() => window.dispatchEvent(new MouseEvent('pointerup')))
    first.unmount()

    const second = renderHook(() => usePanelDrag())
    expect(second.result.current.style.transform).toBe('translate(calc(-50% + 40px), calc(-50% + 60px))')
  })
})
