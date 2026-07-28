// Regenerates the launcher icons from the logo geometry:
//   node scripts/generate-icons.mjs
//
// Every file is FULL-BLEED and opaque. iOS composites a transparent
// apple-touch-icon onto white and then applies its own squircle, so an icon
// that rounds its own corners lands on the home screen inside a white ring.
// Platforms want paint to the edges and do their own masking; the one thing
// they cost us is that a circular Android launcher trims the block corners off
// the maskable icon, which the design survives.
import { chromium } from '@playwright/test'

const NAVY = '#16223f'
const BLOCKS = `
  <rect x="0"   y="0"   width="61" height="200" rx="12" fill="#22a7f0"/>
  <rect x="69"  y="0"   width="62" height="124" rx="12" fill="#f43f5e"/>
  <rect x="139" y="84"  width="61" height="116" rx="12" fill="#34d399"/>`

/** Background to the edges, artwork over all of it. */
function svg(size) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <rect width="${size}" height="${size}" fill="${NAVY}"/>
    <g transform="scale(${size / 200})">${BLOCKS}</g>
  </svg>`
}

const targets = [
  { file: 'public/apple-touch-icon-180x180.png', size: 180 },
  { file: 'public/maskable-icon-512x512.png', size: 512 },
  { file: 'public/pwa-512x512.png', size: 512 },
  { file: 'public/pwa-192x192.png', size: 192 },
  { file: 'public/pwa-64x64.png', size: 64 },
  { file: 'public/favicon-32.png', size: 32 },
]

const browser = await chromium.launch()
const page = await browser.newPage()
for (const { file, size } of targets) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>html,body{margin:0;padding:0}</style>${svg(size)}`)
  await page.screenshot({ path: file, clip: { x: 0, y: 0, width: size, height: size } })
  console.log(`${file} — ${size}px`)
}
await browser.close()
