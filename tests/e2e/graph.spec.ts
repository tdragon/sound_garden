import { expect, test, type Page } from '@playwright/test'
import { bar, calibrate, caption, clear, open, play, progress, run, space, start, starts, visit } from './visit'

test.describe.configure({ mode: 'parallel' })

const boxes = (page: Page, plot = '#steps') => page.locator(plot + ' b')
const expected = (page: Page, plot = '#steps') => page.locator(plot + ' .expected[data-step]').evaluateAll(all =>
  all.map(box => Number(box.textContent)))
const kinds = (page: Page) => page.locator('#graph .plot i').evaluateAll(all => all.map(mark => (mark as HTMLElement).dataset.kind))
const tempo = async (page: Page) => 60_000 / Number((await progress(page, 'garden-pulse')).used.at(-1)!.slice(5))

// The centre of each mark in step numbers from 1, measured against the boxes on screen.
const places = (page: Page, plot = '#steps') => page.locator(plot).evaluate(node => {
  const first = node.querySelector('b[data-step]')!.getBoundingClientRect()
  return [...node.querySelectorAll('.plot > i, #steps > i')].map(mark => {
    const { left, width } = mark.getBoundingClientRect()
    return Math.round(((left + width / 2 - first.left) / first.width + .5) * 10) / 10
  })
})

// Runs the clock and notes each move of the marker with its time after the first step since clear(), in beats.
async function moves(page: Page, ms: number, beat: number) {
  const seen = await page.evaluate(length => {
    const all: [string, number][] = [['', 0]]
    for (let i = 0; i < length; i += 25) {
      window.run(25)
      const box = [...document.querySelectorAll<HTMLElement>('.plot .here')].find(node => node.offsetParent)
      const text = box?.textContent ?? ''
      if (text !== all.at(-1)![0]) all.push([text, performance.now()])
    }
    return all.slice(1)
  }, ms)
  const first = (await starts(page, 'step'))[0]!
  // Skips what is left of the phrase before.
  return seen.filter(([, at]) => at >= first).map(([text, at]) => `${text || 'rest'} ${Math.round((at - first) / beat * 10) / 10}`)
}
const bars = (at: number, count = 4) => Array.from({ length: count }, (_, i) => `${i + 1} ${at + i}`)

for (const [name, beats, normal] of [
  ['Keep the beat', 11.5, [...bars(4), 'rest 8']],
  ['Echo the woodpecker', 11.5, [...bars(0), 'rest 4', ...bars(8)]],
] as const) {
  test(`the marker of ${name} follows the steps, also in Slower and after a pause`, async ({ page }) => {
    await open(page)
    await visit(page, name)
    await clear(page)
    await start(page, name)
    const walk = name === 'Keep the beat'
    const beat = async () => walk ? tempo(page) : 750
    expect(await moves(page, beats * await beat(), await beat())).toEqual(normal)

    await clear(page)
    await page.click('#slow')
    expect(await moves(page, beats * 2 * await beat(), 2 * await beat())).toEqual(normal)
    await page.click('#slow')
    await run(page, 5.2 * await beat())

    await page.click('#pause-toggle')
    await expect(page.locator('#steps')).toBeHidden()
    await clear(page)
    await page.click('#pause-toggle')
    await expect.poll(async () => {
      await run(page, 25)
      return (await starts(page, 'step')).length
    }, { intervals: [10] }).toBe(1)
    await expect(page.locator('#steps .here')).toHaveCount(0)
    // An echo gets a count-in before its model.
    expect((await moves(page, 8.5 * await beat(), await beat())).slice(0, 5)).toEqual([...bars(4), 'rest 8'])

    await page.click('#mute')
    await expect(page.locator('#steps')).toBeHidden()
  })
}

test('the marker reaches the end with the guide, and Timing hides the row', async ({ page }) => {
  await open(page)
  await visit(page, 'Keep the beat')
  await start(page)
  await clear(page)
  await page.click('#assist')
  const beat = await tempo(page)
  expect(await moves(page, 11.5 * beat, beat)).toEqual(bars(4, 8))
  await run(page, 2 * beat)
  await expect(page.locator('#next')).toBeVisible()
  await expect(page.locator('#graph')).toBeHidden()
  await page.click('#next')
  await expect(page.locator('#steps')).toBeVisible()
  await page.click('#timing')
  await page.click('#calibrate')
  await expect(page.locator('#steps')).toBeHidden()
})

