# Deploying Weekbeat to Cloudflare Pages

The app is a static bundle plus the Supabase project it already talks to. Free
on both: Pages has no bandwidth cap on the free plan, and Supabase's free tier
covers far more than a family's worth of jsonb rows.

Routines are per-user — Supabase RLS scopes every row to `auth.uid()`, so each
person who signs in gets their own library. Nothing is shared between accounts.

## What is already in the repo

| File | Why |
| --- | --- |
| `public/_headers` | Long-cache the fingerprinted assets; never cache the shell or service worker. |
| `.node-version` | Pages otherwise picks an older Node than Vite 6 wants. |

Both are copied into `dist/` by the build, which is what Pages uploads.

There is deliberately no `_redirects`: the app has no client-side router, and
Cloudflare rejects the usual `/*  /index.html  200` SPA rule because it
auto-strips `/index` and `.html`, so the rule re-matches itself and it refuses
the deploy as an infinite loop.

## 0. Before you start

You need a Cloudflare account (free, no card) and the GitHub account that owns
`Ptrhnk/Weekbeat`. Have the Supabase anon key to hand — it is in `.env.local`,
or at Supabase → Project Settings → API → *anon public*.

## 1. Create the Pages project

1. Sign in at **dash.cloudflare.com**.
2. Left sidebar → **Compute (Workers & Pages)**. Older accounts label it
   **Workers & Pages**.
3. **Create** → the **Pages** tab → **Connect to Git**.
4. **Connect GitHub**. Cloudflare sends you to GitHub to install its app. Choose
   **Only select repositories** and pick `Weekbeat` — it does not need access to
   everything. Authorise, and you land back on Cloudflare.
5. Select `Weekbeat` from the repository list → **Begin setup**.

You are now on **Set up builds and deployments**:

| Field | Value | Notes |
| --- | --- | --- |
| Project name | `weekbeat` | Becomes `weekbeat.pages.dev`. Must be globally unique — if taken, pick another; it does not have to match the repo. |
| Production branch | `main` | |
| Framework preset | **None** | The Vite preset guesses `npm run build`; leave it off. |
| Build command | `pnpm build` | Runs `tsc --noEmit && vite build`, so a type error fails the deploy rather than shipping. |
| Build output directory | `dist` | |
| Root directory | *(leave empty)* | The app is at the repo root. |

Pages picks pnpm up from `pnpm-lock.yaml` on its own. `.node-version` in the
repo pins Node 22 — without it Pages defaults to a version Vite 6 rejects.

Do **not** set `VITE_SEED`. Its absence is what makes production start empty.

## 2. Build environment variables

Still on the setup screen, expand **Environment variables (advanced)** and add
two, with **Production** selected:

| Name | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://xibxqmqzpnsjxscywxfd.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | the anon key from `.env.local` |

These are read by Vite **at build time** and baked into the bundle — they are
not runtime config. Two consequences:

- If they are missing on the first build, the app deploys sync-less and looks
  fine. You must **re-deploy** after adding them; saving the variables alone
  changes nothing already built.
- Changing them later needs a new deploy to take effect.

The anon key is public by design: it identifies the project, RLS is what
protects the data, and it is visible in the shipped JavaScript either way. It is
not a secret and does not belong in Cloudflare's *encrypted* variables.

If you want branch previews to sync too, add the same two under **Preview**.

Then **Save and Deploy**. The first build takes a few minutes.

## 3. Point Supabase at the deployed origin

Once the build finishes, Cloudflare shows the URL — `https://weekbeat.pages.dev`
or whatever you named it.

Supabase dashboard → your project → **Authentication** → **URL Configuration**:

- **Site URL** — set to the Pages URL. This is where a magic link returns to by
  default.
- **Redirect URLs** — **Add URL** for each of:
  - `https://weekbeat.pages.dev`
  - `http://localhost:5173` (keep, for local work)
  - your custom domain, if you add one later

Without the origin in that list, clicking a magic link lands on an error instead
of signing in. Save.

## 4. Check it

Open the Pages URL in a **private window** (a normal one may still hold your
local IndexedDB from `localhost`, which is a different origin anyway, but a
clean window removes all doubt):

1. The **first-run screen** appears — "Create your first routine". If you see a
   populated week instead, `VITE_SEED` leaked into the build.
2. **Sign in to sync** shows in the routine bar. If it is missing, the two
   `VITE_` variables did not reach the build — fix and re-deploy.
3. Create a routine. Breakfast, Lunch, Dinner and Work appear in the palette.
4. Sign in, and check the email arrives and returns you to the deployed origin
   signed in.
5. Supabase → **Table editor** → `routines` should now hold a row.

## 5. Everyday use

Pushing to `main` deploys. Pull requests get their own preview URL. Rollback is
Pages project → **Deployments** → any previous build → **Rollback**.

## 6. Custom domain — optional

Pages project → **Custom domains** → **Set up a domain**. If the domain is
already on Cloudflare, the DNS record is added for you; otherwise you point a
CNAME at the `.pages.dev` host. The certificate is issued automatically and
takes a few minutes.

Then add the new origin to Supabase's redirect URLs, as in step 3 — a custom
domain is a different origin, and magic links will bounce until you do.

## Inviting your family

Send them the URL. Each person signs in with their own email; Supabase creates
the account on first magic link, and RLS gives them a library of their own. No
invite flow, nothing shared, nothing for you to administer.

There is no email allow-list, so anyone with the URL can create an account. For
a family that is usually fine. If you want it closed, Supabase →
**Authentication → Sign In / Providers → Email** has a **Disable signup** switch:
turn it on once everyone has signed in once, and no new accounts can be made.

## Notes

- **Each person needs their own account.** Sign-up is the magic link; there is
  no invite flow and no shared routines.
- **Nothing is lost by not signing in.** The app is local-first on IndexedDB;
  auth only adds sync between devices.
- A **Content-Security-Policy** would be a sensible addition to `_headers`, but
  it has to allow `connect-src` to the Supabase project and has not been tested
  against a real deploy — worth doing deliberately rather than shipping blind.
