import { expect, test as base, type BrowserContext, type Page } from '@playwright/test'
import type { TapProgress } from '../../src/lessons/taps'

declare global {
  interface Window {
    sounds: { at: number, length: number }[]
    taps: Record<string, TapProgress>
    practiced: number
    run: (ms: number) => void
  }
}

// Without a saved choice the page speaks the language of its markup. The change before the game starts
// leaves the storage alone, because some tests look at an empty one.
export const inEnglish = (target: BrowserContext | Page) => target.addInitScript(() =>
  document.addEventListener('readystatechange', () => { document.documentElement.lang = 'en' }, { once: true }))
export const test = base.extend({
  async context({ context }, use) {
    await inEnglish(context)
    await use(context)
  },
})

// Checks the screen in Russian and then in English. The press moves no focus.
export async function inBoth(page: Page, check: (language: string) => Promise<void>) {
  for (const language of ['ru', 'en']) {
    await page.locator(`.languages [value=${language}]`).evaluate((node: HTMLElement) => node.click())
    await check(language)
  }
}

export type Tap = (page: Page) => Promise<void>
export const touch: Tap = page => page.locator('#stump').tap()
export const space: Tap = page => page.keyboard.press('Space')
export const caption = (page: Page) => page.locator('#caption')
export const progress = (page: Page, name: string) => page.evaluate(key => window.taps[key]!, name)
// The beat of the open walk of Keep the beat. The practice walk joins the used list only with its answer.
export const tempo = async (page: Page) => 60_000 / Number(((await progress(page, 'garden-pulse')).used.at(-1) ?? 'walk-80').split('/')[0]!.slice(5))
const lengths = { step: 193, knock: 205, click: 136 }
export const starts = (page: Page, sound: keyof typeof lengths) => page.evaluate(ms =>
  window.sounds.filter(s => s.length === ms).map(s => s.at), lengths[sound])
export const run = (page: Page, ms: number) => page.evaluate(time => window.run(time), ms)
export const clear = (page: Page) => page.evaluate(() => { window.sounds = [] })

// A save whose player already answered the practice walk, so Keep the beat opens with a fading one. Call it before open().
export const practised = (page: Page) => page.addInitScript(() => {
  if (!localStorage.getItem('sound-garden')) {
    localStorage.setItem('sound-garden', JSON.stringify({ pulse: { used: ['walk-80'], trials: [], mastered: false } }))
  }
})

// One simulated clock drives audio time, event timestamps, the 25 ms scheduler and frames.
export async function open(page: Page) {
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
  await listen(page)
}

export async function listen(page: Page) {
  await page.click('#listen')
  await expect.poll(async () => {
    await run(page, 50)
    return page.locator('#wake').isVisible()
  }, { intervals: [10] }).toBe(true)
}

// Every activity waits behind its instruction until Start.
export async function start(page: Page, title?: string) {
  const instruction = page.locator('#instruction')
  await expect(instruction).toBeVisible()
  if (title) await expect(instruction.getByRole('heading')).toHaveText(title)
  await instruction.getByRole('button', { name: 'Start' }).click()
  await expect(instruction).toBeHidden()
}

export async function enter(page: Page, button: string, title?: string) {
  await page.click(button)
  await start(page, title)
}

export async function visit(page: Page, name: string) {
  await page.click('#map-open')
  await page.getByRole('button', { name: `Start ${name}`, exact: true }).click()
}

export async function birds(page: Page) {
  await enter(page, '#wake', 'Meet the birds')
  await page.click('#assist')
  await run(page, 5400)
  await page.click('#next')
  await page.click('#assist')
  await run(page, 5400)
  await expect(caption(page)).toContainText('timbre')
}

export async function captionIsClear(page: Page) {
  const header = (await page.locator('.master').boundingBox())!
  const text = (await caption(page).boundingBox())!
  expect(text.y).toBeGreaterThan(header.y + header.height)
}

// Tap at these times after now, then run to the end of the phrase.
export async function play(page: Page, tap: Tap, times: number[], end: number) {
  let now = 0
  for (const time of times) {
    await run(page, time - now)
    now = time
    await tap(page)
  }
  await run(page, end - now)
}