test('expected taps show in advance for the beetle, Play with me and Two steps at a time only', async ({ page }) => {
  await open(page)
  await calibrate(page, space, 'keyboard')
  await visit(page, 'Walk with the beetle')
  await start(page)
  expect(await expected(page)).toEqual([1, 2, 3, 4])
  await visit(page, 'Echo the rhythm')
  await start(page)
  const plain = async () => {
    await expect(boxes(page)).toHaveCount(4)
    await expect(page.locator('#steps')).toHaveAttribute('aria-label', '4 steps.')
    expect(await expected(page)).toEqual([])
  }
  await plain()
  // Between the two takes.
  await run(page, 11_000)
  await plain()
  await page.click('#footsteps')
  await plain()
  await page.click('#assist')
  expect(await expected(page)).toEqual([1, 3, 4])
  await expect(page.locator('#steps')).toHaveAttribute('aria-label', '4 steps. Tap on 1, 3, 4.')
  await page.click('#slow')
  await page.click('#slow')
  await page.click('#footsteps')
  await plain()
  await run(page, 45_000)
  await expect(page.locator('#next')).toHaveText('Two steps at a time')
  await page.click('#next')
  expect(await expected(page)).toEqual([1, 3, 4])
})

test('taps leave marks at their places, and every press lights the stump and its label', async ({ page }) => {
  await page.addInitScript(() => {
    const animate = Element.prototype.animate
    Element.prototype.animate = function(...args) {
      if (this.closest('#stump')) document.dispatchEvent(new CustomEvent('lit', { detail: this.tagName.toLowerCase() }))
      return animate.apply(this, args)
    }
  })
  await open(page)
  await visit(page, 'Echo the woodpecker')
  await start(page)
  await page.evaluate(() => {
    const lit: string[] = []
    Object.assign(window, { lit })
    document.addEventListener('lit', event => { if (event instanceof CustomEvent) lit.push(event.detail) })
  })
  const lit = () => page.evaluate(() => (window as unknown as { lit: string[] }).lit.splice(0).sort())
  const stump = page.locator('#stump')
  await run(page, 50)
  // A press before Your turn lights the stump but does not count.
  await space(page)
  expect(await lit()).toEqual(['span', 'svg'])
  expect(await places(page)).toEqual([])
  await run(page, 6000 + 225)
  await page.keyboard.press('Enter')
  expect(await lit()).toEqual(['span', 'svg'])
  await run(page, 525)
  await stump.click()
  expect(await lit()).toEqual(['span', 'svg'])
  await run(page, 1000)
  await stump.dispatchEvent('pointerdown', { isPrimary: true, button: 0, pointerType: 'touch' })
  expect(await lit()).toEqual(['span', 'svg'])
  const shown = await places(page)
  for (const [i, place] of [1.3, 2, 3.3].entries()) expect(Math.abs(shown[i]! - place)).toBeLessThanOrEqual(.1)
  expect(shown).toHaveLength(3)
  await expect(page.locator('#steps i:not([data-kind=tap])')).toHaveCount(0)
})

test('the graph shows early, late, missed and extra taps, and its marker follows both kinds of replay', async ({ page }) => {
  await open(page)
  await calibrate(page, space, 'keyboard')
  await visit(page, 'Echo the woodpecker')
  await start(page)
  await play(page, space, bar([.3, .9, 2], 6000, 750), 9000)
  await clear(page)
  // The model, an empty bar without the marker, then the attempt.
  expect(await moves(page, 18_200, 1500)).toEqual([...bars(0), 'rest 4', ...bars(8), 'rest 12'])
  await expect(page.locator('#verdict')).toHaveText('Not quite')
  await expect(caption(page)).toContainText('Your knock on the first step came late.')
  expect(await expected(page, '#graph')).toEqual([1, 2, 4])
  expect(await kinds(page)).toEqual(['late', 'on time', 'extra', 'missed'])
  expect(await places(page, '#graph')).toEqual([1.3, 1.9, 3, 4])
  await expect(page.locator('.legend span')).toHaveText(['Expected', 'On time', 'Late', 'Missed', 'Extra'])
  await expect(page.getByRole('img', { name: 'Expected taps on steps 1, 2 and 4. Step 1 late. Step 2 on time. Extra tap near step 3. Step 4 missed.' }))
    .toBeVisible()

  await visit(page, 'Walk with the beetle')
  await start(page)
  await play(page, space, bar([4, 5, 5.7, 7], 0, 750), 6050)
  await clear(page)
  const walk = await moves(page, 4200, 750)
  expect(walk).toEqual([...bars(0), 'rest 4'])
  expect(await kinds(page)).toEqual(['on time', 'on time', 'early', 'on time'])
  // Each kind differs in shape, not only in colour.
  const looks = await page.evaluate(() => ['tap', 'on time', 'early', 'late', 'missed', 'extra'].map(kind => {
    const mark = document.querySelector('#graph .plot')!.appendChild(document.createElement('i'))
    mark.dataset.kind = kind
    const { clipPath, borderRadius, borderStyle } = getComputedStyle(mark)
    return [clipPath, borderRadius, borderStyle].join()
  }))
  expect(new Set(looks).size).toBe(6)
})

