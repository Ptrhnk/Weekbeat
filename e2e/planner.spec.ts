import { expect, test, type Page } from '@playwright/test'

/** Each test starts from a fresh seed. */
test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => indexedDB.deleteDatabase('calendizer'))
  await page.reload()
  await expect(page.getByRole('columnheader', { name: 'Po' })).toBeVisible()
})

async function dragTo(page: Page, source: string, target: string) {
  const from = page.locator(source)
  const to = page.locator(target)
  const a = (await from.boundingBox())!
  const b = (await to.boundingBox())!
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  // Two moves: the first clears dnd-kit's 4px activation distance.
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10, { steps: 5 })
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 })
  await page.mouse.up()
}

test('drags a template from the palette into the week', async ({ page }) => {
  const tuesday = page.getByTestId('day-column-1')
  await expect(tuesday.getByText('Piano')).toHaveCount(0)

  const piano = page.locator('[data-testid^="template-card-"]', { hasText: 'Piano' })
  await dragTo(page, `[data-testid="${await piano.getAttribute('data-testid')}"]`,
    '[data-testid="day-column-1"] [data-slot-start="660"]')

  await expect(tuesday.getByText('Piano')).toHaveCount(1)
})

test('a dragged template outlines its own length over the grid', async ({ page }) => {
  // Movie is a 3-hour activity, so its outline is unmistakably taller than the
  // 30-minute slot it is aimed at.
  const movie = page.locator('[data-testid^="template-card-"]', { hasText: 'Movie' })
  const from = (await movie.boundingBox())!
  const slot = page.locator('[data-testid="day-column-2"] [data-slot-start="1020"]')
  const to = (await slot.boundingBox())!

  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2 + 10, { steps: 4 })
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 })

  const indicator = page.locator('.drop-indicator')
  await expect(indicator).toBeVisible()
  const slotHeight = to.height
  expect((await indicator.boundingBox())!.height).toBeCloseTo(slotHeight * 6, 0)

  await page.mouse.up()
  await expect(indicator).toHaveCount(0)
})

test('dragging a card onto another card outlines nothing — that is a reorder', async ({ page }) => {
  const cards = page.locator('[data-testid^="template-card-"]')
  const from = (await cards.nth(0).boundingBox())!
  const to = (await cards.nth(2).boundingBox())!

  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2 + 10, { steps: 4 })
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 })

  await expect(page.locator('.drop-indicator')).toHaveCount(0)
  await page.mouse.up()
})

test('reorders the palette by dragging one card onto another', async ({ page }) => {
  const cards = page.locator('[data-testid^="template-card-"]')
  const firstBefore = ((await cards.first().textContent()) ?? '').trim()
  const firstId = await cards.nth(0).getAttribute('data-testid')
  const thirdId = await cards.nth(2).getAttribute('data-testid')

  await dragTo(page, `[data-testid="${firstId}"]`, `[data-testid="${thirdId}"]`)

  await expect(async () => {
    expect(((await cards.first().textContent()) ?? '').trim()).not.toBe(firstBefore)
  }).toPass()

  // The manual order survives a reload.
  await page.reload()
  await expect(page.getByRole('columnheader', { name: 'Po' })).toBeVisible()
  expect(((await page.locator('[data-testid^="template-card-"]').first().textContent()) ?? '').trim())
    .not.toBe(firstBefore)
})

test('moves an existing instance to another day', async ({ page }) => {
  await expect(page.getByTestId('day-column-0').getByText('Workout')).toHaveCount(1)

  const workout = page.getByTestId('day-column-0').locator('[data-instance-id]', { hasText: 'Workout' })
  const id = await workout.getAttribute('data-instance-id')
  await dragTo(page, `[data-instance-id="${id}"]`,
    '[data-testid="day-column-2"] [data-slot-start="1080"]')

  await expect(page.getByTestId('day-column-0').getByText('Workout')).toHaveCount(0)
  await expect(page.getByTestId('day-column-2').getByText('Workout')).toHaveCount(1)
})

test('allows a drop onto an occupied slot', async ({ page }) => {
  const piano = page.locator('[data-testid^="template-card-"]', { hasText: 'Piano' })
  await dragTo(page, `[data-testid="${await piano.getAttribute('data-testid')}"]`,
    '[data-testid="day-column-0"] [data-slot-start="540"]')

  // 09:00 Monday already holds the wake-up block; the two share the column.
  await expect(page.getByTestId('day-column-0').getByText('Piano')).toHaveCount(1)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('refuses a drop that runs past the end of the day', async ({ page }) => {
  const beach = page.locator('[data-testid^="template-card-"]', { hasText: 'Beach' })
  await dragTo(page, `[data-testid="${await beach.getAttribute('data-testid')}"]`,
    '[data-testid="day-column-0"] [data-slot-start="1380"]')

  await expect(page.getByRole('alert')).toContainText(/day ends/i)
  await expect(page.getByTestId('day-column-0').getByText('Beach')).toHaveCount(0)
})

test('extends an instance upward by dragging its top edge', async ({ page }) => {
  const workout = page.getByTestId('day-column-0').locator('[data-instance-id]', { hasText: 'Workout' })
  const before = (await workout.boundingBox())!

  const handle = workout.locator('[aria-label="resize top"]')
  const box = (await handle.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 28, { steps: 5 })
  await page.mouse.up()

  await expect(async () => {
    const after = (await workout.boundingBox())!
    expect(after.height).toBeGreaterThan(before.height) // grew
    expect(after.y).toBeLessThan(before.y)              // top moved up
  }).toPass()

  // The block paints the new shape from its own preview, so wait for the write
  // behind it before reloading — otherwise the reload races the transaction.
  await expect(workout).not.toHaveAttribute('data-saving', 'true')
  await page.reload()
  await expect(async () => {
    expect((await page.getByTestId('day-column-0')
      .locator('[data-instance-id]', { hasText: 'Workout' })
      .boundingBox())!.height).toBeGreaterThan(before.height)
  }).toPass()
})

test('resizes an instance by dragging its bottom edge', async ({ page }) => {
  const workout = page.getByTestId('day-column-0').locator('[data-instance-id]', { hasText: 'Workout' })
  const before = (await workout.boundingBox())!.height

  const handle = workout.locator('[aria-label="resize"]')
  const box = (await handle.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 28, { steps: 5 })
  await page.mouse.up()

  await expect(async () => {
    expect((await workout.boundingBox())!.height).toBeGreaterThan(before)
  }).toPass()

  await expect(workout).not.toHaveAttribute('data-saving', 'true')
  await page.reload()
  await expect(async () => {
    expect((await page.getByTestId('day-column-0')
      .locator('[data-instance-id]', { hasText: 'Workout' })
      .boundingBox())!.height).toBeGreaterThan(before)
  }).toPass()
})
