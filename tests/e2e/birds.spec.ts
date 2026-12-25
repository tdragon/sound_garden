import { expect, type Page } from '@playwright/test'
import type { BirdProgress } from '../../src/lessons/birds'
import { enter, test } from './visit'

declare global {
  interface Window {
    calls: { at: number, buffer: number }[]
    birds: BirdProgress
    draws: number[]
    flashes: number[]
  }
}

// Jump to the last beat of a phrase. Recorded start times still show its order and spacing.
async function advance(page: Page, ms: number) {
  await page.clock.fastForward(ms - 100)
  await page.clock.runFor(100)
}
const progress = (page: Page) => page.evaluate(() => window.birds)
const calls = (page: Page) => page.evaluate(() => window.calls)

async function wake(page: Page, draws = [0,0,.9,0]) {
  const start = new Date('2026-03-01T10:00:00Z')
  await page.clock.install({ time: start })
  await page.addInitScript(() => {
    Object.defineProperty(AudioContext.prototype, 'currentTime', { get: () => performance.now() / 1000 })
    window.calls = []
    const buffers: AudioBuffer[] = []
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function(at = 0) {
      if (!buffers.includes(this.buffer!)) buffers.push(this.buffer!)
      window.calls.push({ at: Math.round(at * 1000), buffer: buffers.indexOf(this.buffer!) })
      start.call(this, at)
    }
    document.addEventListener('garden-birds', e => {
      if (e instanceof CustomEvent) window.birds = e.detail
    })
  })
  await page.goto('/')
  await page.click('#listen')
  await expect(page.locator('#wake')).toBeVisible()
  await page.clock.pauseAt(new Date(start.getTime() + 60_000))
  await page.evaluate(values => {
    window.draws = values
    Math.random = () => window.draws.shift() ?? 0
    window.calls = []
    // At 20 Hz the scheduler always runs before the frame that ends a phrase.
    window.requestAnimationFrame = draw => window.setTimeout(() => draw(performance.now()), 50)
    window.cancelAnimationFrame = id => window.clearTimeout(id)
    window.flashes = []
    const light = document.querySelector<HTMLElement>('.pulse i')!
    const animate = light.animate.bind(light)
    light.animate = (...args) => {
      window.flashes.push(performance.now())
      return animate(...args)
    }
  }, draws)
  await enter(page, '#wake', 'Meet the birds')
}

async function stage(page: Page) {
  await wake(page, [0, 0, .9, 0, 0, 0, .9, 0])
  for (let i = 0; i < 2; i++) {
    await page.click('#assist')
    await advance(page, 5400)
    if (i) await enter(page, '#onward', 'Find the bird')
    else await page.click('#next')
  }
  await advance(page, 2400)
}

test('birds wait for both replies, stay neutral and shuffle keyboard auditions before Choose', async ({ page }) => {
  await wake(page)
  const caption = page.locator('#caption')
  const nests = page.locator('.nest')
  const appearance = () => nests.evaluateAll(nodes => nodes.map(n => [
    n.outerHTML, n.getAnimations({ subtree: true }).length, n.getBoundingClientRect().toJSON(),
  ]))
  const before = await appearance()
  await expect(caption).toHaveText('Listen to our visitor.')
  await advance(page, 3100)
  await expect(caption).toContainText('left bird, then the right')
  await expect(page.locator('#again')).toBeFocused()
  await page.keyboard.press('1')
  await page.keyboard.press('2')
  await advance(page, 2100)
  expect(await appearance()).toEqual(before)
  await expect(page.locator('.right')).toBeDisabled()
  await expect(page.locator('#choose')).toBeDisabled()
  const notes = await calls(page)
  expect(notes.map(c => c.at - notes[0]!.at)).toEqual([0,1500,3000,4500])
  const flute = notes[0]!.buffer
  const trumpet = notes[3]!.buffer
  expect(flute).not.toBe(trumpet)
  expect(notes.map(c => c.buffer)).toEqual([flute,flute,flute,trumpet])
  await advance(page, 120000)
  const waiting = await appearance()
  await page.keyboard.press('1')
  await expect(page.locator('.left')).toBeFocused()
  await expect(page.locator('#caption')).toHaveText('Which bird sang it back?')
  expect(await appearance()).toEqual(waiting)
  expect((await calls(page)).at(-1)?.buffer).toBe(flute)
  await page.click('#choose')
  await advance(page, 900)
  await expect(page.locator('.left .hatchling')).toBeVisible()
  await expect(page.locator('.left')).toHaveAttribute('data-voice', 'flute')
  await page.click('#next')
  await expect(page.locator('[data-voice]')).toHaveCount(0)
  await advance(page, 5400)
  // The second round sings both voices on another note.
  const second = (await calls(page)).slice(-4).map(c => c.buffer)
  expect(second).toEqual([second[0],second[0],second[2],second[0]])
  expect(new Set([flute,trumpet,...second]).size).toBe(4)
  expect(await appearance()).toEqual(waiting)
  await page.keyboard.press('2')
  expect((await calls(page)).at(-1)?.buffer).toBe(second[0])
  await page.click('#choose')
  await advance(page, 900)
  await expect(caption).toContainText('The call was a trumpet, the other bird a flute. That difference is called timbre.')
  await expect(page.locator('.right')).toHaveAttribute('data-voice', 'trumpet')
})

