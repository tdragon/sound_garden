import { expect, type Page } from '@playwright/test'
import { inEnglish, test } from './visit'
import type { GardenAction } from '../../src/garden'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
// The bird pair waits behind its instruction.
async function wake(page: Page) {
  await button(page, 'Wake the birds').click()
  await button(page, 'Start').click()
}
const events = (page: Page) => page.evaluate(() => window.actions)

declare global {
  interface Window {
    recordAccess: (name: string) => Promise<void>
    outputPeak: () => number
    previewSilence: () => number
    actions: GardenAction[]
    soundStarts: number
    startedBuffers: AudioBuffer[]
    vibrations: number[]
    vibrationTimes: number[]
    pulseTimes: number[]
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.soundStarts = 0
    window.startedBuffers = []
    for (const [prototype, method] of [
      [AudioScheduledSourceNode.prototype, 'start'],
      [AudioBufferSourceNode.prototype, 'start'],
      [HTMLMediaElement.prototype, 'play'],
    ] as const) {
      const original = Object.getOwnPropertyDescriptor(prototype, method)
      if (!original) throw new Error('Missing audio playback method')
      Object.defineProperty(prototype, method, {
        ...original,
        value: new Proxy(original.value, {
          apply(target, receiver, args) {
            window.soundStarts++
            if (receiver instanceof AudioBufferSourceNode && receiver.buffer) window.startedBuffers.push(receiver.buffer)
            return Reflect.apply(target, receiver, args)
          },
        }),
      })
    }
    window.actions = []
    window.vibrations = []
    window.vibrationTimes = []
    document.addEventListener('garden-action', event => {
      if (event instanceof CustomEvent) window.actions.push(event.detail)
    })
    Object.defineProperty(navigator, 'vibrate', {
      value: (duration: number) => {
        window.vibrations.push(duration)
        window.vibrationTimes.push(performance.now())
        return true
      },
    })
  })
})

// Measure the signal sent to the speakers, including master volume and mute.
function monitorOutput() {
  let output: AnalyserNode | undefined
  AudioNode.prototype.connect = new Proxy(AudioNode.prototype.connect, {
    apply(connect, source: AudioNode, args) {
      const result = Reflect.apply(connect, source, args)
      if (args[0] === source.context.destination) {
        output = source.context.createAnalyser()
        output.fftSize = 16384
        source.connect(output)
      }
      return result
    },
  })
  window.outputPeak = () => {
    if (!output) return 0
    const samples = new Float32Array(output.fftSize)
    output.getFloatTimeDomainData(samples)
    let peak = 0
    for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
    return peak
  }
}

test('first chirp caps high entry volume, respects quieter settings and allows louder replays', async ({ page }) => {
  await page.addInitScript(monitorOutput)
  await page.goto('/')
  const slider = page.getByRole('slider')
  async function chirpPeak() {
    let peak = 0
    await expect.poll(async () => {
      peak = Math.max(peak, await page.evaluate(() => window.outputPeak()))
      return button(page, 'Again').isVisible()
    }, { intervals: [50] }).toBe(true)
    return peak
  }
  await slider.press('End')
  await expect(slider).toHaveValue('100')
  await button(page, 'Listen').click()
  // The preview sample reaches the mix ceiling of 0.9 before master gain.
  expect(await chirpPeak()).toBeCloseTo(.09, 2)
  await expect(slider).toHaveValue('10')
  await slider.press('End')
  await expect(slider).toHaveValue('100')
  await button(page, 'Mute').click()
  await button(page, 'Unmute').click()
  await button(page, 'Listen').click()
  expect(await chirpPeak()).toBeCloseTo(.09, 2)
  await expect(slider).toHaveValue('10')
  await button(page, 'Increase volume').click()
  await button(page, 'Again').click()
  expect(await chirpPeak()).toBeCloseTo(.135, 2)
  await page.reload()
  await button(page, 'Decrease volume').click()
  await button(page, 'Listen').click()
  expect(await chirpPeak()).toBeCloseTo(.045, 2)
  await expect(slider).toHaveValue('5')
  await button(page, 'Mute').click()
  await button(page, 'Unmute').click()
  await button(page, 'Listen').click()
  expect(await chirpPeak()).toBeCloseTo(.045, 2)
  await expect(slider).toHaveValue('5')
})

