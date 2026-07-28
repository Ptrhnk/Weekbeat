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

/**
 * Navy to the edges, the logo drawn over it at `fill` of the canvas.
 *
 * The two jobs are separate. The background is what stops iOS compositing
 * transparency onto white, so it must reach every corner. The columns are what
 * the eye reads, so they must survive the platform's mask intact — inset them
 * and the mask can only ever take navy. Because the inset is navy on navy it is
 * invisible; the icon still looks edge-to-edge.
 *
 * The logo's own rounded-square clip is kept, so the columns end exactly where
 * they do in logo.svg rather than being cut square.
 */
function svg(size, fill) {
  const art = size * fill
  const off = (size - art) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <defs><clipPath id="c"><rect width="200" height="200" rx="42"/></clipPath></defs>
    <rect width="${size}" height="${size}" fill="${NAVY}"/>
    <g transform="translate(${off} ${off}) scale(${art / 200})">
      <g clip-path="url(#c)">
        <rect width="200" height="200" fill="${NAVY}"/>${BLOCKS}
      </g>
    </g>
  </svg>`
}

const targets = [
  // iOS's squircle is a little tighter than the logo's own corner radius, so
  // the columns pull in far enough to clear it.
  { file: 'public/apple-touch-icon-180x180.png', size: 180, fill: 0.9 },
  // Android's adaptive mask is entitled to the outer 20%.
  { file: 'public/maskable-icon-512x512.png', size: 512, fill: 0.8 },
  // Unmasked contexts — install prompts, tab strips, task switchers. Nothing
  // crops these, so they are the logo at full size.
  { file: 'public/pwa-512x512.png', size: 512, fill: 1 },
  { file: 'public/pwa-192x192.png', size: 192, fill: 1 },
  { file: 'public/pwa-64x64.png', size: 64, fill: 1 },
  { file: 'public/favicon-32.png', size: 32, fill: 1 },
]

const browser = await chromium.launch()
const page = await browser.newPage()
for (const { file, size, fill } of targets) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>html,body{margin:0;padding:0}</style>${svg(size, fill)}`)
  await page.screenshot({ path: file, clip: { x: 0, y: 0, width: size, height: size } })
  console.log(`${file} — ${size}px`)
}
await browser.close()
