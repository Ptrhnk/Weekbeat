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

type Box = { x: number; y: number; width: number; height: number }
const centre = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })

/** Presses on a block and starts dragging it; returns where the pointer went down. */
async function pickUp(page: Page, box: Box) {
  const at = centre(box)
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  await page.mouse.move(at.x + 10, at.y + 10, { steps: 4 })
  return at
}

async function workoutId(page: Page) {
  const id = (await workout(page).getAttribute('data-instance-id'))!
  return { id, sel: `[data-instance-id="${id}"]` }
}

test('a dragged block follows the pointer and settles into its slot', async ({ page }) => {
  const { id, sel } = await workoutId(page)
  const block = page.locator(sel)
  const from = (await block.boundingBox())!
  const slot = (await page.locator('[data-testid="day-column-2"] [data-slot-start="1080"]').boundingBox())!
  const at = await pickUp(page, from)
  // Aim the block's corner 10 px short of the slot's on both axes.
  const dx = slot.x - from.x - 10
  const dy = slot.y - from.y - 10
  await page.mouse.move(at.x + dx, at.y + dy, { steps: 10 })

  await expect(page.getByTestId('day-column-0').locator(sel)).toHaveAttribute('data-dragging')
  const mid = (await block.boundingBox())!
  expect(Math.abs(mid.x - from.x - dx)).toBeLessThanOrEqual(1)
  expect(Math.abs(mid.y - from.y - dy)).toBeLessThanOrEqual(1)
  await expect(block.locator('.instance-block__time')).toHaveText(/^18:00–/)

  await page.mouse.up()
  await expect.poll(async () => (await runningOn(page, sel)).some((a) => a.ms === 160), fast()).toBe(true)
  await expect(page.getByTestId('day-column-2').getByTestId(`instance-${id}`)).toBeVisible()
  await expect.poll(async () => (await runningOn(page, sel)).length, fast()).toBe(0)
  const column = (await page.getByTestId('day-column-2').boundingBox())!
  const landed = (await block.boundingBox())!
  const rows = (landed.y - column.y) / 32
  expect(Math.abs(rows - Math.round(rows)) * 32).toBeLessThanOrEqual(1)
})

test("a dragged block paints over other days' blocks", async ({ page }) => {
  const { id, sel } = await workoutId(page)
  const from = (await page.locator(sel).boundingBox())!
  // A Tuesday block whose centre is in view, not under the sticky day header.
  const other = await page.evaluate(() => {
    for (const el of document.querySelectorAll('[data-testid="day-column-1"] [data-instance-id]')) {
      const r = el.getBoundingClientRect()
      const c = { x: r.left + r.width / 2, y: r.top + r.height / 2 }
      if (document.elementFromPoint(c.x, c.y)?.closest('[data-instance-id]') === el) return c
    }
    return null
  })
  if (!other) throw new Error('no Tuesday block in view')
  const at = await pickUp(page, from)
  await page.mouse.move(other.x, other.y, { steps: 10 })
  expect(at).toBeTruthy()
  const top = await page.evaluate(({ x, y }) =>
    // The first block in the paint order there; dnd-kit's empty overlay wrapper sits above all.
    document.elementsFromPoint(x, y).find((e) => e.closest('[data-instance-id]'))?.closest('[data-instance-id]')?.getAttribute('data-instance-id'), other)
  expect(top).toBe(id)
  await page.keyboard.press('Escape')
  await page.mouse.up()
})

test('Escape mid-drag glides the block home', async ({ page }) => {
  const { sel } = await workoutId(page)
  const block = page.locator(sel)
  const from = (await block.boundingBox())!
  const at = await pickUp(page, from)
  await page.mouse.move(at.x + 150, at.y + 90, { steps: 8 })
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await runningOn(page, sel)).some((a) => a.ms === 160), fast()).toBe(true)
  await expect.poll(async () => (await runningOn(page, sel)).length, fast()).toBe(0)
  await page.mouse.up()
  const home = (await block.boundingBox())!
  expect(Math.abs(home.x - from.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(home.y - from.y)).toBeLessThanOrEqual(1)
})

