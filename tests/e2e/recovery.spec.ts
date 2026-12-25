import { readFileSync } from 'node:fs'
import { expect, type Page } from '@playwright/test'
import type { Saved } from '../../src/progress'
import {
  calibrate, count, echoRound, enter, go, guideScript, hide, keyboardPlayer, leaveTiming, named, pattern, players, resume, saved,
  touchPlayer, walkRound, type Player,
} from './fixtures'
import {
  bar, birds, caption, clear, enter as begin, listen, open, opening, play, run, space, starts, toConcert, test,
} from './visit'

test.describe.configure({ mode: 'parallel' })

// A returning learner who already met the first pattern and walk.
async function returning(page: Page, player: Player, place: 'Stage 2' | 'Stage 3' | 'Mix') {
  const progress: Saved = {
    pulse: { used: ['walk-80', 'walk-84'], trials: [], mastered: false },
    rhythm: { used: ['rhythm-1011'], trials: [], mastered: false },
    place,
  }
  await page.addInitScript(value => {
    if (!localStorage.length) localStorage.setItem('sound-garden', value)
  }, JSON.stringify(progress))
  await enter(page, player)
}

// Resume starts with four even steps, and the model only sounds after them.
async function expectCountIn(page: Page) {
  await run(page, 3100)
  const steps = await starts(page, 'step')
  expect(steps.slice(0, 5).map(at => at - steps[0]!)).toEqual([0, 750, 1500, 2250, 3000])
  for (const knock of await starts(page, 'knock')) expect(knock - steps[0]!).toBeGreaterThanOrEqual(3000)
}

// The browser reports another delay without a device event, as when an output changes on a plain http address.
const reportDelay = (page: Page, seconds: number) => page.evaluate(value => {
  Object.defineProperty(AudioContext.prototype, 'outputLatency', { configurable: true, get: () => value })
}, seconds)

const freeze = (page: Page, frozen: boolean) => page.evaluate(stop => {
  const at = performance.now() / 1000
  Object.defineProperty(window.contexts[0]!, 'currentTime', { configurable: true, get: () => stop ? at : performance.now() / 1000 })
}, frozen)

