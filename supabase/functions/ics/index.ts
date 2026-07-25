// GET /ics/:token — public iCalendar feed for a routine (spec §9). Reads via the
// service role (no auth: iOS Calendar subscriptions can't send headers); the
// rotatable publicToken is the only credential. Deploy: supabase functions deploy ics --no-verify-jwt
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { serializeRoutineICS } from '../_shared/ics.ts'

const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
)

Deno.serve(async (req) => {
  const token = new URL(req.url).pathname.split('/').filter(Boolean).pop()
  if (!token) return new Response('Missing token', { status: 400 })

  const { data: routines } = await admin
    .from('routines').select('data, user_id').eq('data->>publicToken', token).limit(1)
  const routine = routines?.[0]
  if (!routine) return new Response('Not found', { status: 404 })

  const userId = routine.user_id as string
  const routineId = (routine.data as { id: string }).id
  const [{ data: insRows }, { data: tmplRows }] = await Promise.all([
    admin.from('instances').select('data').eq('user_id', userId),
    admin.from('templates').select('data').eq('user_id', userId),
  ])

  const instances = (insRows ?? [])
    .map((r) => r.data as { routineId: string; deletedAt: number | null })
    .filter((i) => i.routineId === routineId)
  const templatesById = new Map((tmplRows ?? []).map((r) => {
    const t = r.data as { id: string }
    return [t.id, t]
  }))

  // deno-lint-ignore no-explicit-any
  const ics = serializeRoutineICS(routine.data as any, instances as any, templatesById as any)
  return new Response(ics, {
    headers: {
      'content-type': 'text/calendar; charset=utf-8',
      'cache-control': 'public, max-age=300',
    },
  })
})
