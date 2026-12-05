import { expect, test, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    localStorage.clear()
    indexedDB.deleteDatabase('calendizer')
  })
  await page.reload()
  await expect(page.getByRole('columnheader', { name: 'Po' })).toBeVisible()
})

const paletteWidth = (page: Page) =>
  page.locator('.palette-wrap').evaluate((el) => el.getBoundingClientRect().width)

/** Well clear of the seam's vertical middle, where the collapse caret sits. */
async function seamPoint(page: Page) {
  const box = (await page.getByRole('separator', { name: 'Resize activity list' }).boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height * 0.15 }
}

async function dragSeam(page: Page, dx: number) {
  const { x, y } = await seamPoint(page)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y, { steps: 8 })
  await page.mouse.up()
}

test('dragging the seam resizes the activity list and the width sticks', async ({ page }) => {
  const before = await paletteWidth(page)
  expect(before).toBeCloseTo(190, 0)

  await dragSeam(page, 90)
  const after = await paletteWidth(page)
  expect(after).toBeGreaterThan(before + 60)

  await page.reload()
  await expect(page.getByRole('columnheader', { name: 'Po' })).toBeVisible()
  expect(await paletteWidth(page)).toBeCloseTo(after, 0)
})

test('the seam refuses to drag past its limits', async ({ page }) => {
  await dragSeam(page, -600)
  expect(await paletteWidth(page)).toBeCloseTo(140, 0)

  await dragSeam(page, 900)
  expect(await paletteWidth(page)).toBeCloseTo(420, 0)
})

test('arrow keys nudge the seam and double-click resets it', async ({ page }) => {
  const grip = page.getByRole('separator', { name: 'Resize activity list' })
  await grip.focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  expect(await paletteWidth(page)).toBeCloseTo(222, 0)

  const { x, y } = await seamPoint(page)
  await page.mouse.dblclick(x, y)
  expect(await paletteWidth(page)).toBeCloseTo(190, 0)
})

test('the caret still collapses without starting a drag, and hides the grip', async ({ page }) => {
  const widthBefore = await paletteWidth(page)

  await page.getByRole('button', { name: 'collapse activity list' }).click()
  expect(await paletteWidth(page)).toBeCloseTo(74, 0)
  // Nothing to resize while the rail is showing.
  await expect(page.getByRole('separator', { name: 'Resize activity list' })).toHaveCount(0)

  await page.getByRole('button', { name: 'expand activity list' }).click()
  expect(await paletteWidth(page)).toBeCloseTo(widthBefore, 0)
})

test('the rail steps on to no column at all, and back to the rail', async ({ page }) => {
  await page.getByRole('button', { name: 'collapse activity list' }).click()
  await page.getByRole('button', { name: 'hide activity list' }).click()
  // Kept mounted, so it can animate; out of reach while hidden.
  const wrap = page.locator('.palette-wrap')
  await expect(wrap).toHaveAttribute('inert', '')
  expect(await paletteWidth(page)).toBe(0)
  await expect(page.locator('.palette')).toHaveCount(1)
  // No space left behind: the seam starts where the column did.
  const wrapLeft = await wrap.evaluate((el) => el.getBoundingClientRect().left)
  const seamLeft = await page.locator('.palette-seam').evaluate((el) => el.getBoundingClientRect().left)
  expect(seamLeft).toBeCloseTo(wrapLeft, 0)
  // …and the caret tucks into the page's 12px margin, 4px from the edge.
  const rowLeft = await wrap.evaluate((el) => el.parentElement!.getBoundingClientRect().left)
  expect(seamLeft).toBeCloseTo(rowLeft - 8, 0)

  // Remembered across a reload, like the rail.
  await page.reload()
  await expect(wrap).toHaveAttribute('inert', '')
  expect(await paletteWidth(page)).toBe(0)

  await page.getByRole('button', { name: 'show activity list' }).click()
  expect(await paletteWidth(page)).toBeCloseTo(74, 0)
})
