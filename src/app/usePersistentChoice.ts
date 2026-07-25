import { useCallback, useState } from 'react'

/**
 * A string choice backed by localStorage, the sibling of `usePersistentToggle`.
 * The stored value is validated on read: a key left behind by an older build —
 * or edited by hand — falls back instead of putting the UI in a state it has no
 * option for.
 */
export function usePersistentChoice<T extends string>(
  key: string,
  fallback: T,
  isValid: (value: unknown) => value is T,
): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    const raw = localStorage.getItem(key)
    return isValid(raw) ? raw : fallback
  })

  const set = useCallback(
    (next: T) => {
      setValue(next)
      localStorage.setItem(key, next)
    },
    [key],
  )

  return [value, set]
}
