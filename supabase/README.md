# Weekbeat — Supabase sync & endpoints

Optional. Without it the app runs entirely local-first on IndexedDB.

## 1. Database

Run `migrations/0001_init.sql` in the Supabase SQL editor. It creates the three
jsonb-blob tables (`templates`, `routines`, `instances`), RLS scoped to
`auth.uid()`, a `server_updated_at` trigger, and a `publicToken` index.

### 1b. Practice log

Run `migrations/0002_practice_log.sql` in the SQL editor as well. It adds the
`log_entries` table (same shape and RLS as the others) and a private Storage
bucket, `recordings`, where each account can read and write only its own
folder. Without it, practice log entries and recordings stay on the device.

## 2. App env

Copy `.env.example` → `.env.local` (gitignored) and fill in:

```
VITE_SUPABASE_URL=https://xibxqmqzpnsjxscywxfd.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key from Project Settings → API>
```

The anon key is public; RLS protects the data. Restart the dev server. A
**Sign in to sync** control appears in the routine bar (magic-link email).

## 3. Auth

Supabase → Authentication → Providers → **Email** (magic link) enabled.
Add every origin the app is served from to **URL Configuration → Redirect
URLs**: `https://weekbeat.day`, `https://weekbeat.pages.dev`, and
`http://localhost:5173`. Set **Site URL** to `https://weekbeat.day` as well —
it is what the magic-link email template links to.

## 4. Edge Functions (public /ics and /now)

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically in the
functions runtime. Deploy without JWT verification (they're keyed by the public
token, not a session):

```
supabase functions deploy ics --no-verify-jwt
supabase functions deploy now --no-verify-jwt
```

URLs (per routine `publicToken`, rotatable in Routine settings):

- Calendar feed: `<url>/functions/v1/ics/<publicToken>`
  - **iOS** — Settings → Calendar → Accounts → Add Subscribed Calendar. Feeds
    Apple's Calendar widget, lock-screen entries and alerts.
  - **Android** — Google Calendar has no way to add a feed from the phone app:
    add it at calendar.google.com → Other calendars **+** → From URL, and it
    syncs down to the app. Google then refreshes on its own schedule, routinely
    many hours behind. [ICSx⁵](https://icsx5.bitfire.at/) subscribes to the URL
    directly and refreshes on an interval you choose.
- Now feed: `<url>/functions/v1/now/<publicToken>` → `{ current, next, remainingMin }`.

## 5. Widget

In `widget/weekbeat-widget.js` set `BASE_URL = <url>/functions/v1` and
`TOKEN = <publicToken>`, paste into Scriptable, add the widget.

## 6. Keepalive

Supabase pauses a free-tier project after a week without enough activity, and
deletes a paused one after ~90 days. "Enough" is more than one request a week:
the [docs](https://supabase.com/docs/guides/platform/free-project-pausing) ask
for *a few user requests to the database each day over the previous week*, and
a warning email arrives about a week before the pause would. Opening the app
while signed in clears that easily — `useSync` syncs on mount and every five
minutes after — so in normal use this never comes up.

`.github/workflows/keepalive.yml` covers the weeks nobody opens it: three times
a day, at unrelated hours, it asks PostgREST for one row and fails loudly if the
answer isn't `200`. Three a day rather than one is what the warning emails are
asking for; three *runs* rather than one long one is because a slot GitHub drops
or delays should not be the only ping that day. Each run is about ten seconds, so
the job costs ~90 of the 2,000 free Actions minutes a month.

Connect it (once, and again if the secrets are ever lost):

```
gh secret set SUPABASE_URL --repo Ptrhnk/Weekbeat \
  --body "https://xibxqmqzpnsjxscywxfd.supabase.co"
gh secret set SUPABASE_ANON_KEY --repo Ptrhnk/Weekbeat \
  --body "<anon key from Project Settings → API>"
```

Both values are public — the anon key ships in the browser bundle — so they're
secrets here only to keep the project URL out of the file, not to protect
anything. A fine-grained PAT needs **Secrets: write** on the repo for `gh` to
set them; otherwise use Settings → Secrets and variables → Actions.

Verify: Actions → **Supabase keepalive** → Run workflow. A green run means the
credentials landed. If the anon key is ever rotated, or `templates` is renamed,
the run turns red — that's the point.

The repo is private today, so the schedule runs indefinitely. **If it is ever
made public**, GitHub disables scheduled workflows after 60 days with no
repository activity, and emails a warning first — re-enable from Actions →
**Supabase keepalive** → *Enable workflow* (a push also revives it). Public
repos get unlimited Actions minutes in exchange. If the 60-day rule keeps
catching you, move the same request to cron-job.org, which has no inactivity
cutoff and emails on failure.

## Notes

- The client is the source of truth; the server mirrors. Conflicts resolve
  last-write-wins on the client `updatedAt` — effectively never fire with one user.
- `supabase/functions/_shared/ics.ts` is a Deno copy of `src/data/ics.ts`; keep
  them in sync.
