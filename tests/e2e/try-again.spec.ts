import { expect, test, type Page } from '@playwright/test'
import { bar, calibrate, clear, fits, open, play, progress, run, space, start, starts, visit } from './visit'

test.describe.configure({ mode: 'parallel' })

const retry = (page: Page) => page.locator('#retry')
const names = (page: Page) => page.locator('#again:visible, #slow:visible').evaluateAll(all =>
  all.map(node => [node.textContent!.trim(), node.getAttribute('aria-label'), node.getAttribute('aria-pressed')]))
const round = (slow = false) => [['Again', 'Again (Replay)', null], ['Slower', null, String(slow)]]
const answered = (slow = false) => [['Hear it again', 'Hear it again', null], [slow ? 'Try at normal speed' : 'Try slower', null, null]]
const tempo = async (page: Page) => 60_000 / Number((await progress(page, 'garden-pulse')).used.at(-1)!.slice(5))

// The beat, the places of the right taps, the end of the round and the length of its replay, all in ms.
const activities = [
  ['Walk with the beetle', 'Echo the woodpecker', async () => ({ beat: 750, taps: bar([4,5,6,7], 0, 750), end: 6100, replay: 6000 })],
  ['Echo the woodpecker', 'Concert', async () => ({ beat: 750, taps: bar([0,1,3], 6000, 750), end: 9100, replay: 18_100 })],
  ['Keep the beat', 'Easier walk', async (page: Page) => {
    const beat = await tempo(page)
    return { beat, taps: bar([0,1,2,3,4,5,6,7], 4 * beat, beat), end: 12 * beat + 100, replay: 12 * beat }
  }],
  ['Echo the rhythm', 'Two steps at a time', async () => ({
    beat: 750, taps: [...bar([0,2,3], 6000, 750), ...bar([0,2,3], 14_400, 600)], end: 16_900, replay: 9000,
  })],
] as const

for (const [name, second, timing] of activities) {
  test(`${name} offers Try again during and after the replay of a miss`, async ({ page }) => {
    await open(page)
    await calibrate(page, space, 'keyboard')
    await visit(page, name)
    await start(page, name)
    const { beat, taps, end, replay } = await timing(page)
    expect(await names(page)).toEqual(round())
    await expect(retry(page)).toBeHidden()
    // Every new attempt sounds its first steps on the beat.
    const begins = async (spacing: number, slow = false) => {
      await expect(page.locator('#instruction')).toBeHidden()
      await expect(page.locator('#verdict')).toBeHidden()
      await expect(retry(page)).toBeHidden()
      await expect(page.locator('#steps')).toBeVisible()
      await expect(page.locator('#stump')).toBeFocused()
      expect(await names(page)).toEqual(round(slow))
      await run(page, 2 * spacing + 100)
      const steps = await starts(page, 'step')
      for (const i of [1, 2]) expect(Math.abs(steps[i]! - steps[0]! - i * spacing)).toBeLessThanOrEqual(1)
      expect(steps).toHaveLength(3)
    }

    await play(page, space, taps.slice(0, 1), end)
    await expect(page.locator('#verdict')).toHaveText('Not quite')
    await expect(retry(page)).toBeVisible()
    await expect(retry(page)).toHaveClass('leaf')
    await expect(page.locator('#next')).toBeHidden()
    expect(await names(page)).toEqual(answered())
    // A late tap stays on the stump, during the replay and on the result.
    await expect(page.locator('#stump')).toBeFocused()
    await page.keyboard.press('Space')
    await expect(page.locator('#verdict')).toHaveText('Not quite')
    await clear(page)
    await retry(page).click()
    await begins(beat)

    await play(page, space, [], end - 2 * beat - 100)
    await run(page, replay)
    await expect(page.locator('#next')).toHaveText(second)
    await expect(page.locator('#next')).not.toHaveClass(/leaf/)
    await expect(page.locator('#onward')).toBeHidden()
    await page.keyboard.press('Space')
    await expect(page.locator('#next')).toBeVisible()

    // Hear it again and R only replay.
    for (const replayAgain of [() => page.click('#again'), () => page.keyboard.press('r')]) {
      await replayAgain()
      await expect(page.locator('#verdict')).toHaveText('Not quite')
      await expect(page.locator('#steps')).toBeHidden()
      await expect(retry(page)).toBeVisible()
      await run(page, replay)
      await expect(page.locator('#next')).toBeVisible()
    }
    await clear(page)
    await retry(page).click()
    await begins(beat)

    // The speed button, by S during the replay and by a click on the result.
    await run(page, end - 2 * beat - 100)
    await expect(page.locator('#verdict')).toHaveText('Not quite')
    await clear(page)
    await page.keyboard.press('s')
    await begins(2 * beat, true)
    await run(page, 2 * end + 2 * replay)
    expect(await names(page)).toEqual(answered(true))
    await clear(page)
    await page.click('#slow')
    await begins(beat)

    // Pause hides the button, and so does Mute.
    await run(page, end - 2 * beat - 100)
    await expect(retry(page)).toBeVisible()
    await page.click('#pause-toggle')
    await expect(retry(page)).toBeHidden()
    await page.click('#mute')
    await page.click('#pause-toggle')
    await expect(retry(page)).toBeHidden()
  })

  test(`${name} has no Try again after Right or Play with me`, async ({ page }) => {
    await open(page)
    await calibrate(page, space, 'keyboard')
    await visit(page, name)
    await start(page, name)
    const { taps, end } = await timing(page)
    await play(page, space, taps, end)
    await expect(page.locator('#verdict')).toHaveText('Right')
    const settled = async () => {
      await expect(page.locator('#next')).toBeVisible()
      await expect(page.locator('#next')).toHaveClass('leaf')
      await expect(retry(page)).toBeHidden()
      expect(await names(page)).toEqual(answered())
      const level = name === 'Keep the beat' || name === 'Echo the rhythm'
      await expect(page.locator('#onward')).toBeVisible({ visible: level })
    }
    await settled()
    await page.click('#assist')
    await run(page, end)
    await settled()
    await page.click('#again')
    await expect(retry(page)).toBeHidden()
  })
}