for (const player of players) {
  test.describe(player.name, () => {
    test.use(player.use)

    for (const cause of ['tab', 'audio'] as const) {
      test(`a take cut off by the ${cause} is discarded and restarts fresh only after Resume`, async ({ page }) => {
        await returning(page, player, 'Stage 3')
        await calibrate(page, player)
        await leaveTiming(page, player)
        await go(page, player, named(page, 'Echo the rhythm'), 'Echo the rhythm')
        const cut = await pattern(page)
        await play(page, player.tap, bar([0], 6000, 750), 6900)
        const before = await saved(page)
        if (cause === 'tab') await hide(page, true)
        else await page.evaluate(() => window.contexts[0]!.suspend())
        await expect(caption(page)).toHaveText('Garden paused')
        await clear(page)
        await run(page, 20_000)
        if (cause === 'tab') await hide(page, false)
        await run(page, 5000)
        await expect(caption(page)).toHaveText('Garden paused')
        expect(await page.evaluate(() => window.sounds)).toEqual([])
        expect(await saved(page)).toEqual(before)

        await resume(page, player)
        await expectCountIn(page)
        expect(await pattern(page)).not.toBe(cut)
        await expect(page.locator('#stump')).toBeFocused()
        await echoRound(page, player, { lead: -100 })
        await expect(caption(page)).toContainText('at both speeds')
        const { rhythm } = await saved(page)
        expect(rhythm!.trials).toMatchObject([{ correct: true, independent: true }])
      })
    }

    test('a walk with a varying delay gets no verdict until two steady checks agree', async ({ page }) => {
      await returning(page, player, 'Stage 2')
      await calibrate(page, player, { output: 'bluetooth', delay: 140 })
      await leaveTiming(page, player)
      await page.evaluate(guideScript('Variable delay'))
      await go(page, player, named(page, 'Keep the beat'), 'Keep the beat')
      await run(page, 2100)
      await expect(caption(page)).toHaveText('Garden paused')
      await resume(page, player)
      await expect(page.locator('#timing-status')).toHaveText(/The timing varied|Check timing again/)
      await clear(page)
      await leaveTiming(page, player)
      // The four lead-in steps of a walk are its count-in.
      await walkRound(page, player, 140)
      const steps = await starts(page, 'step')
      const spacing = steps.slice(1, 5).map((at, i) => at - steps[i]!)
      expect(Math.max(...spacing) - Math.min(...spacing)).toBeLessThanOrEqual(1)
      await run(page, 9000)
      await expect(caption(page)).toContainText('Did your taps stay with the steps?')
      await expect(page.locator('#next')).toHaveText('Next walk')
      expect((await saved(page)).pulse!.trials).toEqual([])

      // The delay settles in silence. One check is not enough after a varying one.
      await reportDelay(page, .03)
      await calibrate(page, player, { output: 'bluetooth', delay: 140, status: 'One more consistent check' })
      await calibrate(page, player, { output: 'bluetooth', delay: 150 })
      await leaveTiming(page, player)
      await run(page, 9000)
      await player.press(named(page, 'Next walk'))
      await walkRound(page, player, 150)
      await expect(caption(page)).toContainText('You walked with the beetle.')
      expect((await saved(page)).pulse!.trials).toMatchObject([{ correct: true, independent: true }])
    })

    test('one Calibrate is enough after switching to headphones in silence', async ({ page }) => {
      await returning(page, player, 'Stage 3')
      await reportDelay(page, .02)
      await calibrate(page, player, { delay: 20 })
      await leaveTiming(page, player)
      await go(page, player, named(page, 'Echo the rhythm'), 'Echo the rhythm')
      await echoRound(page, player, { delay: 20 })
      await expect(caption(page)).toContainText('at both speeds')

      await reportDelay(page, .2)
      await calibrate(page, player, { output: 'bluetooth', delay: 200 })
      await leaveTiming(page, player)
      await player.press(named(page, 'Next rhythm'))
      await echoRound(page, player, { delay: 200 })
      await expect(caption(page)).toContainText('at both speeds')
      const passed = { correct: true, independent: true }
      expect((await saved(page)).rhythm!.trials).toMatchObject([passed, passed])
    })

    test('the separate practice round of the playtest guide resumes with a count-in and gives no verdict', async ({ page }) => {
      await returning(page, player, 'Stage 3')
      await calibrate(page, player)
      await leaveTiming(page, player)
      await go(page, player, named(page, 'Echo the rhythm'), 'Echo the rhythm')
      await play(page, player.tap, bar([0], 6000, 750), 6100)
      await expect(caption(page)).toHaveText('Your turn.')
      await hide(page, true)
      await run(page, 5000)
      await hide(page, false)
      await clear(page)
      await resume(page, player)
      await expectCountIn(page)
      await echoRound(page, player, { lead: -100 })
      const { rhythm } = await saved(page)
      expect(rhythm!.trials).toHaveLength(1)

      await page.evaluate(guideScript('Variable delay'))
      await player.press(named(page, 'Next rhythm'))
      await run(page, 2100)
      await expect(caption(page)).toHaveText('Garden paused')
      await resume(page, player)
      await expect(page.locator('#setup')).toBeVisible()
      await clear(page)
      await leaveTiming(page, player)
      await expectCountIn(page)
      await echoRound(page, player, { lead: -100 })
      await run(page, 9000)
      await expect(caption(page)).toHaveText('Did we leave the same steps empty?')
      await expect(page.locator('#verdict')).toHaveText('Not scored')
      expect((await saved(page)).rhythm!.trials).toEqual(rhythm!.trials)
    })

    test('the unstable delay of the playtest guide neither pauses nor scores while timing is unavailable', async ({ page }) => {
      await returning(page, player, 'Stage 3')
      // A pass without taps leaves timing uncertain.
      await player.press(page.locator('#timing'))
      await page.selectOption('#input-route', player.input)
      await player.press(page.locator('#calibrate'))
      await run(page, 18_400)
      await expect(page.locator('#timing-status')).toHaveText(/^The timing varied\..*or play untimed\.$/)
      await leaveTiming(page, player)

      await page.evaluate(guideScript('Variable delay'))
      const reported = () => page.evaluate(() => AudioContext.prototype.outputLatency)
      expect(await reported()).toBe(.03)
      await run(page, 2000)
      expect(await reported()).toBe(.18)

      const before = (await saved(page)).rhythm!
      await go(page, player, named(page, 'Echo the rhythm'), 'Echo the rhythm')
      await run(page, 2100)
      await expect(caption(page)).not.toHaveText('Garden paused')
      await echoRound(page, player, { lead: -2100 })
      await expect(caption(page)).not.toHaveText('Garden paused')
      await run(page, 9000)
      await expect(caption(page)).toHaveText('Did we leave the same steps empty?')
      await expect(page.locator('#verdict')).toHaveText('Not scored')
      await expect(page.locator('#next')).toHaveText('Next rhythm')
      const after = (await saved(page)).rhythm!
      expect(after.used).toHaveLength(before.used.length + 1)
      expect(after.trials).toEqual(before.trials)
      await player.press(page.locator('#timing'))
      await expect(page.locator('#timing-status')).toHaveText(/Two consistent checks are needed\.$/)
    })

    test('an unstable clock stops scoring and leaves untimed entry without a verdict', async ({ page }) => {
      await returning(page, player, 'Stage 3')
      await calibrate(page, player)
      await leaveTiming(page, player)
      await go(page, player, named(page, 'Echo the rhythm'), 'Echo the rhythm')
      await run(page, 4000)
      await freeze(page, true)
      await run(page, 200)
      await expect(caption(page)).toHaveText('Garden paused')
      await freeze(page, false)
      await resume(page, player)
      await expect(page.locator('#timing-status')).toContainText('The timing varied')
      await player.press(named(page, 'Untimed pattern'))
      await run(page, 3200)
      const bits = await pattern(page)
      for (const [i, bit] of [...bits].entries()) {
        await expect(caption(page)).toHaveText(`Step ${i + 1} of 4`)
        await run(page, 7000)
        // A wrong last step is compared by ear and saved as practice.
        await player.press(named(page, (bit === '1') !== (i === 3) ? 'Knock' : 'Rest'))
      }
      await run(page, 9000)
      await expect(page.locator('#next')).toHaveText('Next rhythm')
      expect((await saved(page)).rhythm!.trials).toEqual([])
    })
  })
}

