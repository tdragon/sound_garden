import { test, expect, type Page } from '@playwright/test'
import type { WalkRecord } from '../../src/scoring'
import { enter } from './visit'

declare global {
  interface Window {
    advance: (ms: number) => void
    freezeTime: (freeze: boolean) => void
    contexts: AudioContext[]
    plays: { at: number, peak: number, rate: number, loop: boolean, duration: number }[]
    levels: GainNode[]
    ceiling: WaveShaperNode
    stalled?: number
    latency: number
    tapDelay?: number
    stops: number
    practices: number
    completedWalk?: WalkRecord
  }
}

async function start(page: Page, controlled = true) {
  await page.addInitScript(fake => {
    const taps: number[] = []
    if (fake) {
      let offset = 0
      const now = performance.now.bind(performance)
      let frozen: number | undefined
      window.freezeTime = freeze => { frozen = freeze ? Math.ceil(now()) : undefined }
      performance.now = () => (frozen ?? now()) + offset
      const ticks = new Map<number, () => void>()
      const frames = new Map<number, FrameRequestCallback>()
      const browser: Window = window
      const interval = browser.setInterval.bind(browser)
      const clear = browser.clearInterval.bind(browser)
      const frame = window.requestAnimationFrame.bind(window)
      const cancel = window.cancelAnimationFrame.bind(window)
      browser.setInterval = (callback, delay, ...args) => {
        const id = interval(callback, delay, ...args)
        if (delay === 25 && typeof callback === 'function') ticks.set(id, () => callback(...args))
        return id
      }
      browser.clearInterval = id => { if (id) ticks.delete(id); clear(id) }
      window.requestAnimationFrame = callback => {
        const id = frame(time => { frames.delete(id); callback(time) })
        frames.set(id, callback)
        return id
      }
      window.cancelAnimationFrame = id => { frames.delete(id); cancel(id) }
      window.advance = ms => {
        for (let i = 0; i < ms; i += 25) {
          offset += 25
          for (const tick of [...ticks.values()]) tick()
          while (taps.length && taps[0]! <= performance.now()) {
            const tap = new PointerEvent('pointerdown', { isPrimary: true, button: 0 })
            Object.defineProperty(tap, 'timeStamp', { value: taps.shift() })
            document.querySelector('#stump')!.dispatchEvent(tap)
          }
          for (const [id, draw] of [...frames]) {
            window.cancelAnimationFrame(id)
            draw(performance.now())
          }
        }
      }
    }
    window.contexts = []
    window.plays = []
    window.levels = []
    window.stops = window.practices = 0
    window.latency = .03
    document.addEventListener('garden-practice', () => window.practices++)
    window.AudioContext = class extends AudioContext {
      constructor() {
        super()
        window.contexts.push(this)
        if (fake) {
          Object.defineProperty(this, 'currentTime', { get: () => window.stalled ?? performance.now() / 1000 })
          Object.defineProperty(this, 'outputLatency', { get: () => window.latency })
        }
      }
      override createGain() {
        const node = super.createGain()
        window.levels.push(node)
        return node
      }
      override createWaveShaper() {
        window.ceiling = super.createWaveShaper()
        return window.ceiling
      }
      override createBufferSource() {
        const node = super.createBufferSource()
        const start = node.start.bind(node)
        const stop = node.stop.bind(node)
        node.start = (at = 0) => {
          const peak = Math.max(...node.buffer!.getChannelData(0))
          window.plays.push({ at, peak, rate: node.playbackRate.value, loop: node.loop, duration: node.buffer!.duration })
          if (window.tapDelay !== undefined) {
            taps.push(at * 1000 + window.tapDelay)
          }
          start(at)
        }
        node.stop = when => {
          window.stops++
          stop(when)
        }
        return node
      }
    }
  }, controlled)
  await page.goto('/')
}
const advance = (page: Page, ms: number) => page.evaluate(time => window.advance(time), ms)
const plays = (page: Page) => page.evaluate(() => window.plays)
const ready = async (page: Page) => {
  await start(page)
  await page.click('#listen')
  await expect.poll(async () => (await plays(page)).length).toBe(1)
  await advance(page, 2700)
  await expect(page.locator('#wake')).toBeVisible()
}

