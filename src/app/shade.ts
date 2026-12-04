/**
 * The app's background shade. Activity colours are mixed into these surfaces,
 * so the shade decides how true every block looks. A device preference, kept
 * in localStorage, not synced. The palettes live in index.css under
 * :root[data-shade=…].
 */
export type Shade = 'navy' | 'graphite' | 'slate' | 'stone'

export const SHADES: readonly { value: Shade; label: string; hint: string; swatch: string }[] = [
  { value: 'navy', label: 'Navy', hint: 'The original, matches the logo', swatch: '#16223f' },
  { value: 'graphite', label: 'Graphite', hint: 'Neutral gray, truest activity colours', swatch: '#1e1e21' },
  { value: 'slate', label: 'Slate', hint: 'Gray with a hint of navy', swatch: '#1a1d24' },
  { value: 'stone', label: 'Stone', hint: 'Warm gray', swatch: '#201f1d' },
]

export const SHADE_KEY = 'calendizer:shade'
const FALLBACK: Shade = 'navy'

export const isShade = (value: unknown): value is Shade => SHADES.some((s) => s.value === value)

export function applyShade(shade: Shade) {
  document.documentElement.dataset.shade = shade
  // The browser's own chrome (tab strip, installed-app title bar) follows too.
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
  if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg)
}

/** Before the first paint, so the page never flashes the default shade. */
export function initShade() {
  const stored = localStorage.getItem(SHADE_KEY)
  applyShade(isShade(stored) ? stored : FALLBACK)
}
