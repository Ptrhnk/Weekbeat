import { render } from '@testing-library/react'
import { useRef } from 'react'
import { describe, expect, it } from 'vitest'
import { useContainWheel } from './useContainWheel'

function Panel() {
  const ref = useRef<HTMLDivElement>(null)
  useContainWheel(ref)
  return (
    <div ref={ref} data-testid="panel">
      <div data-testid="rail">rail</div>
      <div data-testid="scroller" style={{ overflowY: 'auto' }}><p data-testid="text">text</p></div>
    </div>
  )
}

function geometry(el: HTMLElement, scrollTop: number, clientHeight: number, scrollHeight: number) {
  Object.defineProperty(el, 'scrollTop', { value: scrollTop, configurable: true })
  Object.defineProperty(el, 'clientHeight', { value: clientHeight, configurable: true })
  Object.defineProperty(el, 'scrollHeight', { value: scrollHeight, configurable: true })
}

const wheel = (el: Element, deltaY: number) => {
  const event = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true })
  el.dispatchEvent(event)
  return event.defaultPrevented
}

describe('useContainWheel', () => {
  it('lets a trackpad pinch (a wheel with ctrlKey) through, so the page still zooms', () => {
    const { getByTestId } = render(<Panel />)
    const event = new WheelEvent('wheel', { deltaY: 100, ctrlKey: true, bubbles: true, cancelable: true })
    getByTestId('rail').dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })

  it('blocks the wheel where nothing inside can scroll, so the page behind stays put', () => {
    const { getByTestId } = render(<Panel />)
    expect(wheel(getByTestId('rail'), 100)).toBe(true)
  })

  it('lets an inner box scroll while it has room', () => {
    const { getByTestId } = render(<Panel />)
    geometry(getByTestId('scroller'), 50, 100, 400)
    expect(wheel(getByTestId('text'), 100)).toBe(false)
    expect(wheel(getByTestId('text'), -100)).toBe(false)
  })

  it('blocks at the end of the inner box instead of handing the wheel to the page', () => {
    const { getByTestId } = render(<Panel />)
    geometry(getByTestId('scroller'), 300, 100, 400)
    expect(wheel(getByTestId('text'), 100)).toBe(true)
    geometry(getByTestId('scroller'), 0, 100, 400)
    expect(wheel(getByTestId('text'), -100)).toBe(true)
  })
})