test.describe('switching setup', () => {
  test.use(touchPlayer.use)

  test('another input or output ends the scored take and needs its own check', async ({ page }) => {
    await returning(page, touchPlayer, 'Stage 3')
    await calibrate(page, touchPlayer)
    await leaveTiming(page, touchPlayer)
    await go(page, touchPlayer, named(page, 'Echo the rhythm'), 'Echo the rhythm')
    await play(page, touchPlayer.tap, bar([0], 6000, 750), 6500)
    await keyboardPlayer.tap(page)
    await expect(page.locator('#input-route')).toHaveValue('keyboard')
    await expect(page.locator('#timing-status')).toContainText('Check timing for this setup.')
    expect((await saved(page)).rhythm!.trials).toEqual([])

    await calibrate(page, keyboardPlayer, { output: 'bluetooth', delay: 180 })
    await clear(page)
    await leaveTiming(page, keyboardPlayer)
    await expectCountIn(page)
    await echoRound(page, keyboardPlayer, { lead: -100, delay: 180 })
    await expect(caption(page)).toContainText('at both speeds')

    // The headphones disconnect during the next round.
    await keyboardPlayer.press(named(page, 'Next rhythm'))
    await run(page, 5000)
    await page.evaluate(() => navigator.mediaDevices.dispatchEvent(new Event('devicechange')))
    await expect(caption(page)).toHaveText('Garden paused')
    await resume(page, keyboardPlayer)
    await expect(page.locator('#timing-status')).toHaveText('Check timing again for this setup.')
    await leaveTiming(page, keyboardPlayer)
    await echoRound(page, keyboardPlayer, { lead: 3000 })
    await run(page, 9000)
    await expect(page.locator('#count')).toContainText('Timing was not set up, so your taps were not scored.')
    expect((await saved(page)).rhythm!.trials).toHaveLength(1)
  })
})

test('an unfinished Calibrate after a silent switch leaves no old timing behind', async ({ page }) => {
  await returning(page, keyboardPlayer, 'Stage 3')
  await reportDelay(page, .02)
  await calibrate(page, keyboardPlayer, { delay: 20 })
  const status = page.locator('#timing-status')
  await keyboardPlayer.press(page.locator('#calibrate'))
  await run(page, 1000)
  await keyboardPlayer.press(page.locator('#timing'))
  await expect(status).toHaveText('Timing ready for this setup.')
  await reportDelay(page, .2)
  await keyboardPlayer.press(page.locator('#calibrate'))
  await run(page, 1000)
  await expect(caption(page)).toHaveText('Listen for four clicks.')
  await keyboardPlayer.press(page.locator('#guide'))
  await page.keyboard.press('Escape')
  await expect(status).toHaveText('Check timing again for this setup.')
  await go(page, keyboardPlayer, named(page, 'Echo the rhythm'), 'Echo the rhythm')
  await echoRound(page, keyboardPlayer, { delay: 200 })
  await run(page, 9000)
  await expect(page.locator('#count')).toContainText('Timing was not set up, so your taps were not scored.')
  expect((await saved(page)).rhythm!.trials).toEqual([])
})

