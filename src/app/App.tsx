import { useEffect, useState } from 'react'
import { seedIfEmpty } from '@/data/seed'
import { WeekGrid } from '@/ui/grid/WeekGrid'
import { useRoutineData } from './useRoutineData'

export function App() {
  const [ready, setReady] = useState(false)
  const { routine, templates, instances, loading } = useRoutineData()

  useEffect(() => {
    seedIfEmpty().then(() => setReady(true))
  }, [])

  if (!ready || loading || !routine) return <p style={{ padding: 16 }}>Loading…</p>

  return (
    <main style={{ padding: 16 }}>
      <h1 style={{ fontSize: 18, margin: '0 0 12px' }}>{routine.name}</h1>
      <WeekGrid routine={routine} templates={templates} instances={instances} />
    </main>
  )
}