test('a revealed bird has its own colour for each instrument', async ({ page }) => {
  await page.goto('/')
  const colours = await page.locator('.left').evaluate((nest: HTMLElement) => ['flute', 'clarinet', 'violin', 'trumpet'].map(voice => {
    nest.dataset.voice = voice
    return getComputedStyle(nest.querySelector('.hatchling')!).filter
  }))
  expect(new Set(colours).size).toBe(4)
})

test('birds compare a miss in order, keep nests closed through retries and demonstrate the match', async ({ page }) => {
  await wake(page, [0,0,.9,0])
  await advance(page, 5400)
  const [target,,,other] = await calls(page)
  for (const key of ['2','1']) {
    await page.keyboard.press(key)
    await page.click('#choose')
    await advance(page, 1400)
    const heard = await calls(page)
    expect(heard.at(-2)?.buffer).toBe(target!.buffer)
    expect(heard.at(-1)?.buffer).toBe(heard.at(-3)?.buffer)
    await expect(page.locator('#verdict')).toHaveText('Not quite')
    await expect(page.locator('.revealed')).toHaveCount(0)
    // The miss stays on screen until the learner asks for the easier pair.
    await advance(page, 120000)
    await expect(page.locator('#caption')).toContainText("The bird's voice was wrong.")
    expect(await calls(page)).toHaveLength(heard.length)
    await page.click('#next')
    await advance(page, 7700)
    await expect(page.locator('.revealed')).toHaveCount(0)
    const retry = (await calls(page)).slice(-4)
    expect(retry.map(c => c.at - retry[0]!.at)).toEqual([0,2250,4500,6750])
    expect(retry.filter(c => c.buffer === target!.buffer)).toHaveLength(3)
    expect(retry.some(c => c.buffer === other!.buffer)).toBe(false)
  }
  await page.click('#assist')
  await advance(page, 4300)
  await expect(page.locator('.revealed')).toHaveCount(0)
  await advance(page, 1100)
  await expect(page.locator('.left .hatchling')).toBeVisible()
  expect((await calls(page)).slice(-2).map(c => c.buffer)).toEqual([target!.buffer,target!.buffer])
})

test.describe('Find the bird, touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 800 } })

  test('birds require two answers, replay the windows, compare voices and offer an easier practice retry', async ({ page }) => {
    await stage(page)
    const reference = (await calls(page)).at(-1)!.buffer
    await expect(page.locator('#caption')).not.toContainText(/silence|timbre/i)
    const boxes = await page.locator('button:visible').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().toJSON()))
    for (const [i, a] of boxes.entries()) {
      expect(Math.min(a.width, a.height)).toBeGreaterThanOrEqual(44)
      for (const b of boxes.slice(i+1)) {
        expect(Math.max(a.left-b.right, b.left-a.right, a.top-b.bottom, b.top-a.bottom)).toBeGreaterThan(0)
      }
    }
    await page.tap('.right')
    const chosen = (await calls(page)).at(-1)!.buffer
    expect(chosen).not.toBe(reference)
    await expect(page.locator('#choose')).toBeDisabled()
    await page.tap('#second')
    expect((await progress(page)).trials).toHaveLength(0)
    await page.tap('#choose')
    await advance(page, 1100)
    await expect(page.locator('.revealed')).toHaveCount(0)
    await advance(page, 4000)
    expect((await calls(page)).slice(-3).map(c => c.buffer)).toEqual([reference,chosen,reference])
    await expect(page.locator('#caption')).toContainText(/The window was right, the bird's voice was wrong\..*timbre/)
    await expect(page.locator('#next')).toHaveText('Easier retry')
    await page.tap('#next')
    await advance(page, 3200)
    await page.tap('#first')
    await expect(page.locator('#choose')).toBeDisabled()
    await page.tap('.left')
    await page.tap('#choose')
    await advance(page, 5800)
    expect((await progress(page)).trials).toMatchObject([
      { independent: true, correct: false }, { independent: false, correct: true },
    ])
    await expect(page.locator('.left .hatchling')).toBeVisible()
  })
})