test('Wake the birds takes over the buttons after sound fails to restart in an echo', async ({ page }) => {
  await open(page)
  await birds(page)
  await opening(page, space)
  await page.click('#pause-toggle')
  await page.evaluate(() => {
    const resume = AudioContext.prototype.resume
    AudioContext.prototype.resume = () => {
      AudioContext.prototype.resume = resume
      return Promise.reject(new Error('Audio device lost'))
    }
  })
  await page.click('#pause-toggle')
  await expect(caption(page)).toHaveText('Sound unavailable. Try Listen again.')
  await listen(page)
  await begin(page, '#wake', 'Meet the birds')
  for (const id of ['again', 'slow', 'slow']) {
    await page.click('#' + id)
    await expect(caption(page)).toHaveText('Listen to our visitor.')
    await expect(page.locator('main')).not.toHaveClass(/on-stump/)
  }
  // Play with me finishes the flute round and Next pair opens the trumpet round.
  await page.click('#assist')
  await run(page, 5400)
  await expect(page.locator('#next')).toHaveText('Next pair')
  await page.click('#next')
  await expect(caption(page)).toHaveText('Listen to our visitor.')
  await page.click('#assist')
  await run(page, 5400)
  await expect(caption(page)).toContainText('timbre')
  await expect(page.locator('#next')).toHaveText('Walk with the beetle')
})

for (const place of ['Concert', 'Mix'] as const) {
  test(`only Listen stays after sound fails to restart in the ${place.toLowerCase()}`, async ({ page }) => {
    if (place === 'Concert') {
      await open(page)
      await toConcert(page)
    } else {
      await returning(page, touchPlayer, 'Mix')
      await begin(page, '#onward', 'Mix')
    }
    await run(page, 3500)
    await expect(page.locator('#mixer')).toBeVisible()
    await page.click('#pause-toggle')
    await page.evaluate(() => {
      const resume = AudioContext.prototype.resume
      AudioContext.prototype.resume = () => {
        AudioContext.prototype.resume = resume
        return Promise.reject(new Error('Audio device lost'))
      }
    })
    await page.click('#pause-toggle')
    await expect(caption(page)).toHaveText('Sound unavailable. Try Listen again.')
    await expect(page.locator('#listen')).toBeVisible()
    for (const id of ['mixer', 'slow', 'assist', 'onward']) await expect(page.locator('#' + id)).toBeHidden()
    await listen(page)
    await begin(page, '#wake', 'Meet the birds')
    for (const id of ['again', 'slow', 'slow']) {
      await page.click('#' + id)
      await expect(caption(page)).toHaveText('Listen to our visitor.')
      await expect(page.locator('#mixer')).toBeHidden()
    }
    await page.click('#assist')
    await run(page, 5400)
    await expect(page.locator('#next')).toHaveText('Next pair')
  })
}

test('the mix returns whole after an interruption', async ({ page }) => {
  await returning(page, keyboardPlayer, 'Mix')
  await go(page, keyboardPlayer, named(page, 'Mix'), 'Mix')
  await run(page, 3500)
  await keyboardPlayer.press(named(page, 'Mute cello'))
  const { mix } = await saved(page)
  await hide(page, true)
  await hide(page, false)
  await clear(page)
  await run(page, 5000)
  expect(await count(page, 'step')).toBe(0)
  await resume(page, keyboardPlayer)
  await run(page, 6000)
  expect(await count(page, 'step')).toBe(4)
  await expect(named(page, 'Unmute cello')).toBeVisible()
  expect((await saved(page)).mix).toEqual(mix)
})

test('normal play offers no simulation control', async ({ page }) => {
  await page.goto('/')
  const native = await page.evaluate(() =>
    Object.getOwnPropertyDescriptor(AudioContext.prototype, 'outputLatency')!.get!.toString())
  expect(native).toContain('[native code]')
  expect(await page.locator('body').innerHTML()).not.toMatch(/simulat|playtest/i)
  const loaded = await page.evaluate(() => performance.getEntriesByType('resource').map(entry => entry.name))
  const sources = loaded.filter(url => new URL(url).pathname.startsWith('/src/'))
  expect(sources.length).toBeGreaterThan(10)
  for (const url of sources) {
    const text = readFileSync(new URL('../..' + new URL(url).pathname, import.meta.url), 'utf8')
    expect(text, url).not.toMatch(/simulat|playtest/i)
  }
})