test('early auditions cannot interrupt the visitor or either reply', async ({ page }) => {
  await page.clock.install()
  await page.addInitScript(() => {
    Object.defineProperty(AudioContext.prototype, 'currentTime', { get: () => performance.now() / 1000 })
  })
  await page.goto('/')
  await button(page, 'Listen').click()
  await expect(button(page, 'Wake the birds')).toBeVisible()
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)))
  await wake(page)
  const left = button(page, '1 Left nest')
  const right = button(page, '2 Right nest')
  const choose = button(page, 'Choose')
  for (let call = 0; call < 4; call++) {
    await page.clock.fastForward(call === 0 ? 200 : 1500)
    await page.keyboard.press('1')
    await page.keyboard.press('2')
    await page.locator('.right').evaluate(node => (node as HTMLButtonElement).click())
    expect((await events(page)).filter(e => e.type === 'audition')).toEqual([])
    await expect(left).toBeDisabled()
    await expect(right).toBeDisabled()
    await expect(choose).toBeDisabled()
    expect(await page.evaluate(() => window.soundStarts)).toBe(call + 2) // includes preview
    await expect(page.locator('#caption')).toHaveText(call < 2 ?
      'Listen to our visitor.' : 'Now listen to the left bird, then the right.')
  }
  await page.clock.fastForward(650)
  await expect(left).toBeEnabled()
  await expect(right).toBeEnabled()
  await expect(page.locator('#caption')).toHaveText('Which bird sang it back?')
  await expect(choose).toBeDisabled()
  await page.keyboard.press('1')
  await expect(choose).toBeEnabled()
})

test('anonymous startup and activation never request microphone access or credentials', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } })
  await inEnglish(context)
  try {
    await context.grantPermissions([])
    const requests: string[] = []
    await context.exposeFunction('recordAccess', (name: string) => requests.push(name))
    await context.addInitScript(() => {
      function block(target: object, key: string) {
        Object.defineProperty(target, key, {
          value: async () => {
            await window.recordAccess(key)
            throw new DOMException('Denied', 'NotAllowedError')
          },
        })
      }
      block(MediaDevices.prototype, 'getUserMedia')
      for (const name of ['getUserMedia', 'webkitGetUserMedia', 'mozGetUserMedia']) {
        block(Navigator.prototype, name)
      }
      block(CredentialsContainer.prototype, 'get')
      block(CredentialsContainer.prototype, 'create')

      AudioBufferSourceNode.prototype.start = new Proxy(AudioBufferSourceNode.prototype.start, {
        apply(start, source: AudioBufferSourceNode, args) {
          const end = (args[0] ?? source.context.currentTime) + source.buffer!.duration
          window.previewSilence = () => source.context.currentTime - end
          return Reflect.apply(start, source, args)
        },
      })
    })
    await context.addInitScript(monitorOutput)
    const page = await context.newPage()
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('/')
    expect(await page.evaluate(async () =>
      (await navigator.permissions.query({ name: 'microphone' })).state)).toBe('denied')
    await expect(page.getByRole('heading', { name: 'Sound Garden' })).toBeVisible()
    await expect(page.getByText("Want to hear who's here?")).toBeVisible()
    await expect(page.getByRole('slider', { name: 'Volume' })).toHaveValue('10')
    await expect(button(page, 'Mute')).toBeVisible()
    await expect(button(page, 'Pause')).toBeVisible()
    await expect(page.locator('input:not([type=range],[type=checkbox]),audio[autoplay],video[autoplay]')).toHaveCount(0)
    const peak = () => page.evaluate(() => window.outputPeak())
    expect(await peak()).toBe(0)
    await button(page, 'Listen').click()
    await expect.poll(peak, { message: 'Listen should produce a quiet chirp', intervals: [50] }).toBeGreaterThan(.005)
    await expect(page.getByText('Comfortable? Try it again or wake the birds.')).toBeVisible()
    expect(await page.evaluate(() => window.previewSilence())).toBeGreaterThanOrEqual(2)
    expect(await peak()).toBe(0)
    await button(page, 'Again').click()
    await expect.poll(peak, { message: 'Again should repeat the chirp', intervals: [50] }).toBeGreaterThan(.005)
    await wake(page)
    await expect.poll(peak, { message: 'Wake should play the visitor' }).toBeGreaterThan(.005)
    // The opening lesson finishes both replies before accepting auditions.
    await expect(button(page, '1 Left nest')).toBeEnabled({ timeout: 8000 })
    await page.keyboard.press('1')
    await expect(button(page, 'Choose')).toBeEnabled()
    await expect(page.getByText(/sign in|log in|password|create account/i)).toHaveCount(0)
    expect(errors).toEqual([])
    expect(requests).toEqual([])
  } finally {
    await context.close()
  }
})

