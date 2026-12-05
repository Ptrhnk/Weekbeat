import { expect, test, type Page } from '@playwright/test'

/** Each test starts from a fresh seed. */
test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => indexedDB.deleteDatabase('calendizer'))
  await page.reload()
  await expect(page.getByRole('columnheader', { name: 'Po' })).toBeVisible()
})

/** An instance's start as stored in IndexedDB, bypassing what the grid draws. */
function storedStart(page: Page, id: string): Promise<number | null> {
  return page.evaluate((id) => new Promise<number | null>((resolve) => {
    const open = indexedDB.open('calendizer')
    open.onsuccess = () => {
      const get = open.result.transaction('instances').objectStore('instances').get(id)
      get.onsuccess = () => { open.result.close(); resolve(get.result?.startMin ?? null) }
    }
  }), id)
}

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

test('Cmd-click builds a group and drags them together', async ({ page }) => {
  const col = page.getByTestId('day-column-0')
  const wake = col.locator('[data-instance-id]', { hasText: 'Wake up' })
  const hygiene = col.locator('[data-instance-id]', { hasText: 'Hygiene' })

  // Plain click selects the first; Cmd/Ctrl-click adds the second → both.
  await wake.click()
  await hygiene.click({ modifiers: ['ControlOrMeta'] })
  await expect(wake).toHaveClass(/instance-block--selected/)
  await expect(hygiene).toHaveClass(/instance-block--selected/)
  await expect(page.getByText('2 selected')).toBeVisible()

  const hygieneTopBefore = (await hygiene.boundingBox())!.y
  const hid = await hygiene.getAttribute('data-instance-id')
  const storedBefore = await storedStart(page, hid!)
  const wid = await wake.getAttribute('data-instance-id')
  // Drag the wake block down; the hygiene block, selected with it, must follow.
  await dragTo(page, `[data-instance-id="${wid}"]`, '[data-testid="day-column-0"] [data-slot-start="780"]')

  await expect(async () => {
    expect((await hygiene.boundingBox())!.y).toBeGreaterThan(hygieneTopBefore)
  }).toPass()

  // The grid draws the move the moment the drop lands, before the write has
  // committed. Reloading straight away aborted that write and failed this test
  // whenever the run was quick, so wait for the stored row first.
  await expect.poll(() => storedStart(page, hid!)).toBeGreaterThan(storedBefore!)

  // The group move survives a reload.
  await page.reload()
  await expect(page.getByRole('columnheader', { name: 'Po' })).toBeVisible()
  await expect(async () => {
    expect((await page.getByTestId('day-column-0').locator('[data-instance-id]', { hasText: 'Hygiene' })
      .boundingBox())!.y).toBeGreaterThan(hygieneTopBefore)
  }).toPass()
})

test('Shift-click selects the range between the anchor and the target', async ({ page }) => {
  const col = page.getByTestId('day-column-0')
  const wake = col.locator('[data-instance-id]', { hasText: 'Wake up' })        // 09:00
  const breakfast = col.locator('[data-instance-id]', { hasText: 'Breakfast' })  // 09:30 (between)
  const hygiene = col.locator('[data-instance-id]', { hasText: 'Hygiene' })      // 10:00

  await wake.click()                                  // anchor
  await hygiene.click({ modifiers: ['Shift'] })       // range Monday 09:00..10:00
  await expect(wake).toHaveClass(/instance-block--selected/)
  await expect(breakfast).toHaveClass(/instance-block--selected/)   // in between
  await expect(hygiene).toHaveClass(/instance-block--selected/)
  await expect(page.getByText('3 selected')).toBeVisible()
})

test('Lasso over the grid selects the instances it covers', async ({ page }) => {
  const col = page.getByTestId('day-column-0')
  const wake = col.locator('[data-instance-id]', { hasText: 'Wake up' })
  const box = (await col.boundingBox())!

  // The day now opens straight onto the morning stack, so a marquee cannot start
  // at the top of the column without pressing a block. Start in the empty
  // afternoon and drag up through the stack instead.
  await page.mouse.move(box.x + box.width / 2, box.y + 530)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y + 300, { steps: 4 })
  await page.mouse.move(box.x + box.width / 2, box.y + 4, { steps: 6 })
  await page.mouse.up()

  await expect(wake).toHaveClass(/instance-block--selected/)
  await expect(page.getByText(/selected/)).toBeVisible()
})