test('activation, volume and mute keep a single real audio clock within the preview ceiling', async ({ page }) => {
  await start(page, false)
  expect(await page.evaluate(() => window.contexts.length)).toBe(0)
  await page.click('#listen')
  await expect.poll(async () => (await plays(page)).length).toBe(1)
  await expect(page.locator('#wake')).toBeHidden()
  const level = () => page.evaluate(() => window.levels[0]!.gain.value)
  await expect.poll(level).toBeCloseTo(.1)
  await page.click('#quieter')
  await expect(page.locator('[type=range]')).toHaveValue('5')
  await page.click('#again')
  await expect.poll(level).toBeCloseTo(.05)
  await enter(page, '#wake')
  const history = await plays(page)
  expect(history[1]!.at - history[0]!.at).toBeGreaterThanOrEqual(2 + history[0]!.duration)
  expect(await page.evaluate(() => Math.max(...window.ceiling.curve!))).toBeCloseTo(.9)
  expect(await level()).toBeCloseTo(.05)
  await page.click('#mute')
  await expect.poll(level).toBe(0)
  const before = await plays(page)
  await page.click('.left')
  await page.click('#stump')
  await expect(page.locator('#choose')).toBeHidden()
  await page.click('#mute')
  await expect(page.locator('#listen')).toBeVisible()
  expect(await plays(page)).toEqual(before)
  await page.click('#listen')
  await enter(page, '#wake')
  await expect.poll(level).toBeCloseTo(.05)
  expect((await plays(page)).at(-1)!.duration).toBeCloseTo(.193, 2)
  expect(await page.evaluate(() => window.contexts.length)).toBe(1)
  await page.reload()
  expect(await plays(page)).toEqual([])
})

test('half speed preserves sample pitch, pause cancels and hidden tabs require explicit recovery', async ({ page }) => {
  await ready(page)
  await enter(page, '#wake')
  await page.click('#slow')
  await advance(page, 3150)
  const [a,b] = (await plays(page)).slice(-2)
  expect(b!.at - a!.at).toBeCloseTo(3)
  expect(a).toMatchObject({ rate: 1, loop: true })
  await page.click('#assist')
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  const before = await plays(page)
  expect(await page.evaluate(() => window.stops)).toBeGreaterThan(before.length)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: false })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await advance(page, 8000)
  expect(await plays(page)).toEqual(before)
  await page.click('#pause-toggle')
  await expect.poll(async () => (await plays(page)).length).toBe(before.length + 1)
  await advance(page, 6100)
  expect((await plays(page)).length).toBe(before.length + 5)
})

test('calibration uncertainty, two validated passes, route change and untimed recovery', async ({ page }) => {
  await ready(page)
  await page.click('#timing')
  await page.selectOption('#output-route','bluetooth')
  for (const [delay, message] of [
    [undefined, 'The timing varied'], [140, 'One more consistent'], [150, 'Timing ready'],
  ] as const) {
    await page.evaluate(ms => { window.tapDelay = ms }, delay)
    const before = (await plays(page)).length
    await page.click('#calibrate')
    await advance(page, 18300)
    expect(await plays(page)).toHaveLength(before + 24)
    await expect(page.locator('#timing-status')).toContainText(message)
  }
  await page.evaluate(() => { window.tapDelay = undefined })
  await page.click('#walk')
  await page.evaluate(() => { window.latency = .17 })
  await advance(page, 200)
  await expect(page.locator('#caption')).toHaveText('Garden paused')
  await page.click('#pause-toggle')
  await expect(page.locator('#timing-status')).toContainText('The timing varied')
  expect(await page.evaluate(() => window.practices)).toBe(0)
  await page.click('#untimed')
  for (const id of ['knock','rest','knock','rest']) await page.click('#' + id)
  expect(await page.evaluate(() => window.practices)).toBe(1)
  await advance(page, 6300)
  await page.click('#replay-practice')
  await page.evaluate(() => { window.latency = .04 })
  await advance(page, 3100)
  await page.evaluate(() => { window.latency = .17 })
  await advance(page, 3200)
  await expect(page.locator('#timing-status')).toContainText('The timing varied')
  await page.selectOption('#output-route','speakers')
  await expect(page.locator('#timing-status')).toContainText('Check timing')
  await page.click('#walk')
  await advance(page, 6200)
  expect(await page.evaluate(() => window.practices)).toBe(2)
})