test('a failed preview offers Listen again and an interrupted preview cannot unlock Wake', async ({ page }) => {
  await page.route('**/audio/preview.wav', route => route.abort(), { times: 1 })
  await page.goto('/')
  const listen = button(page, 'Listen')
  const wake = button(page, 'Wake the birds')
  const starts = () => page.evaluate(() => window.soundStarts)
  await listen.click()
  await expect(page.getByRole('status').filter({ hasText: 'Sound unavailable' })).toBeVisible()
  await expect(listen).toBeFocused()
  await expect(wake).toBeHidden()
  expect(await starts()).toBe(0)

  await page.keyboard.press('Enter')
  await expect.poll(starts).toBe(1)
  await expect(wake).toBeHidden()
  await page.keyboard.press('m')
  await page.keyboard.press('m')
  await expect(listen).toBeVisible()
  await expect(wake).toBeHidden()
  await listen.click()
  await expect(wake).toBeVisible()
  expect(await starts()).toBe(2)
})

test('startup stays silent until Listen and exposes guide, residents and shortcut help', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('img', { name: 'Beetle' })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Woodpecker' })).toBeVisible()
  for (const name of ['1 Left nest', '2 Right nest', 'Space Stump']) {
    await expect(button(page, name)).toBeDisabled()
  }
  await button(page, 'Garden guide').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Garden guide')).toBeFocused()
  await button(page, 'Shortcuts').click()
  await expect(page.getByRole('dialog')).toContainText('Tab')
  await button(page, 'Close').click()
  await page.getByRole('slider').focus()
  for (const key of ['Space','1','2','r','s']) await page.keyboard.press(key)
  expect(await events(page)).toEqual([])
  expect(await page.evaluate(() => window.soundStarts)).toBe(0)
  await button(page, 'Listen').click()
  await button(page, 'Again').click()
  expect(await events(page)).toEqual([{ type: 'listen' }, { type: 'listen' }])
  await page.reload()
  await expect(button(page, 'Listen')).toBeVisible()
  expect(await page.evaluate(() => window.soundStarts)).toBe(0)
  expect(await events(page)).toEqual([])
})

async function prepareBeatClock(page: Page) {
  const start = new Date('2026-01-01T00:00:00Z')
  await page.clock.install({ time: start })
  await page.addInitScript(() => {
    Object.defineProperty(AudioContext.prototype, 'currentTime', { get: () => performance.now() / 1000 })
  })
  await page.goto('/')
  await button(page, 'Listen').click()
  await expect(button(page, 'Wake the birds')).toBeVisible()
  await page.getByRole('switch', { name: 'Count-in vibration' }).check()
  await page.clock.pauseAt(new Date(start.getTime() + 60_000))
  // A controlled 20 Hz display puts every scheduled downbeat on a frame.
  await page.evaluate(() => {
    window.requestAnimationFrame = draw => window.setTimeout(() => draw(performance.now()), 50)
    window.cancelAnimationFrame = id => window.clearTimeout(id)
    window.pulseTimes = []
    const light = document.querySelector<HTMLElement>('.pulse i')!
    const animate = light.animate.bind(light)
    light.animate = (...args) => {
      window.pulseTimes.push(performance.now())
      return animate(...args)
    }
  })
}