test('Cmd/Ctrl+D duplicates the selected instance to the next day', async ({ page }) => {
  const monday = page.getByTestId('day-column-0')
  const workout = monday.locator('[data-instance-id]', { hasText: 'Workout' })
  await workout.click() // select (opens editor → keyboard target)
  await page.keyboard.press('ControlOrMeta+d')

  await expect(monday.getByText('Workout')).toHaveCount(1) // original stays
  await expect(page.getByTestId('day-column-1').getByText('Workout')).toHaveCount(1) // copy on Tuesday

  // The copy is now focused, so a second press walks it to Wednesday.
  await page.keyboard.press('ControlOrMeta+d')
  await expect(page.getByTestId('day-column-2').getByText('Workout')).toHaveCount(1)
  await expect(monday.getByText('Workout')).toHaveCount(1) // still just one on Monday
})

test('Cmd/Ctrl+Z undoes an edit and Shift+Z redoes it', async ({ page }) => {
  const monday = page.getByTestId('day-column-0')
  const workout = monday.locator('[data-instance-id]', { hasText: 'Workout' })
  const topBefore = (await workout.boundingBox())!.y

  await workout.click()
  await page.keyboard.press('ArrowDown') // move +30 min
  await expect(async () => {
    expect((await workout.boundingBox())!.y).toBeGreaterThan(topBefore)
  }).toPass()

  await page.keyboard.press('ControlOrMeta+z') // undo → back to the start
  await expect(async () => {
    expect((await workout.boundingBox())!.y).toBeLessThanOrEqual(topBefore)
  }).toPass()

  await page.keyboard.press('ControlOrMeta+Shift+z') // redo → moved again
  await expect(async () => {
    expect((await workout.boundingBox())!.y).toBeGreaterThan(topBefore)
  }).toPass()
})

test('two quick moves undo one at a time, with no waiting', async ({ page }) => {
  const workout = page.getByTestId('day-column-0').locator('[data-instance-id]', { hasText: 'Workout' })
  const id = (await workout.getAttribute('data-instance-id'))!
  const start = (await storedStart(page, id))!

  await workout.click()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => storedStart(page, id)).toBe(start + 30)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => storedStart(page, id)).toBe(start)
})

test('Alt-dragging an instance duplicates it, leaving the original', async ({ page }) => {
  const monday = page.getByTestId('day-column-0')
  await expect(monday.getByText('Workout')).toHaveCount(1)

  const workout = monday.locator('[data-instance-id]', { hasText: 'Workout' })
  const from = (await workout.boundingBox())!
  const to = (await page.locator('[data-testid="day-column-2"] [data-slot-start="660"]').boundingBox())!

  // Alt goes down *after* the drag has started, driving the keydown listener
  // directly. Pressing it beforehand relies on the page holding focus at that
  // instant, which under parallel workers it intermittently does not — the key
  // is dropped, the drop reads as a plain move, and the original vanishes.
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2 + 10, { steps: 5 })
  await page.keyboard.down('Alt')
  // The copy cursor is the app confirming it saw the key, so the drop cannot
  // race ahead of it.
  await expect(page.locator('body.alt-drag')).toHaveCount(1)
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 })
  await page.mouse.up()
  await page.keyboard.up('Alt')

  // Original stays on Monday; a copy appears on Wednesday.
  await expect(monday.getByText('Workout')).toHaveCount(1)
  await expect(page.getByTestId('day-column-2').getByText('Workout')).toHaveCount(1)
})

test('arrow keys move the selected instance, Backspace removes it', async ({ page }) => {
  const monday = page.getByTestId('day-column-0')
  const workout = monday.locator('[data-instance-id]', { hasText: 'Workout' })
  const topBefore = (await workout.boundingBox())!.y

  await workout.click() // opens the editor → this instance is the keyboard target
  await page.keyboard.press('ArrowDown') // +30 min
  await expect(async () => {
    expect((await workout.boundingBox())!.y).toBeGreaterThan(topBefore)
  }).toPass()

  await page.keyboard.press('ArrowRight') // move to Tuesday
  await expect(monday.getByText('Workout')).toHaveCount(0)
  await expect(page.getByTestId('day-column-1').getByText('Workout')).toHaveCount(1)

  await page.keyboard.press('Backspace') // remove it
  await expect(page.getByTestId('day-column-1').getByText('Workout')).toHaveCount(0)
})

test('dragging an instance moves the block itself, with nothing floating over it', async ({ page }) => {
  const workout = page.getByTestId('day-column-0').locator('[data-instance-id]', { hasText: 'Workout' })
  const a = (await workout.boundingBox())!

  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 40, { steps: 5 })
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2 + 128, { steps: 5 }) // four rows

  // The block has walked down the column, the way an arrow-key move would leave
  // it: no landing outline underneath, no ghost on the cursor, not dimmed.
  await expect(async () => {
    expect((await workout.boundingBox())!.y).toBeGreaterThan(a.y + 100)
  }).toPass()
  await expect(page.locator('.drop-indicator')).toHaveCount(0)
  await expect(page.locator('.drag-ghost--block')).toHaveCount(0)

  // Letting go performs the move the grid was already showing.
  await page.mouse.up()
  await expect(async () => {
    expect((await workout.boundingBox())!.y).toBeCloseTo(a.y + 128, -1)
  }).toPass()
})

