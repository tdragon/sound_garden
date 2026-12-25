import { expect, type Page } from '@playwright/test'
import { back, calibrate, enter, go, keyboardPlayer, leaveTiming, resume, saved, visit, walkRound } from './fixtures'
import { caption, run, space, test } from './visit'

const player = keyboardPlayer
const status = (page: Page) => page.locator('#timing-status')
const remembered = 'Using the remembered timing for this setup. Calibrate replaces it.'
const mouse = (page: Page) => page.locator('#stump').click()
const right = { correct: true, independent: true }

test.use(player.use)

async function garden(page: Page) {
  await page.addInitScript(() => {
    if (!localStorage.getItem('sound-garden')) localStorage.setItem('sound-garden', JSON.stringify({
      place: 'Stage 2', pulse: { used: ['walk-80'], trials: [], mastered: false },
    }))
  })
  await enter(page, player)
}

// The mouse clicks the stump and then the keyboard is used again.
async function setUpBoth(page: Page) {
  await calibrate(page, player, { delay: 40 })
  await calibrate(page, { ...player, input: 'pointer', tap: mouse }, { delay: 20 })
  await leaveTiming(page, player)
}

test('one setup serves the next games', async ({ page }) => {
  await garden(page)
  await calibrate(page, player)
  await leaveTiming(page, player)
  await visit(page, player, 'Keep the beat')
  await walkRound(page, player)
  await expect(caption(page)).toContainText('You walked with the beetle.')
  for (const name of ['Echo the rhythm', 'Named notes', 'Songbook', 'Keep the beat']) await visit(page, player, name)
  await walkRound(page, player)
  expect((await saved(page)).pulse!.trials).toMatchObject([right, right])
})

test('a mouse click between two games does not lose the setup of the keyboard', async ({ page }) => {
  await garden(page)
  await setUpBoth(page)
  await space(page)
  await mouse(page)
  await space(page)
  await visit(page, player, 'Keep the beat')
  await walkRound(page, player, 40)
  await expect(caption(page)).toContainText('You walked with the beetle.')
  expect((await saved(page)).pulse!.trials).toMatchObject([right])
})

test('changing the input during a take restarts it with the remembered setup of that input', async ({ page }) => {
  await garden(page)
  await setUpBoth(page)
  await visit(page, player, 'Keep the beat')
  await run(page, 3100)
  await space(page)
  await expect(page.locator('#setup')).toBeHidden()
  await walkRound(page, player, 40)
  await expect(caption(page)).toContainText('You walked with the beetle.')
  expect((await saved(page)).pulse!.trials).toMatchObject([right])
})

test('the window names a remembered setup, and Calibrate replaces it', async ({ page }) => {
  await garden(page)
  await calibrate(page, player, { delay: 40 })
  await page.selectOption('#output-route', 'bluetooth')
  await expect(status(page)).toContainText('Check timing for this setup.')
  await page.selectOption('#output-route', 'speakers')
  await expect(status(page)).toHaveText(remembered)
  await calibrate(page, player, { delay: 60 })
  expect((await saved(page)).timing!.routes['keyboard/speakers']!.correction).toBeCloseTo(60, 0)
})

test('the setup is used after a reload', async ({ page }) => {
  await garden(page)
  await calibrate(page, player, { output: 'bluetooth', delay: 140 })
  await leaveTiming(page, player)
  await back(page, player)
  await player.press(page.locator('#timing'))
  await expect(page.locator('#input-route')).toHaveValue('keyboard')
  await expect(page.locator('#output-route')).toHaveValue('bluetooth')
  await expect(status(page)).toHaveText(remembered)
  await leaveTiming(page, player)
  await visit(page, player, 'Keep the beat')
  await walkRound(page, player, 140)
  await expect(caption(page)).toContainText('You walked with the beetle.')
  expect((await saved(page)).pulse!.trials).toMatchObject([right])
})

test('a device change asks for a new check, also after a reload', async ({ page }) => {
  await garden(page)
  await setUpBoth(page)
  await page.evaluate(() => navigator.mediaDevices.dispatchEvent(new Event('devicechange')))
  await expect(caption(page)).toHaveText('Garden paused')
  await resume(page, player)
  await expect(page.locator('#setup')).toBeVisible()
  await expect(status(page)).toHaveText('Check timing again for this setup.')
  await page.selectOption('#input-route', 'keyboard')
  await expect(status(page)).toContainText('Check timing for this setup.')
  await leaveTiming(page, player)
  await back(page, player)
  await player.press(page.locator('#timing'))
  await expect(status(page)).toContainText('Check timing for this setup.')
  await leaveTiming(page, player)
  await visit(page, player, 'Keep the beat')
  await walkRound(page, player, 40)
  await run(page, 9000)
  expect((await saved(page)).pulse!.trials).toEqual([])
})

test('another delay on the next visit asks for a new check', async ({ page }) => {
  const delays = (seconds: number) => page.addInitScript(value => {
    Object.defineProperty(AudioContext.prototype, 'outputLatency', { configurable: true, get: () => value })
  }, seconds)
  await page.addInitScript(() => {
    // The simulated clock of the page defines its own delay once. Later scripts replace it.
    const define = Object.defineProperty
    Object.defineProperty = (target, name, value) => define(target, name, name === 'outputLatency' ? { ...value, configurable: true } : value)
  })
  await garden(page)
  await page.evaluate(() => Object.defineProperty(AudioContext.prototype, 'outputLatency', { get: () => .02 }))
  await calibrate(page, player, { delay: 20 })
  await leaveTiming(page, player)
  await delays(.2)
  await page.reload()
  await run(page, 5000)
  await page.click('#listen')
  await expect.poll(async () => {
    await run(page, 50)
    return page.locator('#setup').isVisible()
  }, { intervals: [10] }).toBe(true)
  await expect(status(page)).toHaveText('Check timing again for this setup.')
  expect((await saved(page)).timing!.routes['keyboard/speakers']!.correction).toBeUndefined()
})