test('resuming a question locks both nests through slow activation, count-in and replies', async ({ page }) => {
  await prepareBeatClock(page)
  await wake(page)
  await page.clock.fastForward(5400)
  const left = button(page, '1 Left nest')
  const right = button(page, '2 Right nest')
  const choose = button(page, 'Choose')
  await expect(left).toBeEnabled()
  await page.keyboard.press('Escape')
  await page.evaluate(() => {
    const resume = AudioContext.prototype.resume
    AudioContext.prototype.resume = async function () {
      await new Promise(resolve => setTimeout(resolve, 1000))
      return resume.call(this)
    }
    window.soundStarts = 0
  })
  await page.keyboard.press('Escape')
  await page.keyboard.press('1')
  await page.clock.fastForward(500)
  expect((await events(page)).filter(e => e.type === 'audition')).toEqual([])
  async function locked(starts: number) {
    expect(await page.evaluate(() => window.soundStarts)).toBe(starts)
    await expect(left).toBeDisabled()
    await expect(right).toBeDisabled()
    await expect(choose).toBeDisabled()
  }
  await locked(0)
  await page.clock.fastForward(500)
  await page.clock.runFor(2500)
  await locked(4)
  expect(await page.evaluate(() => window.vibrations)).toHaveLength(4)
  for (let call = 1; call <= 4; call++) {
    await page.clock.fastForward(call === 1 ? 1000 : 1500)
    await locked(4 + call)
  }
  await page.clock.fastForward(500)
  await expect(left).toBeEnabled()
  await expect(right).toBeEnabled()
  await expect(choose).toBeDisabled()
})

test('neutral pulse continues through Wake, quiet beats and nest auditions', async ({ page }) => {
  await prepareBeatClock(page)
  const firstBeat = await page.evaluate(() => performance.now() + 50)
  const flashes = () => page.evaluate(start => window.pulseTimes.map(t => t - start), firstBeat)
  await wake(page)
  await page.clock.runFor(6100)
  await button(page, '1 Left nest').click()
  await page.clock.runFor(1500)
  const expected = Array.from({ length: 11 }, (_, i) => i * 750)
  expect(await flashes()).toEqual(expected)
  expect(await page.evaluate(() => window.vibrations)).toEqual([])
  await button(page, 'Choose').click()
  await page.clock.runFor(1500)
  expect(await flashes()).toEqual(expected)
})

test('changing speed preserves count-in beat spacing', { tag: '@count-in' }, async ({ page }) => {
  await prepareBeatClock(page)
  await wake(page)
  const play = button(page, 'Play with me')
  const vibrationTimes = () => page.evaluate(() => window.vibrationTimes)
  const firstBeat = await page.evaluate(() => performance.now() + 50)
  await play.click()
  await page.clock.runFor(150)
  await page.keyboard.press('s')
  await page.clock.runFor(7500)
  expect((await vibrationTimes()).map(time => time - firstBeat)).toEqual([0, 1500, 3000, 4500])
  expect(await page.evaluate(start => window.pulseTimes.map(t => t - start), firstBeat))
    .toEqual([0, 1500, 3000, 4500, 6000, 7500])

  const secondStart = await page.evaluate(() => performance.now() + 50)
  await play.click()
  await page.clock.runFor(1000)
  await page.keyboard.press('s')
  await page.clock.runFor(3750)
  expect((await vibrationTimes()).slice(4).map(time => time - secondStart)).toEqual([0, 1500, 2250, 3000])
  await button(page, 'Pause').click()
  await page.clock.runFor(1500)
  expect(await page.evaluate(start => window.pulseTimes.slice(6).map(t => t - start), secondStart))
    .toEqual([0, 1500, 2250, 3000, 3750, 4500])
})

