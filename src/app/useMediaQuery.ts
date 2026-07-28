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

export const usePhoneLayout = () => useMediaQuery('(max-width: 768px)')

/** Honour the OS setting anywhere motion is driven from JS rather than CSS. */
export const useReducedMotion = () => useMediaQuery('(prefers-reduced-motion: reduce)')
