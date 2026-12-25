import { expect, type Page } from '@playwright/test'
import type { Saved } from '../../src/progress'
import {
  bar, birds, calibrate, caption, captionIsClear, clear, enter, listen, open, play, run, space, starts, targetsAreClear, toConcert, test,
} from './visit'

test.describe.configure({ mode: 'parallel' })

const day = (n: number, hour = 10) => new Date(2026, 2, 1 + n, hour)
const saved = (page: Page): Promise<Saved> => page.evaluate(() => JSON.parse(localStorage.getItem('sound-garden') ?? '{}'))
const review = (page: Page) => page.getByRole('button', { name: 'Review', exact: true })
const onward = (page: Page) => page.locator('#onward')

async function first(page: Page) {
  await page.clock.setFixedTime(day(0))
  await open(page)
}

// Every return is silent until Listen.
async function back(page: Page, date?: Date) {
  if (date) await page.clock.setFixedTime(date)
  await page.reload()
  await run(page, 5000)
  await expect(caption(page)).toHaveText("Want to hear who's here?")
  expect(await page.evaluate(() => window.sounds)).toEqual([])
  await listen(page)
}

async function answer(page: Page, window: 'first' | 'second') {
  await run(page, 2400)
  await page.click('#' + window)
  if (await page.locator('.left').isEnabled()) await page.keyboard.press('1')
  await page.click('#choose')
  await run(page, 6000)
}

async function clearSiteData(page: Page) {
  const devtools = await page.context().newCDPSession(page)
  await devtools.send('Storage.clearDataForOrigin', { origin: new URL(page.url()).origin, storageTypes: 'all' })
}

test('an unfinished set, its answers and the vibration choice return, and a heard item is replaced', async ({ page }) => {
  await first(page)
  await page.getByRole('switch').check()
  await birds(page)
  await enter(page, '#onward', 'Find the bird')
  await answer(page, 'first')
  await page.click('#next')
  await run(page, 2400)
  const before = (await saved(page)).birds!
  expect(before.trials).toHaveLength(1)
  expect(before.used).toHaveLength(2)

  await back(page)
  await expect(page.getByRole('switch')).toBeChecked()
  expect((await saved(page)).birds).toEqual(before)
  await expect(review(page)).toBeHidden()
  await expect(onward(page)).toHaveText('Find the bird')
  await enter(page, '#onward', 'Find the bird')
  const after = (await saved(page)).birds!
  expect(after.trials).toEqual(before.trials)
  expect(after.used.slice(0, 2)).toEqual(before.used)
  expect(before.used).not.toContain(after.used[2])
  await answer(page, 'first')
  expect((await saved(page)).birds!.trials).toHaveLength(2)
})

test('a finished stage stays finished after a reload', async ({ page }) => {
  await first(page)
  await birds(page)
  await enter(page, '#onward', 'Find the bird')
  for (let i = 0; i < 6; i++) {
    if (i) await page.click('#next')
    await answer(page, 'first')
  }
  await expect(page.locator('#next')).toHaveText('Mastered · Play again')
  await back(page)
  expect((await saved(page)).birds!.mastered).toBe(true)
  await enter(page, '#onward', 'Find the bird')
  await answer(page, 'first')
  await expect(page.locator('#next')).toHaveText('Mastered · Play again')
})

