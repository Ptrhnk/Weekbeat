import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  use: {
    baseURL: 'http://localhost:4173',
    // Tall enough that the last slot of a 08:00–24:00 day (32 rows × 28px plus
    // the header and routine bar) sits inside the viewport, so a drop there
    // actually lands and its out-of-bounds rejection can be asserted.
    viewport: { width: 1280, height: 1200 },
  },
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env['CI'],
    timeout: 120_000,
  },
})