test('stalled clock and suspended audio discard incomplete calibration without a verdict', async ({ page }) => {
  await ready(page)
  await page.click('#timing')
  await page.click('#calibrate')
  await advance(page, 4000)
  await page.evaluate(() => window.contexts[0]!.suspend())
  await expect(page.locator('#caption')).toHaveText('Garden paused')
  await page.click('#pause-toggle')
  await expect(page.locator('#caption')).toContainText('Listen for four')
  await page.evaluate(() => { window.stalled = window.contexts[0]!.currentTime })
  await advance(page, 250)
  await expect(page.locator('#caption')).toHaveText('Garden paused')
  await page.evaluate(() => { window.stalled = undefined })
  await page.click('#pause-toggle')
  await expect(page.locator('#timing-status')).toContainText('The timing varied')
  expect(await page.evaluate(() => window.practices)).toBe(0)
})

test('count-in keeps its beat on speed changes, then Space resumes on a fresh item', async ({ page }) => {
  await ready(page)
  await enter(page, '#wake')
  const original = (await plays(page)).at(-1)!
  await page.check('#vibrate')
  await page.evaluate(() => {
    window.freezeTime(true)
    window.vibrations = []
    Object.defineProperty(navigator, 'vibrate', {
      value: () => { window.vibrations.push(performance.now()); return true },
    })
  })
  await page.click('#assist')
  await advance(page, 150)
  await page.keyboard.press('s')
  await advance(page, 6050)
  const sequence = (await plays(page)).slice(-5)
  expect(sequence.map(note => Math.round((note.at - sequence[0]!.at) * 1000)))
    .toEqual([0, 1500, 3000, 4500, 6000])
  const vibrations = await page.evaluate(() => {
    window.freezeTime(false)
    return window.vibrations
  })
  expect(vibrations.map(at => at - vibrations[0]!)).toEqual([0, 1500, 3000, 4500])
  await page.focus('#stump')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await plays(page)).length).toBe(8)
  await advance(page, 6200)
  await expect(page.locator('#stump')).toBeFocused()
  expect((await plays(page)).at(-1)!.peak).not.toEqual(original.peak)
  const before = (await plays(page)).length
  await page.keyboard.down('Space')
  await page.keyboard.down('Space')
  await page.keyboard.up('Space')
  await page.locator('#stump').evaluate(stump => stump.dispatchEvent(new MouseEvent('click', { detail: 0 })))
  expect(await plays(page)).toHaveLength(before + 1)
})

test('assistive click alone sounds the stump once without duplicating physical taps', async ({ page }) => {
  await ready(page)
  const stump = page.locator('#stump')
  const activate = () => stump.dispatchEvent('click', { detail: 0 })
  const before = (await plays(page)).length
  await activate()
  expect(await plays(page)).toHaveLength(before + 1)
  await stump.click()
  await activate()
  expect(await plays(page)).toHaveLength(before + 2)
  await advance(page, 750)
  await activate()
  expect(await plays(page)).toHaveLength(before + 3)
})

test('changing input during calibration discards taps and requests the new combination', async ({ page }) => {
  await ready(page)
  await page.click('#timing')
  await page.click('#calibrate')
  await advance(page, 4100)
  await page.keyboard.press('Space')
  await expect(page.locator('#input-route')).toHaveValue('keyboard')
  await expect(page.locator('#timing-status')).toContainText('Check timing')
  const before = await plays(page)
  await advance(page, 18000)
  expect(await plays(page)).toEqual(before)
  expect(await page.evaluate(() => window.practices)).toBe(0)
})

test('device changes while paused recheck the route and keep the last completed practice', async ({ page }) => {
  await ready(page)
  await page.click('#timing')
  await page.click('#walk')
  await advance(page, 6200)
  await page.getByText('Back to garden').click()
  await enter(page, '#wake')
  await advance(page, 200)
  const visitor = (await plays(page)).at(-1)!
  await page.click('#pause-toggle')
  await page.evaluate(() => navigator.mediaDevices.dispatchEvent(new Event('devicechange')))
  await page.click('#pause-toggle')
  await expect(page.locator('#timing-status')).toContainText('Check timing again')
  await expect(page.locator('#replay-practice')).toBeVisible()
  const before = (await plays(page)).length
  await page.getByText('Back to garden').click()
  await advance(page, 3100)
  expect(await plays(page)).toHaveLength(before + 5)
  expect((await plays(page)).at(-1)!.peak).not.toEqual(visitor.peak)
})

