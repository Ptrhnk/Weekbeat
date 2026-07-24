import type { KeyboardEvent } from 'react'

/**
 * True when Enter should confirm/close a panel — i.e. it wasn't pressed on a
 * button, select, or textarea, which keep their own Enter behaviour.
 */
export function enterConfirms(event: KeyboardEvent): boolean {
  if (event.key !== 'Enter') return false
  const tag = (event.target as HTMLElement).tagName
  return tag !== 'BUTTON' && tag !== 'SELECT' && tag !== 'TEXTAREA'
}