test('Option-drag keeps the original in place and drags the duplicate', async ({ page }) => {
  const { id, sel } = await workoutId(page)
  const block = page.locator(sel)
  const from = (await block.boundingBox())!
  const column = (await page.getByTestId('day-column-0').boundingBox())!
  const tuesdayBefore = await page.getByTestId('day-column-1').locator('[data-instance-id]', { hasText: 'Workout' }).count()

  await page.keyboard.down('Alt')
  const at = await pickUp(page, from)
  await page.mouse.move(at.x + column.width, at.y, { steps: 10 })

  const standIn = page.locator(`[data-instance-id="copy:${id}"]`)
  await expect(standIn).toHaveAttribute('data-dragging')
  const still = (await block.boundingBox())!
  expect(Math.abs(still.x - from.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(still.y - from.y)).toBeLessThanOrEqual(1)
  const flying = (await standIn.boundingBox())!
  expect(Math.abs(flying.x - from.x - column.width)).toBeLessThanOrEqual(1)

  // The stand-in hands over to the copy: no fading ghost of it is left behind.
  await page.evaluate(() => {
    const w = window as unknown as { ghosts: number }
    w.ghosts = 0
    new MutationObserver((records) => records.forEach((r) => r.addedNodes.forEach((n) => {
      if (n instanceof HTMLElement && n.matches('.instance-block[inert]:not([data-instance-id])')) w.ghosts++
    }))).observe(document.body, { childList: true, subtree: true })
  })
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await expect(page.getByTestId('day-column-1').locator('[data-instance-id]', { hasText: 'Workout' })).toHaveCount(tuesdayBefore + 1)
  await expect(page.getByTestId('day-column-0').getByTestId(`instance-${id}`)).toBeVisible()
  await expect(page.locator('[data-instance-id^="copy:"]')).toHaveCount(0)
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => (window as unknown as { ghosts: number }).ghosts)).toBe(0)
})

test('a resized edge follows the pointer and settles into the slot', async ({ page }) => {
  const { id, sel } = await workoutId(page)
  const block = page.locator(sel)
  const before = (await block.boundingBox())!
  const time = (await block.locator('.instance-block__time').textContent())!
  const end = time.split('–')[1]!
  const [h, m] = end.split(':').map(Number)
  const later = `${String(h! + Math.floor((m! + 30) / 60)).padStart(2, '0')}:${String((m! + 30) % 60).padStart(2, '0')}`

  const handle = (await page.getByTestId(`resize-${id}`).boundingBox())!
  const at = centre(handle)
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  await page.mouse.move(at.x, at.y + 20, { steps: 5 })

  await expect(block).toHaveAttribute('data-resizing')
  expect(Math.abs((await block.boundingBox())!.height - before.height - 20)).toBeLessThanOrEqual(1)
  await expect(block.locator('.instance-block__time')).toHaveText(new RegExp(`–${later}$`))

  await page.mouse.up()
  await expect.poll(async () => (await runningOn(page, sel)).some((a) => a.ms === 160), fast()).toBe(true)
  // Its own settle only: the board's glide leaves a released resize alone.
  expect((await runningOn(page, sel)).some((a) => a.ms === 200)).toBe(false)
  await expect.poll(async () => (await runningOn(page, sel)).length, fast()).toBe(0)
  expect(Math.abs((await block.boundingBox())!.height - before.height - 32)).toBeLessThanOrEqual(1)
})

const columnWidth = (page: Page) =>
  page.locator('.palette-wrap').evaluate((el) => el.getBoundingClientRect().width)

test('the activity column animates between full, rail and hidden', async ({ page }) => {
  const wrap = page.locator('.palette-wrap')
  await page.getByRole('button', { name: 'collapse activity list' }).click()
  await expect.poll(async () => { const w = await columnWidth(page); return w > 74 && w < 190 }, fast()).toBe(true)
  await expect.poll(() => columnWidth(page), fast()).toBeCloseTo(74, 0)

  await page.getByRole('button', { name: 'hide activity list' }).click()
  await expect.poll(async () => { const w = await columnWidth(page); return w > 0 && w < 74 }, fast()).toBe(true)
  await expect.poll(() => columnWidth(page), fast()).toBe(0)
  await expect(wrap).toHaveAttribute('inert', '')

  await page.getByRole('button', { name: 'show activity list' }).click()
  await expect.poll(() => columnWidth(page), fast()).toBeCloseTo(74, 0)
  await expect(wrap).not.toHaveAttribute('inert')
})

test('dragging the seam never animates', async ({ page }) => {
  const grip = (await page.locator('.palette-seam__grip').boundingBox())!
  // Well below the carets in the seam's middle.
  const at = { x: grip.x + grip.width / 2, y: grip.y + 40 }
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  await page.mouse.move(at.x + 30, at.y, { steps: 4 })
  expect(await page.locator('.palette-wrap').evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s')
  await page.mouse.up()
})
