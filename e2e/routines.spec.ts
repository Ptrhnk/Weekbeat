import { expect, test } from '@playwright/test'

/** Each test starts from a fresh seed — and a fresh sort choice, which lives in
 *  localStorage and would otherwise carry over between tests. */
test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    localStorage.clear()
    indexedDB.deleteDatabase('calendizer')
  })
  await page.reload()
  await expect(page.getByRole('columnheader', { name: 'Po' })).toBeVisible()
})

test('the routine overview shows each routine as its own week and switches on click', async ({ page }) => {
  // A second routine, so there is something to switch between. Creating it makes
  // it active, so the planner starts on "Second".
  // `exact` keeps this off the palette's "+ New activity" button.
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByLabel('Name').fill('Second')
  await page.getByRole('button', { name: 'Create' }).click()
  await expect(page.getByRole('button', { name: 'Routine: Second' })).toBeVisible()

  await page.getByRole('button', { name: 'Routine: Second' }).click()
  const overview = page.getByRole('dialog', { name: 'Routines' })
  await expect(overview).toBeVisible()

  // Three tiles per row is the whole point of the layout: with two tiles they
  // share a row, so their tops line up.
  // `exact` again: the tile's own name is a prefix-free match, while the hover
  // actions are labelled "duplicate <name>" / "delete <name>".
  const seeded = overview.getByRole('button', { name: 'Summer 2026', exact: true })
  const second = overview.getByRole('button', { name: 'Second', exact: true })
  await expect(second).toHaveAttribute('aria-current', 'true')
  expect((await seeded.boundingBox())!.y).toBe((await second.boundingBox())!.y)

  // The seeded routine draws its instances; the fresh one has nothing to draw.
  await expect(seeded.locator('.routine-thumb__block').first()).toBeVisible()
  await expect(second.getByText('Empty week')).toBeVisible()

  await seeded.click()
  await expect(overview).toBeHidden()
  await expect(page.getByRole('button', { name: 'Routine: Summer 2026' })).toBeVisible()
  await expect(page.getByText('Wake up').first()).toBeVisible()
})

test('the sort choice reorders the tiles and survives a reload', async ({ page }) => {
  // "Alpha" is created second, so it is the newest but sorts first by name.
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByLabel('Name').fill('Alpha')
  await page.getByRole('button', { name: 'Create' }).click()
  await expect(page.getByRole('button', { name: 'Routine: Alpha' })).toBeVisible()

  await page.getByRole('button', { name: 'Routine: Alpha' }).click()
  const tiles = page.locator('.routine-tile__name')
  await expect(page.getByRole('button', { name: 'Newest' })).toHaveAttribute('aria-pressed', 'true')
  await expect(tiles).toHaveText(['Alpha', 'Summer 2026'])

  await page.getByRole('button', { name: 'Name' }).click()
  await expect(tiles).toHaveText(['Alpha', 'Summer 2026'])

  // Rename-free proof that the mode really changed: the seed was made first, so
  // "Last used" and "Newest" both lead with Alpha, while opening the seed flips it.
  await page.getByRole('button', { name: 'Summer 2026', exact: true }).click()
  await page.getByRole('button', { name: 'Routine: Summer 2026' }).click()
  await page.getByRole('button', { name: 'Last used' }).click()
  await expect(tiles).toHaveText(['Summer 2026', 'Alpha'])

  await page.reload()
  await page.getByRole('button', { name: 'Routine: Summer 2026' }).click()
  await expect(page.getByRole('button', { name: 'Last used' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.routine-tile__name')).toHaveText(['Summer 2026', 'Alpha'])
})

test('routines split into Winter and Summer sections', async ({ page }) => {
  // The seeded routine is a summer one; make a winter one alongside it. The
  // dialog starts in the active routine's season, so this has to be switched.
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByLabel('Name').fill('Ski')
  await page.getByRole('group', { name: 'Season' }).getByRole('button', { name: 'Winter' }).click()
  await page.getByRole('button', { name: 'Create' }).click()
  await expect(page.getByRole('button', { name: 'Routine: Ski' })).toBeVisible()

  await page.getByRole('button', { name: 'Routine: Ski' }).click()
  await expect(page.locator('.routine-overview__season h3')).toHaveText(['Winter', 'Summer'])
  // Winter leads regardless of the sort, which only orders within a section.
  await expect(page.locator('.routine-tile__name')).toHaveText(['Ski', 'Summer 2026'])

  // Moving Ski across empties the winter shelf, but the shelf stays put.
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('group', { name: 'Season' }).getByRole('button', { name: 'Summer' }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Routine: Ski' }).click()
  await expect(page.locator('.routine-overview__season h3')).toHaveText(['Winter', 'Summer'])
  await expect(page.getByText('No winter routines yet.')).toBeVisible()
  await expect(page.locator('.routine-tile__name')).toHaveCount(2)
})

test('Escape closes the routine overview without switching', async ({ page }) => {
  await page.getByRole('button', { name: /^Routine: / }).click()
  await expect(page.getByRole('dialog', { name: 'Routines' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Routines' })).toBeHidden()
  await expect(page.getByRole('button', { name: 'Routine: Summer 2026' })).toBeVisible()
})
