import { expect, test } from '@playwright/test'

/** Each test starts from a fresh seed. */
test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => indexedDB.deleteDatabase('calendizer'))
  await page.reload()
  await expect(page.getByRole('columnheader', { name: 'Po' })).toBeVisible()
})

test('the routine overview shows each routine as its own week and switches on click', async ({ page }) => {
  // A second routine, so there is something to switch between. Creating it makes
  // it active, so the planner starts on "Winter".
  // `exact` keeps this off the palette's "+ New activity" button.
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByLabel('Name').fill('Winter')
  await page.getByRole('button', { name: 'Create' }).click()
  await expect(page.getByRole('button', { name: 'Routine: Winter' })).toBeVisible()

  await page.getByRole('button', { name: 'Routine: Winter' }).click()
  const overview = page.getByRole('dialog', { name: 'Routines' })
  await expect(overview).toBeVisible()

  // Three tiles per row is the whole point of the layout: with two tiles they
  // share a row, so their tops line up.
  // `exact` again: the tile's own name is a prefix-free match, while the hover
  // actions are labelled "duplicate <name>" / "delete <name>".
  const seeded = overview.getByRole('button', { name: 'Default', exact: true })
  const winter = overview.getByRole('button', { name: 'Winter', exact: true })
  await expect(winter).toHaveAttribute('aria-current', 'true')
  expect((await seeded.boundingBox())!.y).toBe((await winter.boundingBox())!.y)

  // The seeded routine draws its instances; the fresh one has nothing to draw.
  await expect(seeded.locator('.routine-thumb__block').first()).toBeVisible()
  await expect(winter.getByText('Empty week')).toBeVisible()

  await seeded.click()
  await expect(overview).toBeHidden()
  await expect(page.getByRole('button', { name: 'Routine: Default' })).toBeVisible()
  await expect(page.getByText('Wake up').first()).toBeVisible()
})

test('Escape closes the routine overview without switching', async ({ page }) => {
  await page.getByRole('button', { name: /^Routine: / }).click()
  await expect(page.getByRole('dialog', { name: 'Routines' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Routines' })).toBeHidden()
  await expect(page.getByRole('button', { name: 'Routine: Default' })).toBeVisible()
})
