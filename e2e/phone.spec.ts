import { expect, test } from '@playwright/test'

/** The phone layout, which shows one day at a time. */
test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.evaluate(() => indexedDB.deleteDatabase('calendizer'))
  await page.reload()
  await expect(page.getByRole('button', { name: /^Routine: / })).toBeVisible()
})

test('blocks line up with the times they name, all the way down the day', async ({ page }) => {
  // Walk to Monday, which the seed fills from 09:00 to late.
  for (let i = 0; i < 7; i++) {
    if ((await page.locator('.phone__nav h2').textContent())?.trim() === 'Po') break
    await page.getByRole('button', { name: 'next day' }).click()
  }

  const blocks = page.locator('.phone [data-instance-id]')
  const count = await blocks.count()
  expect(count).toBeGreaterThan(4)

  // Every block's top edge must sit on the row for its own start time. A row
  // height that disagrees with geometry.ts drifts them further with every hour,
  // so the last block of the day is the one that proves it.
  for (let i = 0; i < count; i++) {
    const block = blocks.nth(i)
    const start = await block.getAttribute('data-instance-start')
    const slot = page.locator(`.phone [data-testid$="-${start}"]`).first()
    const [a, b] = [(await block.boundingBox())!, (await slot.boundingBox())!]
    expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(3) // the block's own gutter
  }
})

test('tapping a block opens the sheet, whose steppers move it', async ({ page }) => {
  const block = page.locator('.phone [data-instance-id]').first()
  const before = Number(await block.getAttribute('data-instance-start'))
  const id = await block.getAttribute('data-instance-id')
  await block.click()

  const sheet = page.getByRole('dialog')
  await expect(sheet).toBeVisible()
  await sheet.getByRole('button', { name: 'start 30 minutes later' }).click()

  const moved = page.locator(`.phone [data-instance-id="${id}"]`)
  await expect(moved).toHaveAttribute('data-instance-start', String(before + 30))
})

test('the bar reaches the routine picker and the account', async ({ page }) => {
  await page.getByRole('button', { name: /^Routine: / }).click()
  await expect(page.getByRole('dialog', { name: 'Routines' })).toBeVisible()
  await page.getByRole('button', { name: 'Close routines' }).click()

  await page.getByRole('button', { name: /sign in/i }).click()
  await expect(page.getByRole('dialog', { name: /sign in/i })).toBeVisible()
})
