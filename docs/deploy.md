# Deploying Weekbeat to Cloudflare Pages

The app is a static bundle plus the Supabase project it already talks to. Free
on both: Pages has no bandwidth cap on the free plan, and Supabase's free tier
covers far more than a family's worth of jsonb rows.

Routines are per-user — Supabase RLS scopes every row to `auth.uid()`, so each
person who signs in gets their own library. Nothing is shared between accounts.

## What is already in the repo

| File | Why |
| --- | --- |
| `public/_redirects` | Serves the app shell for stray paths instead of a 404. |
| `public/_headers` | Long-cache the fingerprinted assets; never cache the shell or service worker. |
| `.node-version` | Pages otherwise picks an older Node than Vite 6 wants. |

All three are copied into `dist/` by the build, which is what Pages uploads.

## 1. Create the Pages project

Cloudflare dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect
to Git** → pick `Ptrhnk/Weekbeat`.

Build settings:

| Setting | Value |
| --- | --- |
| Framework preset | None |
| Build command | `pnpm build` |
| Output directory | `dist` |
| Root directory | *(leave empty)* |

Pages detects pnpm from `pnpm-lock.yaml`. It does **not** need `VITE_SEED` —
production deliberately starts empty.

## 2. Build environment variables

Same screen, **Environment variables → Production**. Both are read at build
time, so they must exist before the first deploy or the app ships without sync:

```
VITE_SUPABASE_URL        https://xibxqmqzpnsjxscywxfd.supabase.co
VITE_SUPABASE_ANON_KEY   <the anon key from .env.local>
```

The anon key is public by design — it identifies the project, and RLS is what
protects the data. It ends up in the client bundle either way.

Add them to the **Preview** environment too if you want branch deploys to sync.

## 3. Point Supabase at the deployed origin

Supabase → **Authentication → URL Configuration → Redirect URLs**, add:

```
https://<project>.pages.dev
```

Magic links bounce without this. Add your custom domain too if you set one up,
and keep `http://localhost:5173` for local work.

## 4. Deploy

Pushing to `main` builds and deploys. The first build takes a few minutes;
after that only changed assets upload.

Check afterwards:

- The app loads and shows the first-run screen (a fresh account has no routines).
- **Sign in to sync** appears in the routine bar — if it doesn't, the env vars
  did not reach the build.
- A magic-link email arrives and returns you to the deployed origin.

## 5. Custom domain — optional

Pages project → **Custom domains** → **Set up a domain**. Cloudflare issues the
certificate. Add the new origin to Supabase's redirect URLs as in step 3.

## Notes

- **Each person needs their own account.** Sign-up is the magic link; there is
  no invite flow and no shared routines.
- **Nothing is lost by not signing in.** The app is local-first on IndexedDB;
  auth only adds sync between devices.
- A **Content-Security-Policy** would be a sensible addition to `_headers`, but
  it has to allow `connect-src` to the Supabase project and has not been tested
  against a real deploy — worth doing deliberately rather than shipping blind.
