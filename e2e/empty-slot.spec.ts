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

test('a bare click on empty space explains itself instead of opening a modal', async ({ page }) => {
  await page.locator(EMPTY_SLOT).click()

  const toast = page.locator('.toast')
  await expect(toast).toBeVisible()
  await expect(toast).toContainText('Drag and drop an activity from the list')
  await expect(page.getByRole('dialog', { name: 'New activity' })).toBeHidden()
})

test('the toast goes away on its own', async ({ page }) => {
  await page.locator(EMPTY_SLOT).click()
  await expect(page.locator('.toast')).toBeVisible()
  await expect(page.locator('.toast')).toBeHidden({ timeout: 6000 })
})

test('Cmd/Ctrl-click on empty space opens the create modal aimed at that slot', async ({ page }) => {
  await page.locator(EMPTY_SLOT).click({ modifiers: ['ControlOrMeta'] })

  await expect(page.getByRole('dialog', { name: 'New activity' })).toBeVisible()
  await expect(page.locator('.toast')).toBeHidden()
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
