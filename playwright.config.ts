import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  use: {
    baseURL: 'http://localhost:4173',
    // Tall enough that the last slot of the seed's 08:00–24:00 day (32 rows ×
    // ROW_HEIGHT, plus the header and routine bar) sits inside the viewport, so
    // a drop there actually lands and its out-of-bounds rejection can be
    // asserted. Grow this if ROW_HEIGHT grows.
    viewport: { width: 1280, height: 1320 },
    // The specs assert where things end up, so they run without motion, as a
    // user with Reduce motion sees the app. e2e/motion.spec.ts turns it back on.
    contextOptions: { reducedMotion: 'reduce' },
  },
  webServer: {
    // These specs assert against the seed fixture, but a production bundle does
    // not plant it — a real new account starts empty. The build opts in.
    command: 'VITE_SEED=1 pnpm build && pnpm preview --port 4173',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env['CI'],
    timeout: 120_000,
  },
})
