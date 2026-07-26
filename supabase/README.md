# Weekbeat — Supabase sync & endpoints

Optional. Without it the app runs entirely local-first on IndexedDB.

## 1. Database

Run `migrations/0001_init.sql` in the Supabase SQL editor. It creates the three
jsonb-blob tables (`templates`, `routines`, `instances`), RLS scoped to
`auth.uid()`, a `server_updated_at` trigger, and a `publicToken` index.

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

## Notes

- The client is the source of truth; the server mirrors. Conflicts resolve
  last-write-wins on the client `updatedAt` — effectively never fire with one user.
- `supabase/functions/_shared/ics.ts` is a Deno copy of `src/data/ics.ts`; keep
  them in sync.
