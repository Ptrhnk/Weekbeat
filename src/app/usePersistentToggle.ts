import { useCallback, useState } from 'react'

/**
 * A boolean backed by localStorage: seeded from the store on first render and
 * written back on every change, so the choice survives a reload. Global, not
 * tied to any routine record.
 */
export function usePersistentToggle(
  key: string,
  fallback: boolean,
): [boolean, (value: boolean) => void] {
  const [value, setValue] = useState<boolean>(() => {
    const raw = localStorage.getItem(key)
    return raw === null ? fallback : raw === 'true'
  })

  const set = useCallback(
    (next: boolean) => {
      setValue(next)
      localStorage.setItem(key, String(next))
    },
    [key],
  )

  return [value, set]
}