test('returning to normal speed after the faster deadline finishes the current count-in interval', async ({ page }) => {
  await ready(page)
  await page.evaluate(() => {
    window.vibrations = []
    Object.defineProperty(navigator, 'vibrate', {
      value: (ms: number) => { window.vibrations.push(ms); return true },
    })
  })
  await enter(page, '#wake')
  await page.check('#vibrate')
  const before = (await plays(page)).length
  await page.click('#assist')
  await advance(page, 100)
  await page.keyboard.press('s')
  await advance(page, 900)
  await page.keyboard.press('s')
  expect(await page.evaluate(() => window.vibrations)).toEqual([35])
  await advance(page, 3000)
  const sequence = (await plays(page)).slice(before)
  expect(sequence.map(note => Math.round((note.at - sequence[0]!.at) * 1000)))
    .toEqual([0, 1500, 2250, 3000, 3750])
  expect(await page.evaluate(() => window.vibrations)).toEqual([35, 35, 35, 35])
})

async function waitingQuestion(page: Page) {
  await ready(page)
  await page.evaluate(() => {
    window.freezeTime(true)
    window.pulseTimes = []
    const light = document.querySelector<HTMLElement>('.pulse i')!
    const animate = light.animate.bind(light)
    light.animate = (...args) => {
      window.pulseTimes.push(performance.now())
      return animate(...args)
    }
  })
  const flashes = () => page.evaluate(() => window.pulseTimes.map(t => t - window.pulseTimes[0]!))
  await enter(page, '#wake')
  await advance(page, 5400)
  await expect(page.locator('.left')).toBeEnabled()
  return flashes
}

test('Timing suspends the question pulse and returns to its beat after a practice walk', async ({ page }) => {
  const flashes = await waitingQuestion(page)
  await page.click('#timing')
  await advance(page, 1000)
  expect(await flashes()).toHaveLength(8)
  await page.click('#walk')
  await advance(page, 6300)
  expect((await flashes()).slice(8)).toEqual(Array.from({ length: 8 }, (_, i) => 6400 + i * 750))
  await page.getByText('Back to garden').click()
  await advance(page, 900)
  const resumed = await flashes()
  expect(resumed.slice(16)).toEqual([17 * 750, 18 * 750])
  await page.click('#mute')
  await page.click('#guide')
  await page.keyboard.press('Escape')
  await advance(page, 1500)
  expect(await flashes()).toEqual(resumed)
})

test('pausing a practice walk keeps the waiting question locked until practice ends', async ({ page }) => {
  const flashes = await waitingQuestion(page)
  await page.click('#timing')
  await page.click('#walk')
  await advance(page, 3300)
  await page.click('#stump')
  await page.click('#pause-toggle')
  const before = (await plays(page)).length
  await page.click('#pause-toggle')
  // The frozen audio clock keeps activation pending until the next advance.
  await page.keyboard.press('1')
  await expect(page.locator('.left')).toBeDisabled()
  await expect(page.locator('.right')).toBeDisabled()
  expect(await plays(page)).toHaveLength(before)
  await expect.poll(async () => {
    await advance(page, 25)
    return (await plays(page)).length
  }).toBe(before + 1)
  await advance(page, 6300)
  await expect(page.locator('#setup')).toBeVisible()
  expect(await page.evaluate(() => window.practices)).toBe(1)
  const count = (await flashes()).length
  await page.getByText('Back to garden').click()
  await expect(page.locator('.left')).toBeEnabled()
  await expect(page.locator('#choose')).toBeDisabled()
  await advance(page, 1500)
  expect(await plays(page)).toHaveLength(before + 8)
  const resumed = (await flashes()).slice(count)
  expect(resumed).toHaveLength(2)
  expect(resumed.map(time => time % 750)).toEqual([0, 0])
})

test('closing Timing during the replies restarts the calls before allowing auditions', async ({ page }) => {
  await ready(page)
  await enter(page, '#wake')
  await advance(page, 3300)
  await expect(page.locator('#caption')).toContainText('left bird')
  await page.click('#timing')
  const before = (await plays(page)).length
  await page.keyboard.press('Escape')
  await expect(page.locator('.left')).toBeDisabled()
  await advance(page, 5400)
  expect(await plays(page)).toHaveLength(before + 4)
  await expect(page.locator('.left')).toBeEnabled()
})

