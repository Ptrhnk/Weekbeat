import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    localStorage.clear()
    indexedDB.deleteDatabase('calendizer')
  })
  await page.reload()
  await expect(page.getByRole('columnheader', { name: 'Po' })).toBeVisible()
})

/** An empty, in-bounds cell in Monday's column — 17:00, between the afternoon
 *  work block and the evening workout. */
const EMPTY_SLOT = '[data-testid="day-column-0"] .day-column__slot[data-slot-start="1020"]'

test('a bare click opens the suggester at that slot, ready to type', async ({ page }) => {
  await page.locator(EMPTY_SLOT).click()

  const popover = page.getByRole('dialog', { name: /add at 17:00/i })
  await expect(popover).toBeVisible()
  await expect(popover.getByLabel('Search')).toBeFocused()
  await expect(page.locator('.slot-popover')).toContainText('Po 17:00')
  await expect(page.getByRole('dialog', { name: 'New activity' })).toBeHidden()
})

test('typing a name and pressing Enter puts the block on the week', async ({ page }) => {
  await page.locator(EMPTY_SLOT).click()
  await page.getByLabel('Search').fill('pia')
  await page.keyboard.press('Enter')

  await expect(page.getByRole('dialog', { name: /add at 17:00/i })).toBeHidden()
  await expect(
    page.getByTestId('day-column-0').locator('[data-instance-id]', { hasText: 'Piano' }),
  ).toBeVisible()
})

test('a name nothing matches offers to create it, pre-filled', async ({ page }) => {
  await page.locator(EMPTY_SLOT).click()
  await page.getByLabel('Search').fill('Zumba')
  await page.getByRole('button', { name: /Create .Zumba./ }).click()

  const dialog = page.getByRole('dialog', { name: 'New activity' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('Name')).toHaveValue('Zumba')
})

test('Escape closes the suggester without placing anything', async ({ page }) => {
  const before = await page.getByTestId('day-column-0').locator('[data-instance-id]').count()
  await page.locator(EMPTY_SLOT).click()
  await page.keyboard.press('Escape')

  await expect(page.getByRole('dialog', { name: /add at 17:00/i })).toBeHidden()
  await expect(page.getByTestId('day-column-0').locator('[data-instance-id]')).toHaveCount(before)
})

test('Cmd/Ctrl-click on empty space opens the create modal aimed at that slot', async ({ page }) => {
  await page.locator(EMPTY_SLOT).click({ modifiers: ['ControlOrMeta'] })

  await expect(page.getByRole('dialog', { name: 'New activity' })).toBeVisible()
  await expect(page.getByRole('dialog', { name: /add at 17:00/i })).toBeHidden()
})

test('the create affordance appears only while the modifier is held', async ({ page }) => {
  const grid = page.locator('.week-grid')
  await expect(grid).not.toHaveClass(/week-grid--creating/)

  await page.keyboard.down('ControlOrMeta')
  await expect(grid).toHaveClass(/week-grid--creating/)
  await expect(page.locator(EMPTY_SLOT)).toHaveCSS('cursor', 'crosshair')

  await page.keyboard.up('ControlOrMeta')
  await expect(grid).not.toHaveClass(/week-grid--creating/)
  await expect(page.locator(EMPTY_SLOT)).toHaveCSS('cursor', 'default')
})

test('hover lights an empty slot and names it, modifier or not', async ({ page }) => {
  const slot = page.locator(EMPTY_SLOT)
  const label = slot.locator('.day-column__slot-time')

  await expect(label).toHaveCSS('opacity', '0')

  await slot.hover()
  await expect(label).toHaveCSS('opacity', '1')
  await expect(label).toHaveText('Po 17:00')

  // The modifier changes the cursor and what a click does — not the readout.
  await page.keyboard.down('ControlOrMeta')
  await expect(label).toHaveCSS('opacity', '1')
  await page.keyboard.up('ControlOrMeta')
  await expect(label).toHaveCSS('opacity', '1')
})
