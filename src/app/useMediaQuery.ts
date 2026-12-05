import { useEffect, useState } from 'react'

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window === 'undefined' ? false : window.matchMedia(query).matches,
  )

  useEffect(() => {
    const list = window.matchMedia(query)
    const onChange = (event: MediaQueryListEvent) => setMatches(event.matches)
    setMatches(list.matches)
    list.addEventListener('change', onChange)
    return () => list.removeEventListener('change', onChange)
  }, [query])

  return matches
}

export const PHONE_QUERY = '(max-width: 768px)'
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

export const usePhoneLayout = () => useMediaQuery(PHONE_QUERY)

/** Honour the OS setting anywhere motion is driven from JS rather than CSS. */
export const useReducedMotion = () => useMediaQuery(REDUCED_MOTION_QUERY)