test('birds replace replays, slow and guided trials, then score only fresh normal responses', async ({ page }) => {
  await stage(page)
  await page.keyboard.press('r')
  await advance(page, 2400)
  await page.click('#second')
  await page.keyboard.press('1')
  await page.click('#choose')
  await advance(page, 5100)
  await page.click('#next')
  await page.keyboard.press('s')
  await advance(page, 4700)
  await page.keyboard.press('s')
  await advance(page, 2400)
  await page.click('#first')
  await page.keyboard.press('1')
  await page.click('#choose')
  await advance(page, 5100)
  await page.click('#next')
  await page.click('#assist')
  await advance(page, 8100)
  expect((await progress(page)).trials.map(t => [t.independent,t.guided])).toEqual([[false,false],[false,false],[false,true]])
  for (let i = 0; i < 6; i++) {
    await page.click('#next')
    await advance(page, 2400)
    await page.click('#first')
    await page.keyboard.press('1')
    await page.click('#choose')
    await advance(page, 5100)
    expect((await progress(page)).mastered).toBe(i === 5)
  }
  expect(new Set((await progress(page)).used).size).toBe(9)
})

async function pauseAndResume(page: Page) {
  await page.keyboard.press('Escape')
  await expect(page.locator('#caption')).toHaveText('Garden paused')
  const before = (await calls(page)).length
  await page.keyboard.press('Escape')
  await expect.poll(async () => {
    await page.clock.runFor(50)
    return (await calls(page)).length
  }).toBe(before + 1)
  return before
}

test('birds keep a waiting question through Help and Timing, replay interrupted feedback and replace an interrupted item', async ({ page }) => {
  await stage(page)
  const heard = await calls(page)
  await page.click('#guide')
  await page.keyboard.press('Escape')
  await page.click('#timing')
  await page.getByText('Back to garden').click()
  await advance(page, 3000)
  expect(await calls(page)).toEqual(heard)
  await page.click('#second')
  await page.keyboard.press('1')
  await page.click('#choose')
  await advance(page, 1700)
  const feedback = await pauseAndResume(page)
  await advance(page, 8100)
  const reference = heard.at(-1)!.buffer
  expect((await calls(page)).slice(feedback + 4).map(c => c.buffer)).toEqual([reference, reference, reference])
  await expect(page.locator('.left .hatchling')).toBeVisible()
  await expect(page.locator('#next')).toHaveText('Next pair')
  expect((await progress(page)).trials).toMatchObject([{ independent: true, correct: true }])

  await page.click('#next')
  await advance(page, 800)
  const [, interrupted] = (await progress(page)).used
  await pauseAndResume(page)
  await advance(page, 5400)
  const { used, trials } = await progress(page)
  expect(used).toHaveLength(3)
  expect(trials).toHaveLength(1)
  await page.click('#first')
  await page.keyboard.press('1')
  await page.click('#choose')
  await advance(page, 5100)
  const scored = (await progress(page)).trials
  expect(scored.at(-1)).toMatchObject({ id: used[2], independent: true, correct: true })
  expect(scored.map(t => t.id)).not.toContain(interrupted)
})

test('birds keep the same pulse for either window and stop it after a demonstration', async ({ page }) => {
  await stage(page)
  const flashes = () => page.evaluate(() => window.flashes.splice(0).map((t, _, all) => t - all[0]!))
  const reset = () => page.evaluate(() => { window.flashes = [] })
  await page.click('#assist')
  await advance(page, 8100)
  await expect(page.locator('.revealed')).toHaveCount(1)
  await reset()
  await page.clock.runFor(1600)
  expect(await flashes()).toEqual([])
  for (const draw of [0, .9]) {
    await page.evaluate(position => { window.draws = [0, 0, position, 0] }, draw)
    await page.click('#next')
    await page.clock.runFor(2400)
    expect(await flashes()).toEqual([0, 750, 1500, 2250])
    await page.click('#assist')
    await advance(page, 8100)
    await reset()
  }
})

const lit = (page: Page) => page.locator('.nest').evaluateAll(nodes => nodes.flatMap(node =>
  getComputedStyle(node.querySelector('.hatchling')!).display === 'none' ? [] : [node.getAttribute('data-place')]))
const badge = (page: Page) => page.locator('#visitor-mark')

