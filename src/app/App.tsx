import { useEffect, useState } from 'react'
import { seedIfEmpty } from '@/data/seed'
import { useRoutineData } from './useRoutineData'

export function App() {
  const [ready, setReady] = useState(false)
  const { routine, loading } = useRoutineData()

  useEffect(() => {
    seedIfEmpty().then(() => setReady(true))
  }, [])

  if (!ready || loading || !routine) return <p style={{ padding: 16 }}>Loading…</p>

  return <h1 style={{ padding: 16 }}>{routine.name}</h1>
}
