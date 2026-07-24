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
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10, { steps: 5 })
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 })
  await page.mouse.up()
}

test('shift-selects a group of instances and drags them together', async ({ page }) => {
  const col = page.getByTestId('day-column-0')
  const wake = col.locator('[data-instance-id]', { hasText: 'Wake up' })
  const kardio = col.locator('[data-instance-id]', { hasText: 'Kardio' })

  await wake.click({ modifiers: ['Shift'] })
  await kardio.click({ modifiers: ['Shift'] })
  await expect(wake).toHaveClass(/instance-block--selected/)
  await expect(kardio).toHaveClass(/instance-block--selected/)
  await expect(page.getByText('2 selected')).toBeVisible()

  const kardioTopBefore = (await kardio.boundingBox())!.y
  const wid = await wake.getAttribute('data-instance-id')
  // Drag the wake block down; the kardio block, selected with it, must follow.
  await dragTo(page, `[data-instance-id="${wid}"]`, '[data-testid="day-column-0"] [data-slot-start="780"]')

  await expect(async () => {
    expect((await kardio.boundingBox())!.y).toBeGreaterThan(kardioTopBefore)
  }).toPass()

  // The group move survives a reload.
  await page.reload()
  await expect(page.getByRole('columnheader', { name: 'Po' })).toBeVisible()
  await expect(async () => {
    expect((await page.getByTestId('day-column-0').locator('[data-instance-id]', { hasText: 'Kardio' })
      .boundingBox())!.y).toBeGreaterThan(kardioTopBefore)
  }).toPass()
})

test('Alt-dragging an instance duplicates it, leaving the original', async ({ page }) => {
  const monday = page.getByTestId('day-column-0')
  await expect(monday.getByText('Brusle')).toHaveCount(1)

  const brusle = monday.locator('[data-instance-id]', { hasText: 'Brusle' })
  const id = await brusle.getAttribute('data-instance-id')
  await page.keyboard.down('Alt')
  await dragTo(page, `[data-instance-id="${id}"]`, '[data-testid="day-column-2"] [data-slot-start="660"]')
  await page.keyboard.up('Alt')

  // Original stays on Monday; a copy appears on Wednesday.
  await expect(monday.getByText('Brusle')).toHaveCount(1)
  await expect(page.getByTestId('day-column-2').getByText('Brusle')).toHaveCount(1)
})

test('arrow keys move the selected instance, Backspace removes it', async ({ page }) => {
  const monday = page.getByTestId('day-column-0')
  const brusle = monday.locator('[data-instance-id]', { hasText: 'Brusle' })
  const topBefore = (await brusle.boundingBox())!.y

  await brusle.click({ modifiers: ['Shift'] }) // select it as the keyboard target
  await page.keyboard.press('ArrowDown') // +30 min
  await expect(async () => {
    expect((await brusle.boundingBox())!.y).toBeGreaterThan(topBefore)
  }).toPass()

  await page.keyboard.press('ArrowRight') // move to Tuesday
  await expect(monday.getByText('Brusle')).toHaveCount(0)
  await expect(page.getByTestId('day-column-1').getByText('Brusle')).toHaveCount(1)

  await page.keyboard.press('Backspace') // remove it
  await expect(page.getByTestId('day-column-1').getByText('Brusle')).toHaveCount(0)
})

test('shows a drop indicator while dragging an instance', async ({ page }) => {
  const brusle = page.getByTestId('day-column-0').locator('[data-instance-id]', { hasText: 'Brusle' })
  const a = (await brusle.boundingBox())!
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 40, { steps: 5 })
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2 + 120, { steps: 5 })

  await expect(page.locator('.drop-indicator')).toBeVisible()

  await page.mouse.up()
  await expect(page.locator('.drop-indicator')).toHaveCount(0)
})

test('template editor autosaves the name and closes on click-away', async ({ page }) => {
  const piano = page.locator('[data-testid^="template-card-"]', { hasText: 'Piano' })
  await piano.click()

  const name = page.getByLabel('Name')
  await name.fill('Pianko')
  // Click away on empty grid space — not another editable — closes the panel.
  await page.getByTestId('day-column-4').click({ position: { x: 4, y: 4 } })

  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('[data-testid^="template-card-"]', { hasText: 'Pianko' })).toHaveCount(1)
})

test('clicking another card switches the editor to it', async ({ page }) => {
  await page.locator('[data-testid^="template-card-"]', { hasText: 'Piano' }).click()
  await expect(page.getByLabel('Name')).toHaveValue('Piano')

  await page.locator('[data-testid^="template-card-"]', { hasText: 'Book' }).click()
  await expect(page.getByLabel('Name')).toHaveValue('Book')
})
