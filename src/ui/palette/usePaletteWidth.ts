import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'

export const MIN_PALETTE_WIDTH = 140
export const MAX_PALETTE_WIDTH = 420
export const DEFAULT_PALETTE_WIDTH = 190
export const PALETTE_WIDTH_KEY = 'calendizer:paletteWidth'

/** How far one arrow key nudges the seam. */
const STEP = 16

export function clampPaletteWidth(px: number): number {
  if (!Number.isFinite(px)) return DEFAULT_PALETTE_WIDTH
  return Math.min(Math.max(Math.round(px), MIN_PALETTE_WIDTH), MAX_PALETTE_WIDTH)
}

/**
 * The stored width, or the default. A key left by an older build — or one edited
 * by hand — is clamped rather than trusted, so the palette can never come back
 * at 4px or wider than the window.
 */
export function readPaletteWidth(): number {
  const raw = localStorage.getItem(PALETTE_WIDTH_KEY)
  if (raw === null) return DEFAULT_PALETTE_WIDTH
  const parsed = Number(raw)
  return Number.isFinite(parsed) ? clampPaletteWidth(parsed) : DEFAULT_PALETTE_WIDTH
}

export type PaletteResize = {
  width: number
  resizing: boolean
  onPointerDown: (event: PointerEvent<HTMLElement>) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
  reset: () => void
}

/**
 * Drag-to-resize for the activity list. The live width is component state and
 * only reaches localStorage on release — a drag would otherwise write on every
 * pointermove.
 */
export function usePaletteWidth(): PaletteResize {
  const [width, setWidth] = useState(readPaletteWidth)
  const [resizing, setResizing] = useState(false)
  // The drag reads the width it started from, so a slow pointer cannot compound
  // its own deltas.
  const widthRef = useRef(width)
  widthRef.current = width

  const save = useCallback((px: number) => {
    localStorage.setItem(PALETTE_WIDTH_KEY, String(px))
  }, [])

  const commit = useCallback((px: number) => {
    const next = clampPaletteWidth(px)
    setWidth(next)
    save(next)
  }, [save])

  const onPointerDown = useCallback((event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    const startX = event.clientX
    const startWidth = widthRef.current
    setResizing(true)

    const move = (e: globalThis.PointerEvent) => {
      setWidth(clampPaletteWidth(startWidth + (e.clientX - startX)))
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setResizing(false)
      save(widthRef.current)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }, [save])

  const onKeyDown = useCallback((event: KeyboardEvent<HTMLElement>) => {
    const delta = event.key === 'ArrowLeft' ? -STEP : event.key === 'ArrowRight' ? STEP : 0
    if (delta === 0) return
    event.preventDefault()
    commit(widthRef.current + delta)
  }, [commit])

  const reset = useCallback(() => commit(DEFAULT_PALETTE_WIDTH), [commit])

  // While dragging, the pointer routinely leaves the 16px seam; the cursor has
  // to follow the drag rather than whatever it happens to be over.
  useEffect(() => {
    if (!resizing) return
    document.body.classList.add('is-resizing-palette')
    return () => document.body.classList.remove('is-resizing-palette')
  }, [resizing])

  return { width, resizing, onPointerDown, onKeyDown, reset }
}
