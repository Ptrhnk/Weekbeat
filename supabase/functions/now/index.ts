// GET /now/:token — { current, next, remainingMin } for a routine (spec §9). The
// server does the time math so the Scriptable widget stays tiny. Public, service
// role, keyed by publicToken. Deploy: supabase functions deploy now --no-verify-jwt
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
)

type Instance = { templateId: string; weekday: number; startMin: number; durationMin: number; deletedAt: number | null; routineId: string }
type Template = { id: string; name: string; icon: string; color: string }

const WEEKDAY: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }

/** Weekday (0 = Monday) and minutes since local midnight, in the routine's zone. */
function localNow(tz: string): { weekday: number; nowMin: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date())
  const get = (t: string) => parts.find((p) => p.type === t)!.value
  return { weekday: WEEKDAY[get('weekday')] ?? 0, nowMin: Number(get('hour')) * 60 + Number(get('minute')) }
}

function block(i: Instance, byId: Map<string, Template>) {
  const t = byId.get(i.templateId)
  return { name: t?.name ?? '', icon: t?.icon ?? '', color: t?.color ?? '#93b4ff', startMin: i.startMin, durationMin: i.durationMin }
}

Deno.serve(async (req) => {
  const token = new URL(req.url).pathname.split('/').filter(Boolean).pop()
  if (!token) return new Response('Missing token', { status: 400 })

  const { data: routines } = await admin
    .from('routines').select('data, user_id').eq('data->>publicToken', token).limit(1)
  const routine = routines?.[0]
  if (!routine) return new Response('Not found', { status: 404 })

  const userId = routine.user_id as string
  const routineId = (routine.data as { id: string; timezone: string }).id
  const tz = (routine.data as { timezone: string }).timezone
  const [{ data: insRows }, { data: tmplRows }] = await Promise.all([
    admin.from('instances').select('data').eq('user_id', userId),
    admin.from('templates').select('data').eq('user_id', userId),
  ])

  const live = (insRows ?? [])
    .map((r) => r.data as Instance)
    .filter((i) => i.routineId === routineId && i.deletedAt === null)
  const byId = new Map((tmplRows ?? []).map((r) => { const t = r.data as Template; return [t.id, t] }))

  const { weekday, nowMin } = localNow(tz)
  const isCurrent = (i: Instance) =>
    (i.weekday === weekday && i.startMin <= nowMin && nowMin < i.startMin + i.durationMin) ||
    (i.weekday === (weekday + 6) % 7 && i.startMin <= nowMin + 1440 && nowMin + 1440 < i.startMin + i.durationMin)

  const current = live.find(isCurrent) ?? null
  const remainingMin = current
    ? current.startMin + current.durationMin - (current.weekday === weekday ? nowMin : nowMin + 1440)
    : 0

  const later = live.filter((i) => i.weekday === weekday && i.startMin > nowMin).sort((a, b) => a.startMin - b.startMin)[0]
  const tomorrow = live.filter((i) => i.weekday === (weekday + 1) % 7).sort((a, b) => a.startMin - b.startMin)[0]
  const next = later ?? tomorrow ?? null

  return new Response(
    JSON.stringify({
      current: current ? block(current, byId) : null,
      next: next ? block(next, byId) : null,
      remainingMin,
    }),
    { headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=60' } },
  )
})