const lead = 50
export const bar = (steps: number[], start: number, beat: number) => steps.map(step => lead + start + step * beat)

export async function calibrate(page: Page, tap: Tap, method: 'pointer' | 'keyboard') {
  await page.click('#timing')
  await page.selectOption('#input-route', method)
  await page.click('#calibrate')
  await play(page, tap, bar(Array.from({ length: 20 }, (_, i) => i), 3000, 750), 18400)
  await expect(page.locator('#timing-status')).toHaveText('Timing ready for this setup.')
  await page.getByText('Back to garden').click()
}

export async function opening(page: Page, tap: Tap) {
  await enter(page, '#next', 'Walk with the beetle')
  await expect(page.locator('#stump')).toBeFocused()
  await play(page, tap, bar([4,5,6,7], 0, 750), 6200)
  await expect(caption(page)).toContainText('That steady step is the pulse.')
  await enter(page, '#next', 'Echo the woodpecker')
}

// The woodpecker echo without scored timing ends in a comparison that leads on to the concert.
export async function toConcert(page: Page) {
  await birds(page)
  await opening(page, space)
  await page.click('#assist')
  await run(page, 9200)
  await expect(page.locator('#next')).toHaveText('Concert')
  await enter(page, '#next', 'Concert')
  await expect(caption(page)).toHaveText('Four steps, then everyone plays.')
}

// Buttons keep a 44 px target and never overlap.
export async function targetsAreClear(page: Page) {
  const boxes = await page.locator('button:visible:enabled').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().toJSON()))
  for (const [i, a] of boxes.entries()) {
    expect(Math.min(a.width, a.height)).toBeGreaterThanOrEqual(44)
    for (const b of boxes.slice(i + 1)) {
      expect(Math.max(a.left-b.right, b.left-a.right, a.top-b.bottom, b.top-a.bottom)).toBeGreaterThan(0)
    }
  }
}

// Everything a player needs is on screen, and no two parts overlap.
export const fits = (page: Page, plot: '#steps' | '#graph') => inBoth(page, language => fitsIn(page, plot, language))
async function fitsIn(page: Page, plot: '#steps' | '#graph', language: string) {
  for (const [width, height] of [[360, 800], [844, 390], [820, 1180]] as const) {
    await page.setViewportSize({ width, height })
    await expect(page.locator(plot)).toBeVisible()
    // The footer of a sideways phone lies below the fold, as it did before the row.
    const parts = await page.locator(`${plot}, #sign:visible, #verdict:visible, #caption, #count:visible, ${
      height < 500 ? ':not(footer) > ' : ''}button:visible:enabled`).evaluateAll(nodes => nodes.map(node => {
      // A line of text can be narrower than its block.
      const text = document.createRange()
      text.selectNodeContents(node)
      const { left, right, top, bottom } = (['verdict', 'caption', 'count'].includes(node.id) ? text : node).getBoundingClientRect()
      return { name: node.id || node.textContent!.trim(), button: node.tagName === 'BUTTON', left, right, top, bottom }
    }))
    for (const [i, a] of parts.entries()) {
      const where = `${a.name} at ${width}x${height} in ${language}`
      expect(a.left, where).toBeGreaterThanOrEqual(0)
      expect(a.top, where).toBeGreaterThanOrEqual(0)
      expect(a.right, where).toBeLessThanOrEqual(width)
      expect(a.bottom, where).toBeLessThanOrEqual(height)
      if (a.button) expect(Math.min(a.right - a.left, a.bottom - a.top), where).toBeGreaterThanOrEqual(44)
      for (const b of parts.slice(i + 1)) {
        expect(Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom), `${where} and ${b.name}`).toBeGreaterThanOrEqual(0)
      }
    }
    const bubble = (await page.locator('.bubble').boundingBox())!
    expect(bubble.y + bubble.height).toBeLessThan((await page.locator('#stump').boundingBox())!.y)
  }
}