// Steps through one opening phrase from its first call. `beat` is one call time.
async function follows(page: Page, beat = 1500) {
  const pass = async (ms: number) => page.clock.runFor(ms)
  const slow = beat / 1500
  await pass(200)
  await expect(badge(page)).toBeVisible()
  expect(await lit(page)).toEqual([])
  await pass(beat)
  await expect(badge(page)).toBeVisible()
  expect(await lit(page)).toEqual([])
  await pass(beat * .6)
  await expect(badge(page)).toBeHidden()
  expect(await lit(page)).toEqual([])
  await pass(beat * .4)
  expect(await lit(page)).toEqual(['1'])
  await pass(700 * slow)
  expect(await lit(page)).toEqual([])
  await pass(beat - 700 * slow)
  expect(await lit(page)).toEqual(['2'])
  await expect(badge(page)).toBeHidden()
  await pass(700 * slow)
  expect(await lit(page)).toEqual([])
}

test('Meet the birds lights the replying nest, also after Again', async ({ page }) => {
  await wake(page)
  await follows(page)
  await advance(page, 3000)
  await page.click('#again')
  await follows(page)
})

test('Meet the birds lights the replying nest in time with Slower', async ({ page }) => {
  await wake(page)
  await advance(page, 9200)
  await page.click('#slow')
  await follows(page, 3000)
  await advance(page, 6000)
  await page.click('#slow')
  await advance(page, 6000)
  await page.click('#again')
  await page.clock.runFor(3200)
  expect(await lit(page)).toEqual(['1'])
})

test('Meet the birds lights the replying nest again after a pause', async ({ page }) => {
  await wake(page)
  await advance(page, 9200)
  await page.click('#again')
  await page.clock.runFor(3200)
  expect(await lit(page)).toEqual(['1'])
  await page.click('#pause-toggle')
  expect(await lit(page)).toEqual([])
  await page.click('#pause-toggle')
  // A phrase after a pause starts with four lead-in beats.
  await page.clock.runFor(3000)
  await follows(page)
})

for (const button of ['#pause-toggle', '#mute', '#guide']) {
  test(`${button} clears both marks at once`, async ({ page }) => {
    await wake(page)
    await page.clock.runFor(200)
    await expect(badge(page)).toBeVisible()
    await page.click(button)
    await expect(badge(page)).toBeHidden()
    if (button === '#guide') await page.keyboard.press('Escape')
    else await page.click(button)
    if (button === '#mute') return expect(await lit(page)).toEqual([])
    // A phrase after a pause starts with four lead-in beats. The guide replays at once.
    await page.clock.runFor(button === '#guide' ? 3200 : 6200)
    expect(await lit(page)).toEqual(['1'])
    await page.click(button)
    expect(await lit(page)).toEqual([])
  })
}

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`both marked nests look the same and stay still, motion ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion })
    await wake(page)
    const look = (side: string) => page.locator(side).evaluate(nest => ({
      voice: nest.getAttribute('data-voice'), animations: nest.getAnimations({ subtree: true }).length,
      styles: [nest, ...nest.querySelectorAll('svg, .hatchling, span')].map(part => {
        const style = getComputedStyle(part)
        return [style.display, style.filter, style.color, style.backgroundColor, style.opacity, style.transitionDuration]
      }),
    }))
    await page.clock.runFor(3200)
    const left = await look('.left')
    await page.clock.runFor(1500)
    const right = await look('.right')
    expect(left).toEqual(right)
    expect(left).toMatchObject({ voice: null, animations: 0 })
    expect(left.styles[2]![1]).toBe('grayscale(1)')
  })
}

for (const [width, height] of [[360, 800], [844, 390], [1280, 800]] as const) {
  test(`the question mark is clear of everything and moves nothing at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await wake(page)
    await page.clock.runFor(200)
    await expect(badge(page)).toHaveAttribute('aria-hidden', 'true')
    const boxes = () => page.locator('header, header *, #caption, button:visible, .bubble').evaluateAll(nodes =>
      nodes.map(node => node.getBoundingClientRect().toJSON()))
    const mark = (await badge(page).boundingBox())!
    expect(mark.x).toBeGreaterThanOrEqual(0)
    expect(mark.y).toBeGreaterThanOrEqual(0)
    expect(mark.x + mark.width).toBeLessThanOrEqual(width)
    const covered = await page.locator('header, header button, header h1, #caption, button:visible').evaluateAll((nodes, m) =>
      nodes.filter(node => {
        const r = node.getBoundingClientRect()
        return r.left < m.x + m.width && r.right > m.x && r.top < m.y + m.height && r.bottom > m.y
      }).map(node => node.id || node.tagName), mark)
    expect(covered).toEqual([])
    const before = await boxes()
    await badge(page).evaluate(node => { (node as HTMLElement).hidden = true })
    expect(await boxes()).toEqual(before)
    await badge(page).evaluate(node => { (node as HTMLElement).hidden = false })
    await page.screenshot({ path: `test-results/marks-${width}-visitor.png` })
    await page.clock.runFor(3000)
    await page.screenshot({ path: `test-results/marks-${width}-nest.png` })
  })
}