test('the mix returns with its mute, solo and swap', async ({ page }) => {
  await first(page)
  await toConcert(page)
  await page.click('#assist')
  await run(page, 17_000)
  await enter(page, '#next', 'Mix')
  await run(page, 3500)
  await page.getByRole('button', { name: 'Mute cello' }).click()
  await page.getByRole('button', { name: 'Solo woodpecker' }).click()
  await page.getByRole('button', { name: 'Woodpecker', exact: true }).click()
  await page.getByRole('button', { name: 'Swap' }).click()
  await run(page, 3100)

  await back(page)
  await expect(onward(page)).toHaveText('Mix')
  await clear(page)
  await enter(page, '#onward', 'Mix')
  await expect(page.getByRole('button', { name: 'Unmute cello' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Solo woodpecker' })).toHaveAttribute('aria-pressed', 'true')
  await run(page, 5900)
  const steps = await starts(page, 'step')
  const knocks = await starts(page, 'knock')
  expect(knocks.map(at => (at - steps[0]!) / 750)).toEqual([4, 6])
})

test('entry offers one bird review a day, a miss leads to an easier retry and a new example next session', async ({ page }) => {
  await first(page)
  await birds(page)
  await back(page, day(0, 23))
  await expect(review(page)).toBeHidden()

  await back(page, day(1, 0))
  await expect(caption(page)).toHaveText('The birds have a new call. Try Review.')
  await enter(page, '#onward', 'Review: Find the bird')
  await run(page, 2400)
  await expect(caption(page)).toHaveText('Which window had the call?')
  await expect(page.locator('.left')).toBeDisabled()
  await page.click('#second')
  await page.click('#choose')
  await run(page, 2400)
  await expect(page.locator('#next')).toHaveText('Easier retry')
  await page.click('#next')
  await run(page, 3200)
  await page.click('#first')
  await page.click('#choose')
  await run(page, 3200)
  await expect(page.locator('#next')).toHaveText('Find the bird')
  const missed = await saved(page)
  expect(missed.birds!.trials).toEqual([])
  expect(missed.reviews!['Stage 1']!.due).toEqual(['2026-03-02', '2026-03-04', '2026-03-08'])

  await back(page, day(1, 22))
  await expect(review(page)).toBeHidden()

  // Overdue: one round, with a new example, and none of the others on the same day.
  await back(page, day(12))
  await enter(page, '#onward', 'Review: Find the bird')
  const used = (await saved(page)).birds!.used
  expect(new Set(used).size).toBe(2)
  await answer(page, 'first')
  await expect(caption(page)).toHaveText('The second window held silence. The bird sang G.')
  await back(page)
  await expect(review(page)).toBeHidden()

  await back(page, day(13))
  await enter(page, '#onward', 'Review: Find the bird')
  await run(page, 5400)
  await expect(caption(page)).toHaveText('Which bird sang it back?')
  await expect(page.locator('#windows')).toBeHidden()
  await page.keyboard.press('1')
  await page.click('#choose')
  await run(page, 900)
  await expect(page.locator('#next')).toHaveText('Find the bird')
  expect((await saved(page)).reviews!['Stage 1']!.due).toEqual(['2026-03-08'])
})

test('a due pulse review walks at two speeds, and a reload between them keeps the first', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.length) return
    localStorage.setItem('sound-garden', JSON.stringify({
      pulse: { used: ['walk-84'], trials: [], mastered: false },
      reviews: { 'Stage 2': { completed: '2026-03-01', due: ['2026-03-08'], last: '2026-03-04', step: 0, missed: false } },
    }))
  })
  await page.clock.setFixedTime(day(7))
  await open(page)
  async function walk() {
    await calibrate(page, space, 'keyboard')
    await enter(page, '#onward', 'Review: Keep the beat')
    const beat = 60000 / Number((await saved(page)).pulse!.used.at(-1)!.slice(5))
    await play(page, space, bar([0,1,2,3,4,5,6,7], 4 * beat, beat), 12 * beat + 150)
    await expect(caption(page)).toContainText('You walked with the beetle.')
    return 60000 / beat
  }
  const slow = await walk()
  await expect(page.locator('#next')).toHaveText('Next walk')
  await back(page)
  const quick = await walk()
  expect(quick - slow).toBeGreaterThanOrEqual(12)
  await expect(page.locator('#next')).toHaveText('Keep the beat')
  const { reviews, pulse } = await saved(page)
  expect(reviews!['Stage 2']!.due).toEqual([])
  expect(pulse!.trials).toEqual([])
})

test('clearing site data makes the next visit a first visit', async ({ page }) => {
  await first(page)
  await page.getByRole('switch').check()
  await birds(page)
  await enter(page, '#onward', 'Find the bird')
  await page.click('#guide')
  await expect(page.getByText("Clearing this site's data resets the garden.")).toBeVisible()
  await clearSiteData(page)
  await back(page, day(5))
  await expect(caption(page)).toHaveText('Comfortable? Try it again or wake the birds.')
  await expect(page.locator('#wake')).toBeVisible()
  await expect(onward(page)).toBeHidden()
  await expect(page.getByRole('switch')).not.toBeChecked()
  expect(await saved(page)).toEqual({})
})

test('site data cleared in an open garden stays cleared after the next presses', async ({ page }) => {
  await first(page)
  await page.getByRole('switch').check()
  await birds(page)
  await enter(page, '#onward', 'Find the bird')
  await answer(page, 'first')
  expect(Object.keys(await saved(page)).sort()).toEqual(['birds', 'place', 'played', 'reviews', 'stats', 'vibration'])
  await clearSiteData(page)
  await page.click('#next')
  await answer(page, 'first')
  await page.getByRole('switch').uncheck()
  await page.getByRole('switch').check()
  expect(await page.evaluate(() => localStorage.length)).toBe(0)

  await back(page, day(5))
  await expect(page.locator('#wake')).toBeVisible()
  await expect(review(page)).toBeHidden()
  await expect(onward(page)).toBeHidden()
  await expect(page.getByRole('switch')).not.toBeChecked()
  await birds(page)
  expect((await saved(page)).reviews!['Stage 1']!.completed).toBe('2026-03-06')
})

test('a reload during the first Stage 3 round brings the teaching bar back', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.length) localStorage.setItem('sound-garden', JSON.stringify({ place: 'Stage 3' }))
  })
  await first(page)
  await enter(page, '#onward', 'Echo the rhythm')
  await run(page, 1500)
  await back(page)
  await enter(page, '#onward', 'Echo the rhythm')
  await run(page, 10_000)
  await expect(caption(page)).toHaveText('That arrangement is a rhythm. The silent step is a rest.')
})

for (const width of [360, 1280]) {
  test(`the review offer and its window question stay clear at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await first(page)
    await birds(page)
    await back(page, day(1))
    await captionIsClear(page)
    await targetsAreClear(page)
    await page.screenshot({ path: test.info().outputPath('offer.png') })
    await enter(page, '#onward', 'Review: Find the bird')
    await run(page, 2400)
    await page.click('#first')
    await captionIsClear(page)
    await targetsAreClear(page)
    await page.screenshot({ path: test.info().outputPath('window.png') })
  })
}