test('desktop keyboard layout, visible focus, slider arrows, shortcuts and focused stump Space', { tag: '@count-in' }, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  await page.keyboard.press('Tab')
  await expect(button(page, 'Map')).toBeFocused()
  for (const name of ['ENG, English', 'RUS, Русский']) {
    await page.keyboard.press('Tab')
    await expect(button(page, name)).toBeFocused()
  }
  await page.keyboard.press('Tab')
  const decrease = button(page, 'Decrease volume')
  await expect(decrease).toBeFocused()
  await expect(decrease).toHaveCSS('outline-style', 'solid')
  await page.keyboard.press('Tab')
  const volume = page.getByRole('slider')
  await expect(volume).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(volume).toHaveValue('11')
  await page.keyboard.press('ArrowLeft')
  await expect(volume).toHaveValue('10')
  for (const name of ['Increase volume', 'Mute', 'Pause', 'Garden guide', 'Listen']) {
    await page.keyboard.press('Tab')
    await expect(button(page, name)).toBeFocused()
    await expect(button(page, name)).toBeInViewport({ ratio: 1 })
  }
  await page.keyboard.press('Enter')
  await expect(button(page, 'Again')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(button(page, 'Wake the birds')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(button(page, 'Start')).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('r')
  await page.keyboard.press('s')
  await expect(button(page, 'Slower')).toHaveAttribute('aria-pressed', 'true')
  expect((await events(page)).slice(-2)).toEqual([{ type: 'again' }, { type: 'slow', value: true }])
  await expect(button(page, '2 Right nest')).toBeEnabled({ timeout: 13000 })
  await page.keyboard.press('2')
  await page.keyboard.press('Space')
  expect((await events(page)).some(e => e.type === 'tap')).toBe(false)
  await page.keyboard.press('Tab')
  await expect(button(page, 'Choose')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(button(page, 'Space Stump')).toBeFocused()
  await page.keyboard.down('Space')
  await page.keyboard.down('Space')
  await page.keyboard.up('Space')
  const taps = (await events(page)).filter(e => e.type === 'tap')
  expect(taps).toHaveLength(1)
  expect(taps[0]?.time).toBeGreaterThan(0)
  await page.keyboard.press('Escape')
  await expect(button(page, 'Resume')).toBeVisible()
  await page.keyboard.press('r')
  await page.keyboard.press('1')
  expect((await events(page)).at(-1)).toEqual({ type: 'pause', value: true })
  await page.keyboard.press('Escape')
  await expect(button(page, 'Space Stump')).toBeFocused()
  const resumed = (await events(page)).length
  await page.keyboard.press('Space')
  expect((await events(page)).slice(resumed)).toMatchObject([{ type: 'tap', time: expect.any(Number) }])
  await button(page, 'Space Stump').hover()
  await page.mouse.down()
  expect((await events(page)).filter(e => e.type === 'tap')).toHaveLength(3)
  await page.mouse.up()
  expect((await events(page)).filter(e => e.type === 'tap')).toHaveLength(3)
  await page.keyboard.press('m')
  await expect(button(page, 'Unmute')).toBeVisible()
  await page.keyboard.press('2')
  await expect(button(page, 'Choose')).toBeHidden()
  expect((await events(page)).at(-1)).toEqual({ type: 'mute', value: true })
  await page.keyboard.press('m')
  await expect(button(page, 'Listen')).toBeVisible()
})

test('shuffled positional shortcuts audition without revealing the answer and Choose confirms separately', async ({ page }) => {
  await prepareBeatClock(page)
  await page.evaluate(() => { Math.random = () => .25 })
  await wake(page)
  const nests = page.locator('.nest')
  const appearance = () => nests.evaluateAll(nodes => nodes.map(n => ({
    markup: n.outerHTML, animation: n.getAnimations({ subtree: true }).length,
    bounds: n.getBoundingClientRect().toJSON(),
  })))
  await page.evaluate(() => document.fonts.ready)
  await page.clock.fastForward(5400)
  await expect(nests.first()).toBeEnabled()
  const before = await appearance()
  expect(before[0]?.bounds.x).toBeLessThan(before[1]?.bounds.x)
  expect(before.map(n => n.animation)).toEqual([0, 0])
  for (let round = 0; round < 2; round++) {
    // Compare the actual visitor buffer with the two automatic replies.
    const matches = await page.evaluate(() => {
      const [visitor, repeat, left, right] = window.startedBuffers.slice(-4)
      return [repeat, left, right].map(buffer => buffer === visitor)
    })
    expect(matches).toEqual(round === 0 ? [true, true, false] : [true, false, true])
    await expect(button(page, 'Choose')).toBeDisabled()
    for (const name of ['1 Left nest', '2 Right nest']) {
      await page.keyboard.press(name[0]!)
      await expect(button(page, name)).toBeFocused()
      await expect(page.locator('#caption')).toHaveText('Which bird sang it back?')
      expect(await appearance()).toEqual(before)
    }
    expect((await events(page)).filter(e => e.type === 'choose')).toHaveLength(round)
    if (round === 0) {
      await page.keyboard.press('1')
      await page.keyboard.press('Tab')
    }
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await page.clock.runFor(900)
    if (round === 0) {
      await page.evaluate(() => { Math.random = () => .75 })
      await button(page, 'Next pair').click()
      await page.clock.fastForward(5400)
      await expect(nests.first()).toBeEnabled()
    }
  }
  const actions = await events(page)
  const auditions = actions.filter(e => e.type === 'audition')
  expect(auditions.map(e => e.position)).toEqual([0, 1, 0, 0, 1])
  expect(auditions.map(e => e.voice)).toEqual(['flute', 'trumpet', 'flute', 'flute', 'trumpet'])
  expect(actions.filter(e => e.type === 'choose').map(e => e.voice)).toEqual(['flute', 'trumpet'])
})

test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 800 } })

  test('narrow touch layout separates targets, taps once on contact and offers count-in vibration', { tag: '@count-in' }, async ({ page }) => {
    await page.clock.install()
    await page.addInitScript(() => {
      Object.defineProperty(AudioContext.prototype, 'currentTime', { get: () => performance.now() / 1000 })
    })
    await page.goto('/')
    await button(page, 'Increase volume').tap()
    await expect(page.getByRole('slider')).toHaveValue('15')
    await button(page, 'Listen').tap()
    await expect(page.getByRole('slider')).toHaveValue('10')
    await button(page, 'Wake the birds').tap()
    await button(page, 'Start').tap()
    await page.evaluate(() => document.fonts.ready)
    const boxes = await page.locator('button:visible, footer label').evaluateAll(nodes =>
      nodes.map(n => n.getBoundingClientRect().toJSON()))
    for (const [i, a] of boxes.entries()) {
      expect(Math.min(a.width, a.height)).toBeGreaterThanOrEqual(44)
      expect(Math.min(a.top, a.left)).toBeGreaterThanOrEqual(0)
      expect(a.right).toBeLessThanOrEqual(360)
      expect(a.bottom).toBeLessThanOrEqual(800)
      for (const b of boxes.slice(i+1)) {
        expect(Math.max(a.left-b.right, b.left-a.right, a.top-b.bottom, b.top-a.bottom)).toBeGreaterThan(0)
      }
    }
    await button(page, 'Play with me').tap()
    await page.clock.runFor(3100)
    expect(await page.evaluate(() => window.vibrations)).toEqual([])
    await page.getByRole('switch', { name: 'Count-in vibration' }).tap()
    await button(page, 'Play with me').tap()
    await page.clock.runFor(3900)
    expect(await page.evaluate(() => window.vibrations)).toEqual([35,35,35,35])
    await page.clock.fastForward(4600)
    await button(page, 'Next pair').tap()
    await page.clock.fastForward(5400)
    await button(page, 'Space Stump').tap()
    expect((await events(page)).filter(e => e.type === 'tap')).toHaveLength(1)
    await button(page, '1 Left nest').tap()
    await expect(button(page, 'Choose')).toBeEnabled()
    await button(page, 'Choose').tap()
    expect((await events(page)).at(-1)).toMatchObject({ type: 'choose', position: 0 })
  })
})