for (const activity of ['Assist', 'Timing', 'Help', 'Practice walk']) {
  test(`unanswered bird survives ${activity} and resumes with a count-in and fresh target`, async ({ page }) => {
    await ready(page)
    await enter(page, '#wake')
    const original = (await plays(page)).at(-1)!
    await advance(page, 5400)
    await expect(page.locator('.left')).toBeEnabled()
    if (activity === 'Assist') {
      await page.click('#assist')
      await advance(page, 800)
    } else if (activity === 'Help') {
      await page.click('#guide')
      await page.keyboard.press('Escape')
    } else {
      await page.click('#timing')
      if (activity === 'Practice walk') {
        await page.click('#walk')
        await advance(page, 6200)
      }
      await page.getByText('Back to garden').click()
    }

    await page.click('#pause-toggle')
    const before = (await plays(page)).length
    await page.click('#pause-toggle')
    await expect.poll(async () => (await plays(page)).length).toBe(before + 1)
    await advance(page, 3100)
    const resumed = (await plays(page)).slice(before)
    expect(resumed.map(note => Math.round((note.at - resumed[0]!.at) * 1000)))
      .toEqual([0, 750, 1500, 2250, 3000])
    expect(resumed.slice(0, 4).every(note => note.duration < .2)).toBe(true)
    expect(resumed[4]!.duration).toBeCloseTo(original.duration)
    expect(resumed[4]!.peak).not.toEqual(original.peak)
  })
}

async function tapNow(page: Page) {
  await page.evaluate(() => {
    const tap = new PointerEvent('pointerdown', { isPrimary: true, button: 0 })
    Object.defineProperty(tap, 'timeStamp', { value: performance.now() })
    document.querySelector('#stump')!.dispatchEvent(tap)
  })
}

async function calibratedWalk(page: Page, slow: boolean) {
  await ready(page)
  await enter(page, '#wake')
  if (slow) await page.click('#slow')
  await page.click('#timing')
  await page.evaluate(() => { window.tapDelay = 140 })
  await page.click('#calibrate')
  await advance(page, 18300)
  await expect(page.locator('#timing-status')).toContainText('Timing ready')
  await page.evaluate(() => {
    window.tapDelay = undefined
    window.freezeTime(true)
    document.addEventListener('garden-walk', event => {
      if (event instanceof CustomEvent) window.completedWalk = event.detail
    })
  })
  const before = (await plays(page)).length
  await page.click('#walk')
  return before
}

test('slower walk uses the same spacing and corrected tap positions in live play and replay', async ({ page }) => {
  const before = await calibratedWalk(page, true)
  await advance(page, 6200)
  await expect(page.locator('#setup')).not.toBeVisible()
  await advance(page, 200)
  await tapNow(page)
  await advance(page, 6000)
  const live = (await plays(page)).slice(before)
  const steps = live.filter(note => note.duration > .18)
  expect(steps.map(note => Math.round((note.at - steps[0]!.at) * 1000)))
    .toEqual([0, 1500, 3000, 4500, 6000, 7500, 9000, 10500])
  const walk = await page.evaluate(() => window.completedWalk)
  if (!walk?.score) throw new Error('Missing calibrated walk record')
  expect(walk.beat).toBe(1500)
  expect(walk.score.hits[0]?.offset).toBeCloseTo(210)
  await page.click('#replay-practice')
  await advance(page, 12400)
  const replay = (await plays(page)).slice(before + live.length)
  expect(replay.map(note => Math.round((note.at - replay[0]!.at) * 1000)))
    .toEqual([0, 1500, 3000, 4500, 6000, 6210, 7500, 9000, 10500])
})

test('completed walk retains raw offsets, misses and extras after capture closes', async ({ page }) => {
  await calibratedWalk(page, false)
  await advance(page, 3200)
  await tapNow(page)
  await advance(page, 300)
  await tapNow(page)
  await advance(page, 2800)
  await expect(page.locator('#setup')).toBeVisible()
  const walk = await page.evaluate(() => window.completedWalk)
  if (!walk?.score) throw new Error('Missing calibrated walk record')
  expect(walk).toMatchObject({ beat: 750, delay: 140 })
  expect(walk.score.hits[0]).toMatchObject({ rawOffset: 150, offset: 10 })
  expect(walk.score.misses).toEqual(walk.onsets.slice(1))
  expect(walk.score.extras).toHaveLength(1)
  expect(walk.score.extras[0]!.raw - walk.onsets[0]!).toBeCloseTo(450)
})