test('template editor saves the name on Save', async ({ page }) => {
  const piano = page.locator('[data-testid^="template-card-"]', { hasText: 'Piano' })
  await piano.click()

  await page.getByLabel('Name').fill('Pianko')
  await page.getByRole('button', { name: 'Save' }).click()

  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('[data-testid^="template-card-"]', { hasText: 'Pianko' })).toHaveCount(1)
})

test('a click away abandons the edit rather than applying it', async ({ page }) => {
  await page.locator('[data-testid^="template-card-"]', { hasText: 'Piano' }).click()
  await page.getByLabel('Name').fill('Pianko')
  // Click away on empty space — not another editable — closes the panel. The
  // editor is a wide centred modal, so press below the activity list, clear
  // of it, rather than on a grid slot it may cover.
  const viewport = page.viewportSize()!
  await page.mouse.click(100, viewport.height - 20)

  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('[data-testid^="template-card-"]', { hasText: 'Piano' })).toHaveCount(1)
  await expect(page.locator('[data-testid^="template-card-"]', { hasText: 'Pianko' })).toHaveCount(0)
})

test('clicking another card switches the editor to it', async ({ page }) => {
  await page.locator('[data-testid^="template-card-"]', { hasText: 'Piano' }).click()
  await expect(page.getByLabel('Name')).toHaveValue('Piano')

  await page.locator('[data-testid^="template-card-"]', { hasText: 'Book' }).click()
  await expect(page.getByLabel('Name')).toHaveValue('Book')
})

test('the block card floats; its larger view opens centred over the week', async ({ page }) => {
  await page.getByTestId('day-column-0').locator('[data-instance-id]', { hasText: 'Hygiene' }).click()
  const card = page.getByRole('dialog', { name: /options/ })
  // The backdrop is always mounted, so it can fade; --on is whether it shows.
  await expect(page.locator('.modal-backdrop--on')).toHaveCount(0)
  await card.getByRole('button', { name: 'Larger view' }).click()
  await expect(page.locator('.modal-backdrop--on')).toHaveCount(1)
  const box = (await card.boundingBox())!
  const viewport = page.viewportSize()!
  expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThan(2)
  expect(Math.abs(box.y + box.height / 2 - viewport.height / 2)).toBeLessThan(2)
})

test('the activity editor opens centred over the week', async ({ page }) => {
  await page.locator('[data-testid^="template-card-"]', { hasText: 'Piano' }).click()
  const dialog = page.getByRole('dialog', { name: 'Edit Piano' })
  const box = (await dialog.boundingBox())!
  const viewport = page.viewportSize()!
  expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThan(2)
  expect(Math.abs(box.y + box.height / 2 - viewport.height / 2)).toBeLessThan(2)
})

test('the larger view leaves the board shortcuts off, so keys work on the text', async ({ page }) => {
  const monday = page.getByTestId('day-column-0')
  const workout = monday.locator('[data-instance-id]', { hasText: 'Workout' })
  const id = (await workout.getAttribute('data-instance-id'))!
  const start = await storedStart(page, id)
  const countBefore = await page.locator('[data-instance-id]').count()

  await workout.click()
  await page.getByRole('button', { name: 'Larger view' }).click()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ControlOrMeta+d')
  await page.keyboard.press('Backspace')
  await page.waitForTimeout(300)
  expect(await storedStart(page, id)).toBe(start)
  await expect(page.locator('[data-instance-id]')).toHaveCount(countBefore)

  // Back in the small card, arrows move the block again.
  await page.getByRole('button', { name: 'Smaller view' }).click()
  await page.keyboard.press('ArrowDown')
  await expect.poll(() => storedStart(page, id)).toBe(start! + 30)
})

test('the undo button takes back "repeat every day", and it stays undone', async ({ page }) => {
  const count = () => page.locator('[data-instance-id]').count()
  // The header shows before the week's blocks do; count once they are in.
  await expect(page.getByTestId('day-column-0').locator('[data-instance-id]', { hasText: 'Workout' })).toBeVisible()
  const before = await count()
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled()
  await page.getByTestId('day-column-0').locator('[data-instance-id]', { hasText: 'Workout' }).click()
  await page.getByRole('button', { name: 'Repeat every day' }).click()
  await expect.poll(count).toBeGreaterThan(before)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect.poll(count).toBe(before)
  await page.waitForTimeout(600)
  expect(await count()).toBe(before)
  await page.getByRole('button', { name: 'Redo' }).click()
  await expect.poll(count).toBeGreaterThan(before)
})
