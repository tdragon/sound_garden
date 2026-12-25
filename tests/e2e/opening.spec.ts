import { expect, test } from '@playwright/test'
import {
  bar, calibrate, caption, captionIsClear, clear, open, opening, play, progress, run, space, starts, targetsAreClear, toConcert,
} from './visit'

test.describe.configure({ mode: 'parallel' })

const part = (name: string, control: string) => `[data-part=${name}] .${control}`

test('a learner plays the whole opening, with one wrong mute, and every choice waits', async ({ page }) => {
  const finishes: boolean[] = []
  await page.exposeFunction('finished', (guided: boolean) => finishes.push(guided))
  await page.addInitScript(() => {
    document.addEventListener('garden-concert', e => {
      if (e instanceof CustomEvent) (window as unknown as { finished(guided: boolean): void }).finished(e.detail.guided)
    })
  })
  await open(page)
  await clear(page)
  await run(page, 120_000)
  await expect(caption(page)).toHaveText('Comfortable? Try it again or wake the birds.')
  await page.click('#wake')
  // Math.random is 0, so the match is always in the left nest.
  for (const round of [1, 2]) {
    await run(page, 5400)
    await expect(caption(page)).toHaveText('Which bird sang it back?')
    await run(page, 60_000)
    await page.keyboard.press('1')
    await page.click('#choose')
    await run(page, 900)
    if (round === 1) await page.click('#next')
  }
  await expect(caption(page)).toContainText('timbre')
  await calibrate(page, space, 'keyboard')
  await opening(page, space)
  await play(page, space, bar([0,1,3], 5950, 750), 9200)
  await expect(caption(page)).toHaveText("You left a space on step three. That's a rest. Can you still hear the space?")
  await page.click('#next')

  await expect(page.locator('#mixer .part-mute:visible')).toHaveCount(0)
  await clear(page)
  await run(page, 60_000)
  expect(await starts(page, 'step')).toEqual([])
  await page.click('#next')
  await expect(page.locator('#again')).toBeFocused()
  await run(page, 6100)
  expect(await starts(page, 'step')).toHaveLength(4)
  expect(await starts(page, 'knock')).toHaveLength(3)
  await expect(caption(page)).toHaveText('Mute the woodpecker. What changes?')
  await run(page, 60_000)
  expect(await starts(page, 'knock')).toHaveLength(3)

  await page.click(part('buzz', 'part-mute'))
  await run(page, 3100)
  await expect(caption(page)).toHaveText('That was the buzz. Unmute it, then mute the woodpecker.')
  await page.click(part('buzz', 'part-mute'))
  await expect(caption(page)).toHaveText('Mute the woodpecker. What changes?')
  await page.getByRole('button', { name: 'Mute woodpecker' }).press('Enter')
  await run(page, 3100)
  await expect(caption(page)).toHaveText('Bring it back. Now press Replay to hear all three.')
  await page.getByRole('button', { name: 'Unmute woodpecker' }).press('Enter')
  await page.getByRole('button', { name: 'Replay', exact: true }).click()
  await run(page, 6100)
  await expect(caption(page)).toHaveText("That's your garden!")
  await expect(page.locator('#again')).toBeVisible()
  await expect(page.locator('#next')).toHaveText('Mix')
  expect(finishes).toEqual([false])
})

test('the guide finishes every part of the opening without scoring it', async ({ page }) => {
  await open(page)
  await toConcert(page)
  await page.click('#assist')
  await run(page, 6100)
  await expect(caption(page)).toHaveText('I mute the woodpecker.')
  await expect(page.getByRole('button', { name: 'Unmute woodpecker' })).toBeDisabled()
  await run(page, 10_600)
  await expect(caption(page)).toHaveText("That's your garden!")
  await expect(page.locator('#next')).toBeFocused()
  expect(await progress(page, 'garden-rhythm')).toBeUndefined()
  expect(await progress(page, 'garden-pulse')).toBeUndefined()
})

test('Help, Pause and Slower hold the concert and start its bar again', async ({ page }) => {
  await open(page)
  await toConcert(page)
  await page.click('#next')
  await run(page, 4000)
  await page.click('#keys')
  await clear(page)
  await run(page, 10_000)
  expect(await starts(page, 'step')).toEqual([])
  await page.getByRole('button', { name: 'Close' }).click()
  // The dialog reports its close after the click returns.
  await expect.poll(async () => (await starts(page, 'step')).length).toBe(1)
  await run(page, 6100)
  expect(await starts(page, 'step')).toHaveLength(4)
  await page.click(part('woodpecker', 'part-mute'))
  await run(page, 1000)
  await page.keyboard.press('Escape')
  await expect(page.locator(part('woodpecker', 'part-mute'))).toBeDisabled()
  await clear(page)
  await run(page, 10_000)
  expect(await starts(page, 'step')).toEqual([])
  await page.keyboard.press('Escape')
  await expect.poll(async () => {
    await run(page, 50)
    return (await starts(page, 'step')).length
  }, { intervals: [10] }).toBe(1)
  await run(page, 6100)
  await expect(caption(page)).toHaveText('Bring it back. Now press Replay to hear all three.')
  await page.click(part('woodpecker', 'part-mute'))
  await clear(page)
  await page.keyboard.press('s')
  await run(page, 12_100)
  const steps = await starts(page, 'step')
  expect(steps.map(at => at - steps[0]!)).toEqual([0,1500,3000,4500])
  await expect(caption(page)).toHaveText("That's your garden!")
})

test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 800 } })
  test('the concert keeps large separate targets on a narrow screen', async ({ page }) => {
    await open(page)
    await toConcert(page)
    await page.tap('#next')
    await run(page, 6100)
    await captionIsClear(page)
    await targetsAreClear(page)
  })
})
