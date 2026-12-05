import { expect, test, type Page } from '@playwright/test'
import { SEASON_LABELS, currentSeason, seasonOrder } from '../src/domain/season'

/** A summer day, pinned in the browser and here alike. The seeded routine is a
 *  summer one, so on the real clock half of these expectations flipped every
 *  October: new routines landed on the other shelf from the seed. */
const NOW = new Date('2026-07-15T12:00:00')
const SEASON = currentSeason(NOW)
const SEASON_HEADINGS = seasonOrder(NOW).map((s) => SEASON_LABELS[s])
const OTHER_SEASON = SEASON === 'summer' ? 'winter' : 'summer'

/** Creating a routine now starts from the overview's empty tile — the bar no
 *  longer carries a New button. */
async function startNewRoutine(page: Page) {
  await page.getByRole('button', { name: /^Routine: / }).click()
  await page.getByRole('button', { name: `New ${SEASON_LABELS[SEASON].toLowerCase()} routine` }).click()
}

/** Each test starts from a fresh seed — and a fresh sort choice, which lives in
 *  localStorage and would otherwise carry over between tests. */
test.beforeEach(async ({ page }) => {
  // install, not setFixedTime: time still runs, so created and last-used
  // stamps keep their order for the sort test.
  await page.clock.install({ time: NOW })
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
  await startNewRoutine(page)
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
  await startNewRoutine(page)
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

test('routines split into seasonal sections, the current season leading', async ({ page }) => {
  // The seeded routine is a summer one. Make one in the *other* season so both
  // shelves are in use; the dialog starts in the season the calendar is in, so
  // this has to be switched.
  const otherLabel = SEASON_LABELS[OTHER_SEASON]
  await startNewRoutine(page)
  await page.getByLabel('Name').fill('Across')
  await page.getByRole('group', { name: 'Season' }).getByRole('button', { name: otherLabel }).click()
  await page.getByRole('button', { name: 'Create' }).click()
  await expect(page.getByRole('button', { name: 'Routine: Across' })).toBeVisible()

  await page.getByRole('button', { name: 'Routine: Across' }).click()
  await expect(page.locator('.routine-overview__season h3')).toHaveText(SEASON_HEADINGS)
  // The current season leads regardless of the sort, which only orders within a
  // section — and the seeded routine is the summer one.
  await expect(page.locator('.routine-tile__name')).toHaveText(['Summer 2026', 'Across'])

  // Moving it across empties that shelf, but the shelf stays put.
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Routine settings' }).click()
  await page.getByRole('group', { name: 'Season' })
    .getByRole('button', { name: SEASON_LABELS[SEASON] }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Routine: Across' }).click()
  await expect(page.locator('.routine-overview__season h3')).toHaveText(SEASON_HEADINGS)
  await expect(page.getByText(`No ${OTHER_SEASON} routines yet.`)).toBeVisible()
  await expect(page.locator('.routine-tile__name')).toHaveCount(2)
})

test('Escape closes the routine overview without switching', async ({ page }) => {
  await page.getByRole('button', { name: /^Routine: / }).click()
  await expect(page.getByRole('dialog', { name: 'Routines' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Routines' })).toBeHidden()
  await expect(page.getByRole('button', { name: 'Routine: Summer 2026' })).toBeVisible()
})
