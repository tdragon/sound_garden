import { expect, test, type Page } from '@playwright/test'
import type { TapProgress } from '../../src/lessons/taps'

declare global {
  interface Window {
    sounds: { at: number, length: number }[]
    taps: Record<string, TapProgress>
    practiced: number
    run: (ms: number) => void
  }
}

test.describe.configure({ mode: 'parallel' })

type Tap = (page: Page) => Promise<void>
const touch: Tap = page => page.locator('#stump').tap()
const space: Tap = page => page.keyboard.press('Space')
const caption = (page: Page) => page.locator('#caption')
const progress = (page: Page, name: string) => page.evaluate(key => window.taps[key]!, name)
const lengths = { step: 193, knock: 205, click: 136 }
const starts = (page: Page, sound: keyof typeof lengths) => page.evaluate(ms =>
  window.sounds.filter(s => s.length === ms).map(s => s.at), lengths[sound])
const run = (page: Page, ms: number) => page.evaluate(time => window.run(time), ms)
const clear = (page: Page) => page.evaluate(() => { window.sounds = [] })

// One simulated clock drives audio time, event timestamps, the 25 ms scheduler and frames.
async function open(page: Page) {
  await page.addInitScript(() => {
    let now = 1000
    let id = 0
    const ticks = new Map<number, () => void>()
    let frames = new Map<number, FrameRequestCallback>()
    performance.now = () => now
    Object.defineProperty(Event.prototype, 'timeStamp', { get: () => now })
    Object.defineProperty(AudioContext.prototype, 'currentTime', { get: () => now / 1000 })
    Object.defineProperty(AudioContext.prototype, 'outputLatency', { get: () => 0 })
    const browser: Window = window
    browser.setInterval = callback => {
      if (typeof callback === 'function') ticks.set(++id, () => callback())
      return id
    }
    browser.clearInterval = key => { if (key) ticks.delete(key) }
    window.requestAnimationFrame = draw => {
      frames.set(++id, draw)
      return id
    }
    window.cancelAnimationFrame = key => { frames.delete(key) }
    window.run = ms => {
      for (const end = now + ms; now < end;) {
        now = Math.min(end, now + 25)
        for (const tick of [...ticks.values()]) tick()
        const due = frames
        frames = new Map()
        for (const draw of due.values()) draw(now)
      }
    }
    window.sounds = []
    window.taps = {}
    window.practiced = 0
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function(at = 0) {
      window.sounds.push({ at: Math.round(at * 1000), length: Math.round(this.buffer!.duration * 1000) })
      start.call(this, at)
    }
    for (const name of ['garden-pulse', 'garden-rhythm']) {
      document.addEventListener(name, e => { if (e instanceof CustomEvent) window.taps[name] = e.detail })
    }
    document.addEventListener('garden-practice', () => window.practiced++)
    Math.random = () => 0
  })
  await page.goto('/')
  await page.click('#listen')
  await expect.poll(async () => {
    await run(page, 50)
    return page.locator('#wake').isVisible()
  }, { intervals: [10] }).toBe(true)
}

async function birds(page: Page) {
  await page.click('#wake')
  await page.click('#assist')
  await run(page, 5400)
  await page.click('#next')
  await page.click('#assist')
  await run(page, 5400)
  await expect(caption(page)).toContainText('timbre')
}

async function captionIsClear(page: Page) {
  const header = (await page.locator('.master').boundingBox())!
  const text = (await caption(page).boundingBox())!
  expect(text.y).toBeGreaterThan(header.y + header.height)
}

// Tap at these times after now, then run to the end of the phrase.
async function play(page: Page, tap: Tap, times: number[], end: number) {
  let now = 0
  for (const time of times) {
    await run(page, time - now)
    now = time
    await tap(page)
  }
  await run(page, end - now)
}

const lead = 50
const bar = (steps: number[], start: number, beat: number) => steps.map(step => lead + start + step * beat)

async function calibrate(page: Page, tap: Tap, method: 'pointer' | 'keyboard') {
  await page.click('#timing')
  await page.selectOption('#input-route', method)
  await page.click('#calibrate')
  await play(page, tap, bar(Array.from({ length: 20 }, (_, i) => i), 3000, 750), 18400)
  await expect(page.locator('#timing-status')).toHaveText('Timing ready for this setup.')
  await page.getByText('Back to garden').click()
}

async function opening(page: Page, tap: Tap) {
  await page.click('#next')
  await expect(page.locator('#stump')).toBeFocused()
  await play(page, tap, bar([4,5,6,7], 0, 750), 6100)
  await expect(caption(page)).toHaveText('That steady step is the pulse.')
  await run(page, 2950)
}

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
    const boxes = await page.locator('button:visible:enabled').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().toJSON()))
    for (const [i, a] of boxes.entries()) {
      expect(Math.min(a.width, a.height)).toBeGreaterThanOrEqual(44)
      for (const b of boxes.slice(i + 1)) {
        expect(Math.max(a.left-b.right, b.left-a.right, a.top-b.bottom, b.top-a.bottom)).toBeGreaterThan(0)
      }
    }

    await page.tap('#next')
    await play(page, touch, bar([0,1,3], 6000, 750), 9200)
    await expect(caption(page)).toContainText("You left a space on step three. That's a rest.")
    await expect(page.locator('.woodpecker')).toHaveClass(/hopped/)
    await expect(page.locator('#next')).toHaveText('Stage 1')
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