test('Find the bird keeps Again and Slower after an answer', async ({ page }) => {
  await open(page)
  await visit(page, 'Find the bird')
  await start(page)
  await run(page, 2400)
  await page.click('#first')
  await page.keyboard.press('1')
  await page.click('#choose')
  await expect(page.locator('#verdict')).toBeVisible()
  expect(await names(page)).toEqual(round())
  await expect(retry(page)).toBeHidden()
  await run(page, 9000)
  await expect(page.locator('#next')).toBeVisible()
  // A bird result never had Slower.
  expect(await names(page)).toEqual([['Again', 'Again', null]])
  await expect(retry(page)).toBeHidden()
})

test('a missed Echo the rhythm fits three screens, also with Try at normal speed', async ({ page }) => {
  await open(page)
  await calibrate(page, space, 'keyboard')
  await visit(page, 'Echo the rhythm')
  await start(page)
  await play(page, space, bar([.3, 1, 2, 2.7], 6000, 750), 18_000)
  await expect(retry(page)).toBeVisible()
  await fits(page, '#graph')
  await run(page, 9000)
  await expect(page.locator('#next')).toHaveText('Two steps at a time')
  await fits(page, '#graph')
  await page.click('#slow')
  await play(page, space, bar([.3, 1, 2, 2.7], 12_000, 1500), 35_000)
  await expect(page.locator('#slow')).toHaveText('Try at normal speed')
  await expect(page.locator('#next')).toBeHidden()
  await fits(page, '#graph')
  await run(page, 18_000)
  await expect(page.locator('#next')).toBeVisible()
  await fits(page, '#graph')
})

for (const [name, times, end, second] of [
  ['Echo the rhythm', bar([0, 1.4, 3], 14_400, 600), 17_100, 'Next rhythm'],
  ['Echo the woodpecker', bar([0, 1.4, 3], 6000, 750), 9100, 'Concert'],
] as const) {
  test(`an unscored ${name} fits three screens, also with Try at normal speed`, async ({ page }) => {
    await open(page)
    await visit(page, name)
    await start(page)
    await play(page, space, [...times], end)
    await expect(page.locator('#verdict')).toHaveText('Not scored')
    await fits(page, '#graph')
    await run(page, 18_200)
    await expect(page.locator('#next')).toHaveText(second)
    await fits(page, '#graph')
    await page.click('#slow')
    await play(page, space, times.map(time => 2 * time - 50), 2 * end)
    await run(page, 36_400)
    await expect(page.locator('#slow')).toHaveText('Try at normal speed')
    await expect(page.locator('#set-timing')).toBeVisible()
    await fits(page, '#graph')
    await page.screenshot({ path: test.info().outputPath('result.png') })
  })
}
