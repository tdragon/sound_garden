import { expect, test } from '@playwright/test'
import {
  bar, birds, calibrate, caption, captionIsClear, clear, open, opening, play, progress, run, space, starts, targetsAreClear, touch,
} from './visit'

test.describe.configure({ mode: 'parallel' })

test.describe('stump touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 800 } })

  test('touch walks into the woodpecker echo, hears an extra knock at half speed, then leaves the rest', async ({ page }) => {
    await open(page)
    await birds(page)
    await calibrate(page, touch, 'pointer')
    await opening(page, touch)
    await expect(caption(page)).toHaveText('Listen to the woodpecker.')
    await play(page, touch, bar([0,1,2,3], 5950, 750), 9100)
    await expect(caption(page)).toHaveText("Let's hear mine, then yours.")
    await clear(page)
    await run(page, 18_200)
    const clicks = await starts(page, 'click')
    expect(clicks.map(at => Math.round((at - clicks[0]!) / 100) * 100)).toEqual([0,1500,3000,4500])
    await expect(caption(page)).toHaveText('I waited on the third step. Try leaving it empty. That gap is a rest.')

    await captionIsClear(page)
    await targetsAreClear(page)

    await page.tap('#next')
    await play(page, touch, bar([0,1,3], 6000, 750), 9200)
    await expect(caption(page)).toContainText("You left a space on step three. That's a rest.")
    await expect(page.locator('.woodpecker')).toHaveClass(/hopped/)
    await expect(page.locator('#next')).toHaveText('Concert')
  })
})

test('Space scores a Stage 2 walk and carries a Stage 3 pattern to 100 bpm', async ({ page }) => {
  await open(page)
  await birds(page)
  await calibrate(page, space, 'keyboard')
  await page.click('#onward')
  await run(page, 2400)
  await page.click('#second')
  await page.keyboard.press('1')
  await page.click('#choose')
  await run(page, 5900)
  await page.click('#onward')
  const beat = 60000 / Number((await progress(page, 'garden-pulse')).used[0]!.slice(5))
  await play(page, space, bar([0,1,2,3,4,5,6,7], 4 * beat, beat), 12 * beat + 150)
  expect((await progress(page, 'garden-pulse')).trials).toMatchObject([{ independent: true, correct: true }])
  await expect(caption(page)).toContainText('pulse')
  // A ninth tap stays on the stump instead of pressing Next.
  await page.keyboard.press('Space')
  await expect(page.locator('#next')).toBeVisible()

  await page.click('#onward')
  await play(page, space, [...bar([0,2,3], 6000, 750), ...bar([0,2,3], 14400, 600)], 17_000)
  await expect(caption(page)).toContainText('both speeds')
  await clear(page)
  await page.click('#next')
  const pattern = (await progress(page, 'garden-rhythm')).used.at(-1)!.slice(7)
  const hits = [...pattern].flatMap((hit, step) => hit === '1' ? [step] : [])
  await play(page, space, [...bar(hits, 6000, 750), ...bar(hits, 11400, 600)], 14_000)
  const steps = await starts(page, 'step')
  expect(steps.slice(1).map((at, i) => at - steps[i]!)).toEqual([...Array(12).fill(750), ...Array(7).fill(600)])
  expect(await starts(page, 'knock')).toHaveLength(hits.length)
  expect((await progress(page, 'garden-rhythm')).trials).toMatchObject([
    { independent: false, correct: true }, { independent: true, correct: true },
  ])
})

test('without timing a learner compares by ear, enters steps at any pace and resumes after a pause', async ({ page }) => {
  await open(page)
  await birds(page)
  await opening(page, space)
  await play(page, space, bar([0,1,3], 5950, 750), 9100)
  await expect(caption(page)).toHaveText("Let's hear mine, then yours.")
  await run(page, 18_100)
  await expect(caption(page)).toContainText('Check Timing')
  await expect(page.locator('.hopped')).toHaveCount(0)
  await captionIsClear(page)

  await page.click('#timing')
  await page.click('#untimed')
  await run(page, 3200)
  await expect(caption(page)).toHaveText('Step 1 of 4')
  await run(page, 20_000)
  for (const id of ['knock','knock','rest','knock']) await page.click('#' + id)
  await run(page, 18_200)
  await expect(caption(page)).toContainText('Your knocks and rests match.')
  expect(await page.evaluate(() => window.practiced)).toBe(2)

  await page.click('#footsteps')
  await run(page, 1000)
  await page.keyboard.press('Escape')
  await clear(page)
  await run(page, 3000)
  expect(await starts(page, 'step')).toEqual([])
  await page.keyboard.press('Escape')
  await expect.poll(async () => {
    await run(page, 50)
    return (await starts(page, 'step')).length
  }, { intervals: [10] }).toBe(1)
  await run(page, 3100)
  expect((await starts(page, 'step')).length).toBe(5)
  expect((await starts(page, 'knock')).length).toBe(1)
  await expect(page.locator('#stump')).toBeFocused()
})
