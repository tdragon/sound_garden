import { expect, test, type Page } from '@playwright/test'
import type { GardenAction } from '../../src/garden'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const events = (page: Page) => page.evaluate(() => window.actions)

declare global {
  interface Window {
    recordAccess: (name: string) => Promise<void>
    actions: GardenAction[]
    soundStarts: number
    vibrations: number[]
    vibrationTimes: number[]
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.soundStarts = 0
    for (const [prototype, method] of [
      [AudioScheduledSourceNode.prototype, 'start'],
      [HTMLMediaElement.prototype, 'play'],
    ] as const) {
      const original = Object.getOwnPropertyDescriptor(prototype, method)
      if (!original) throw new Error('Missing audio playback method')
      Object.defineProperty(prototype, method, {
        ...original,
        value: new Proxy(original.value, {
          apply(target, receiver, args) {
            window.soundStarts++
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

test('anonymous startup and activation never request microphone access or credentials', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } })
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
    })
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
    await button(page, 'Listen').click()
    await expect(page.getByText('Comfortable? Try it again or wake the birds.')).toBeVisible()
    await button(page, 'Wake the birds').click()
    await page.keyboard.press('1')
    await expect(button(page, 'Choose')).toBeEnabled()
    await expect(page.getByText(/sign in|log in|password|create account/i)).toHaveCount(0)
    expect(errors).toEqual([])
    expect(requests).toEqual([])
  } finally {
    await context.close()
  }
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
  expect(await events(page)).toEqual([])
})

test('changing speed preserves count-in beat spacing', { tag: '@count-in' }, async ({ page }) => {
  const start = new Date('2026-01-01T00:00:00Z')
  await page.clock.install({ time: start })
  await page.goto('/')
  await button(page, 'Listen').click()
  await button(page, 'Wake the birds').click()
  await page.getByRole('switch', { name: 'Count-in vibration' }).check()
  await page.clock.pauseAt(new Date(start.getTime() + 60_000))
  const play = button(page, 'Play with me')
  const vibrationTimes = () => page.evaluate(() => window.vibrationTimes)
  const firstBeat = await page.evaluate(() => performance.now())
  await play.click()
  await page.clock.runFor(100)
  await page.keyboard.press('s')
  await page.clock.runFor(6000)
  expect((await vibrationTimes()).map(time => time - firstBeat)).toEqual([0, 1500, 3000, 4500])

  const secondStart = await page.evaluate(() => performance.now())
  await play.click()
  await page.clock.runFor(1000)
  await page.keyboard.press('s')
  await page.clock.runFor(3000)
  expect((await vibrationTimes()).slice(4).map(time => time - secondStart)).toEqual([0, 1500, 2250, 3000])
})

test('desktop keyboard layout, visible focus, slider arrows, shortcuts and focused stump Space', { tag: '@count-in' }, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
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
  await page.keyboard.press('Tab')
  await expect(button(page, 'Wake the birds')).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('r')
  await page.keyboard.press('s')
  await expect(button(page, 'Slower')).toHaveAttribute('aria-pressed', 'true')
  expect((await events(page)).slice(-2)).toEqual([{ type: 'again' }, { type: 'slow', value: true }])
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
  await page.goto('/')
  await button(page, 'Listen').click()
  await button(page, 'Wake the birds').click()
  const nests = page.locator('.nest')
  const appearance = () => nests.evaluateAll(nodes => nodes.map(n => ({
    markup: n.outerHTML, animation: n.getAnimations({ subtree: true }).length,
    bounds: n.getBoundingClientRect().toJSON(),
  })))
  await page.evaluate(() => document.fonts.ready)
  const before = await appearance()
  expect(before[0]?.bounds.x).toBeLessThan(before[1]?.bounds.x)
  expect(before.map(n => n.animation)).toEqual([0, 0])
  for (let round = 0; round < 2; round++) {
    await expect(button(page, 'Choose')).toBeDisabled()
    for (const name of ['1 Left nest', '2 Right nest']) {
      await page.keyboard.press(name[0]!)
      await expect(button(page, name)).toBeFocused()
      await expect(page.locator('#caption')).toHaveText('Which bird sang it back?')
      expect(await appearance()).toEqual(before)
    }
    expect((await events(page)).filter(e => e.type === 'choose')).toHaveLength(round)
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    if (!round) await button(page, 'Next pair').click()
  }
  const actions = await events(page)
  const auditions = actions.filter(e => e.type === 'audition')
  expect(auditions.map(e => e.position)).toEqual([0, 1, 0, 1])
  const voices = auditions.map(e => e.voice)
  expect(voices[0]).not.toEqual(voices[1])
  expect(voices.slice(2)).toEqual(voices.slice(0, 2).reverse())
  expect(actions.filter(e => e.type === 'choose').map(e => e.voice)).toEqual([voices[1], voices[3]])
})

test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 800 } })

  test('narrow touch layout separates targets, taps once on contact and offers count-in vibration', { tag: '@count-in' }, async ({ page }) => {
    await page.clock.install()
    await page.goto('/')
    await button(page, 'Increase volume').tap()
    await expect(page.getByRole('slider')).toHaveValue('15')
    await button(page, 'Decrease volume').tap()
    await button(page, 'Listen').tap()
    await button(page, 'Wake the birds').tap()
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
    await button(page, 'Space Stump').tap()
    expect((await events(page)).filter(e => e.type === 'tap')).toHaveLength(1)
    await button(page, '1 Left nest').tap()
    await expect(button(page, 'Choose')).toBeEnabled()
    await button(page, 'Choose').tap()
    expect((await events(page)).at(-1)).toMatchObject({ type: 'choose', position: 0 })
  })
})
