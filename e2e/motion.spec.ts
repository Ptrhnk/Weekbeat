import { expect, test, type Page } from '@playwright/test'

// The rest of the suite runs with Reduce motion; these specs check the motion.
test.use({ contextOptions: { reducedMotion: 'no-preference' } })

/** Each test starts from a fresh seed. */
test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => indexedDB.deleteDatabase('calendizer'))
  await page.reload()
  await expect(page.getByRole('columnheader', { name: 'Po' })).toBeVisible()
})

/** A fresh object each time: Playwright uses up the intervals array it is given. */
const fast = () => ({ intervals: [15] })

/** The running animation on the panel's travelling box, in ms, or null. */
function panelBoxMs(page: Page): Promise<number | null> {
  return page.evaluate(() => {
    const box = document.getAnimations().find(
      (a) => a.playState === 'running'
        && (a.effect as KeyframeEffect | null)?.pseudoElement === '::view-transition-group(panel)',
    )
    return box ? Number(box.effect!.getComputedTiming().duration) : null
  })
}

/** Waits until no view transition runs. */
async function settled(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset['vt'] ?? null), fast()).toBeNull()
}

/** Elements still named or lent once nothing runs. */
function leftoverNames(page: Page): Promise<number> {
  return page.evaluate(() => [...document.querySelectorAll('*')].filter(
    (el) => getComputedStyle(el).viewTransitionName !== 'none' || el.hasAttribute('data-vt-src'),
  ).length)
}

const workout = (page: Page) => page.getByTestId('day-column-0').locator('[data-instance-id]', { hasText: 'Workout' })

test('a session panel grows out of its block and closes back into it', async ({ page }) => {
  await workout(page).click()
  await expect.poll(() => panelBoxMs(page), fast()).toBe(475)
  await settled(page)
  await expect(page.getByRole('dialog', { name: 'Workout options' })).toBeVisible()
  expect(await leftoverNames(page)).toBe(0)

  await page.keyboard.press('Escape')
  await expect.poll(() => panelBoxMs(page), fast()).toBe(401)
  await settled(page)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await leftoverNames(page)).toBe(0)
})

test('switching to another session swaps the panel in 180 ms', async ({ page }) => {
  await workout(page).click()
  await settled(page)
  await page.getByTestId('day-column-1').locator('[data-instance-id]').first().click()
  await expect.poll(() => panelBoxMs(page), fast()).toBe(180)
  await settled(page)
  expect(await leftoverNames(page)).toBe(0)
})

test("an activity's settings grow out of its card", async ({ page }) => {
  await page.locator('[data-testid^="template-card-"]', { hasText: 'Piano' }).click()
  await expect.poll(() => panelBoxMs(page), fast()).toBe(475)
  await settled(page)
  await expect(page.getByRole('dialog', { name: 'Edit Piano' })).toBeVisible()

  await page.keyboard.press('Escape')
  await expect.poll(() => panelBoxMs(page), fast()).toBe(401)
  await settled(page)
  expect(await leftoverNames(page)).toBe(0)
})

test('removing from the panel fades it in place', async ({ page }) => {
  await workout(page).click()
  await settled(page)
  await page.evaluate(() => {
    const w = window as unknown as { lent: number }
    w.lent = 0
    new MutationObserver((records) => records.forEach((r) => {
      if ((r.target as Element).hasAttribute('data-vt-src')) w.lent++
    })).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['data-vt-src'] })
  })
  await page.getByRole('button', { name: 'Remove' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await settled(page)
  expect(await page.evaluate(() => (window as unknown as { lent: number }).lent)).toBe(0)
  expect(await leftoverNames(page)).toBe(0)
})

/** The shared backdrop's opacity right now. */
const backdropOpacity = (page: Page) =>
  page.evaluate(() => Number(getComputedStyle(document.querySelector('.modal-backdrop')!).opacity))

test('the larger view reshapes in place while the backdrop fades in', async ({ page }) => {
  await workout(page).click()
  await settled(page)
  expect(await backdropOpacity(page)).toBe(0)

  await page.getByRole('button', { name: 'Larger view' }).click()
  await expect.poll(() => panelBoxMs(page), fast()).toBe(280)
  await expect.poll(async () => { const o = await backdropOpacity(page); return o > 0 && o < 1 }, fast()).toBe(true)
  await settled(page)
  await expect.poll(() => backdropOpacity(page), fast()).toBe(1)

  await page.getByRole('button', { name: 'Smaller view' }).click()
  await expect.poll(() => panelBoxMs(page), fast()).toBe(280)
  await settled(page)
  await expect.poll(() => backdropOpacity(page), fast()).toBe(0)
  expect(await leftoverNames(page)).toBe(0)
})

/** The running animations on an element: duration and first keyframe's transform. */
function runningOn(page: Page, selector: string) {
  return page.evaluate((sel) => [...document.querySelectorAll(sel)].flatMap((el) => el.getAnimations()
    .filter((a) => a.playState === 'running')
    .map((a) => ({
      ms: Number(a.effect!.getComputedTiming().duration),
      from: String((a.effect as KeyframeEffect).getKeyframes()[0]?.transform ?? ''),
    }))), selector)
}

test('arrow keys glide a block', async ({ page }) => {
  await workout(page).click()
  await settled(page)
  const id = await workout(page).getAttribute('data-instance-id')
  const sel = `[data-instance-id="${id}"]`
  const top = Number.parseFloat(await page.locator(sel).evaluate((el) => (el as HTMLElement).style.top))
  await page.keyboard.press('ArrowDown')
  await expect.poll(async () => (await runningOn(page, sel)).some((a) => a.ms === 200), fast()).toBe(true)
  await expect.poll(async () => (await runningOn(page, sel)).length, fast()).toBe(0)
  expect(Number.parseFloat(await page.locator(sel).evaluate((el) => (el as HTMLElement).style.top))).toBe(top + 32)
})

test('Backspace leaves a fading copy behind', async ({ page }) => {
  await workout(page).click()
  await settled(page)
  const id = await workout(page).getAttribute('data-instance-id')
  await page.keyboard.press('Backspace')
  await expect(page.getByTestId(`instance-${id}`)).toHaveCount(0)
  await expect(page.locator('.instance-block[inert]')).toHaveCount(1)
  await page.waitForTimeout(400)
  await expect(page.locator('.instance-block[inert]')).toHaveCount(0)
})

test('the copy slides out of its source', async ({ page }) => {
  await workout(page).click()
  await settled(page)
  const before = await page.getByTestId('day-column-1').locator('[data-instance-id]').evaluateAll((els) => els.map((e) => e.getAttribute('data-instance-id')))
  await page.keyboard.press('ControlOrMeta+d')
  await expect.poll(async () => {
    const now = await page.getByTestId('day-column-1').locator('[data-instance-id]').evaluateAll((els) => els.map((e) => e.getAttribute('data-instance-id')))
    const copy = now.find((x) => !before.includes(x))
    if (!copy) return false
    return (await runningOn(page, `[data-instance-id="${copy}"]`)).some((a) => a.ms === 200 && /^translate\(-/.test(a.from))
  }, fast()).toBe(true)
})