// Everything a player needs is on screen, and no two parts overlap.
async function fits(page: Page, plot: '#steps' | '#graph') {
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
      return { name: node.id || node.textContent!.trim(), left, right, top, bottom }
    }))
    for (const [i, a] of parts.entries()) {
      const where = `${a.name} at ${width}x${height}`
      expect(a.left, where).toBeGreaterThanOrEqual(0)
      expect(a.top, where).toBeGreaterThanOrEqual(0)
      expect(a.right, where).toBeLessThanOrEqual(width)
      expect(a.bottom, where).toBeLessThanOrEqual(height)
      for (const b of parts.slice(i + 1)) {
        expect(Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom), `${where} and ${b.name}`).toBeGreaterThanOrEqual(0)
      }
    }
    const bubble = (await page.locator('.bubble').boundingBox())!
    expect(bubble.y + bubble.height).toBeLessThan((await page.locator('#stump').boundingBox())!.y)
  }
}

test('the row, a scored graph and all buttons fit three screens', async ({ page }) => {
  await open(page)
  await calibrate(page, space, 'keyboard')
  await visit(page, 'Keep the beat')
  await start(page)
  const beat = await tempo(page)
  await play(page, space, bar([0, 1.05, 2.3, 2.5, 3.7], 4 * beat, beat), 8 * beat)
  await fits(page, '#steps')
  await run(page, 6 * beat)
  await fits(page, '#graph')
  await run(page, 10 * beat)
  await expect(page.locator('#next')).toHaveText('Easier walk')
  await fits(page, '#graph')
  await visit(page, 'Echo the rhythm')
  await start(page)
  await play(page, space, bar([.3, 1, 2, 2.7], 6000, 750), 18_000)
  await fits(page, '#graph')
  await run(page, 9000)
  await expect(page.locator('#next')).toHaveText('Two steps at a time')
  await expect(page.locator('figcaption')).toHaveText('Normal take')
  await fits(page, '#graph')
})

test('an uncalibrated answer gets neutral taps, a note and Set up timing, and fits three screens', async ({ page }) => {
  await open(page)
  await visit(page, 'Echo the rhythm')
  await start(page)
  await play(page, space, bar([0, 1.4, 3], 14_400, 600), 17_100)
  await run(page, 6000)
  await expect(page.locator('#verdict')).toHaveText('Not scored')
  expect(await kinds(page)).toEqual(['tap', 'tap', 'tap'])
  await expect(page.locator('.legend span')).toHaveText(['Expected', 'Your tap'])
  await expect(page.locator('figcaption')).toHaveText('Faster take. Your device may shift these places.')
  await expect(page.locator('#set-timing')).toBeVisible()
  await expect(page.locator('#count')).toContainText('your taps were not scored')
  await fits(page, '#graph')

  // Steps entered one by one bring the longest sentence.
  await page.click('#timing')
  await page.click('#untimed')
  await run(page, 3200)
  for (const id of ['knock', 'knock', 'knock', 'knock']) await page.click('#' + id)
  await run(page, 7000)
  await expect(caption(page)).toContainText('I waited on the second step.')
  expect(await kinds(page)).toEqual(['tap', 'tap', 'tap', 'tap'])
  await expect(page.locator('figcaption')).toHaveText('')
  await fits(page, '#graph')
})
