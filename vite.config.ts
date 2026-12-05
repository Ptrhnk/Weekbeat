import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync } from 'node:child_process'
import { fileURLToPath, URL } from 'node:url'

/** Cloudflare Pages hands the SHA down as an env var; a local build asks git. */
function commit(): string {
  const fromCi = process.env.CF_PAGES_COMMIT_SHA ?? process.env.GITHUB_SHA
  if (fromCi) return fromCi.slice(0, 7)
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
  } catch {
    return 'dev'
  }
}

export default defineConfig({
  // Baked in at build time so a deployed page can say which build it is.
  define: {
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    __BUILD_COMMIT__: JSON.stringify(commit()),
  },
  server: {
    // Allow the quick-tunnel host used for phone demos (cloudflared/ngrok).
    allowedHosts: ['.trycloudflare.com', '.ngrok-free.app', '.ngrok.app'],
  },
  plugins: [
    react(),
    VitePWA({
      // A new deploy waits for the user: src/app/pwaUpdate.ts offers a Refresh
      // toast rather than swapping code under an open page.
      registerType: 'prompt',
      includeAssets: ['apple-touch-icon-180x180.png', 'logo.svg', 'favicon-32.png'],
      manifest: {
        name: 'Weekbeat',
        short_name: 'Weekbeat',
        description: 'Build a week worth repeating',
        theme_color: '#172554',
        background_color: '#0f1a3e',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
      },
    }),
  ],
  build: {
    // Measured, not waved through: the single chunk is ~716 kB raw but 210 kB
    // gzipped, which is what actually travels — React 61, Supabase 58, Dexie 32,
    // app code 26, dnd-kit 17, icons 18. Vite's 500 kB default compares against
    // the uncompressed size, so it fires on any unsplit app of this shape.
    //
    // Splitting it would not remove a byte from the first load, and the service
    // worker precaches the lot on first visit anyway. The one real reduction
    // available is loading @supabase/supabase-js on demand — 27% of the bundle
    // for a feature a session need never touch — which is a change to the sync
    // wiring, not a bundler setting.
    chunkSizeWarningLimit: 800,
  },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    // Playwright specs live in e2e/ and use their own runner; keep vitest out.
    // .claude/ holds agent worktrees, whole copies of the repo whose tests
    // would otherwise run a second time, browser specs included.
    exclude: [...configDefaults.exclude, 'e2e/**', '.claude/**'],
  },
})
