import { expect, test, type Page } from '@playwright/test'
import { bar, calibrate, caption, clear, fits, open, play, practised, run, space, start, starts, tempo, visit } from './visit'

test.describe.configure({ mode: 'parallel' })

const boxes = (page: Page, plot = '#steps') => page.locator(plot + ' b')
const expected = (page: Page, plot = '#steps') => page.locator(plot + ' .expected[data-step]').evaluateAll(all =>
  all.map(box => Number(box.textContent)))
const kinds = (page: Page) => page.locator('#graph .plot i').evaluateAll(all => all.map(mark => (mark as HTMLElement).dataset.kind))

// The centre of each mark in step numbers from 1, measured against the boxes on screen.
const places = (page: Page, plot = '#steps') => page.locator(plot).evaluate(node => {
  const first = node.querySelector('b[data-step]')!.getBoundingClientRect()
  return [...node.querySelectorAll('.plot > i, #steps > i')].map(mark => {
    const { left, width } = mark.getBoundingClientRect()
    return Math.round(((left + width / 2 - first.left) / first.width + .5) * 10) / 10
  })
})

// The two rows are named, and a line drops from the middle of each expected step, and of no other, through the taps.
async function explains(page: Page) {
  const graph = page.locator('#graph')
  const seen = await graph.evaluate(node => {
    const middle = ({ top, height }: DOMRect) => top + height / 2
    const [expected, yours] = [...node.querySelectorAll('.lanes > span')].map(name => middle(name.getBoundingClientRect()))
    const marks = [...node.querySelectorAll('.plot i')].map(mark => mark.getBoundingClientRect())
    return [...node.querySelectorAll('.plot b')].map(step => {
      const box = step.getBoundingClientRect()
      const line = getComputedStyle(step, '::before')
      const drawn = line.content !== 'none'
      return {
        expected: step.classList.contains('expected'), drawn,
        named: Math.abs(middle(box) - expected!) < 3 && marks.every(mark => Math.abs(middle(mark) - yours!) < 3),
        centred: !drawn || Math.abs(parseFloat(line.left) + parseFloat(line.width) / 2 - box.width / 2) < 1,
        reaches: !drawn || marks.every(mark => box.top + parseFloat(line.top) + parseFloat(line.height) >= mark.bottom),
      }
    })
  })
  await expect(graph.locator('.lanes > span')).toHaveText(['Expected', 'Your taps'])
  for (const step of seen) expect(step).toEqual({ expected: step.expected, drawn: step.expected, named: true, centred: true, reaches: true })
}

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
    await practised(page)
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
  await practised(page)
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
  await explains(page)
  await expect(page.locator('#graph .legend span')).toHaveText(['When to tap', 'On-time zone', 'On time', 'Late', 'Missed', 'Extra'])
  await expect(page.getByRole('img', { name: 'Expected taps on steps 1, 2 and 4. Step 1 late. Step 2 on time. Extra tap near step 3. Step 4 missed.' }))
    .toBeVisible()

  await visit(page, 'Walk with the beetle')
  await start(page)
  await play(page, space, bar([4, 5, 5.7, 6.7], 0, 750), 6050)
  await clear(page)
  const walk = await moves(page, 4200, 750)
  expect(walk).toEqual([...bars(0), 'rest 4'])
  expect(await kinds(page)).toEqual(['on time', 'on time', 'early', 'early'])
  // Each kind differs in shape, not only in colour.
  const looks = await page.evaluate(() => ['tap', 'on time', 'early', 'late', 'missed', 'extra'].map(kind => {
    const mark = document.querySelector('#graph .plot')!.appendChild(document.createElement('i'))
    mark.dataset.kind = kind
    const { clipPath, borderRadius, borderStyle } = getComputedStyle(mark)
    return [clipPath, borderRadius, borderStyle].join()
  }))
  expect(new Set(looks).size).toBe(6)
})

test('the row, a scored graph and all buttons fit three screens', async ({ page }) => {
  await practised(page)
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
  await explains(page)
  await expect(page.locator('#graph .legend span')).toHaveText(['When to tap', 'On-time zone', 'Your tap'])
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

test('a half of only rests says that no taps were expected', async ({ page }) => {
  await open(page)
  // The bar after 1011 is then 0011.
  await page.evaluate(() => { Math.random = () => .3 })
  await calibrate(page, space, 'keyboard')
  await visit(page, 'Echo the rhythm')
  await start(page)
  await page.click('#assist')
  await run(page, 45_000)
  await page.click('#next')
  await run(page, 45_000)
  await expect(page.locator('#next')).toHaveText('Two steps at a time')
  await page.click('#next')
  expect(await expected(page)).toEqual([3, 4])
  await play(page, space, [4500], 18_500)
  await expect(page.locator('#verdict')).toHaveText('Not quite')
  await expect(page.locator('figcaption')).toHaveText('Steps 1 and 2. No expected taps')
  await expect(page.locator('#graph .legend span')).toHaveText(['Extra'])
  await explains(page)
  await fits(page, '#graph')
})

test('the graph and the step row leave the layout of Birds, Concert, Mix and the practice walk alone', async ({ page }) => {
  const box = async (part: string) => (await page.locator(part).boundingBox())!
  // On a low screen the text starts right after the 10 px padding of the bubble.
  const textStartsTheBubble = async () => {
    await page.setViewportSize({ width: 844, height: 390 })
    expect((await box('#caption')).y - (await box('.bubble')).y).toBeCloseTo(10, 0)
  }
  await open(page)
  await visit(page, 'Find the bird')
  await start(page)
  await run(page, 2400)
  await textStartsTheBubble()
  await page.click('#second')
  await page.keyboard.press('1')
  await page.click('#choose')
  await run(page, 6000)
  await expect(page.locator('#verdict')).toHaveText('Not quite')
  for (const [width, height] of [[1920, 1080], [1366, 650], [1280, 720], [820, 1180]] as const) {
    await page.setViewportSize({ width, height })
    expect((await box('#caption')).width, `${width}x${height}`).toBeLessThanOrEqual(width * .62 + 1)
    // 58 characters of the sentence's own font.
    expect(await page.locator('#caption').evaluate(node => {
      const ruler = node.appendChild(document.createElement('span'))
      ruler.style.cssText = 'position: absolute; width: 58ch'
      const limit = ruler.getBoundingClientRect().width
      ruler.remove()
      return node.getBoundingClientRect().width - limit
    }), `${width}x${height}`).toBeLessThanOrEqual(1)
  }
  await page.setViewportSize({ width: 844, height: 390 })
  expect((await box('#caption')).width).toBeLessThanOrEqual(541)
  for (const name of ['Concert', 'Mix']) {
    await visit(page, name)
    await start(page, name)
    await run(page, 4000)
    await textStartsTheBubble()
  }
  await page.click('#timing')
  await page.click('#walk')
  await run(page, 500)
  await textStartsTheBubble()
})

// The band of each expected step on screen: how far its middle is from the middle of the step, and its width in steps, both in px.
async function bands(page: Page, plot: '#steps' | '#graph') {
  const seen = await page.locator(plot).evaluate(node => {
    const zones = [...node.querySelectorAll('.plot .zone, #steps > .zone')].map(zone => zone.getBoundingClientRect())
    const steps = [...node.querySelectorAll('.expected[data-step]')].map(step => step.getBoundingClientRect())
    const middle = ({ left, width }: DOMRect) => left + width / 2
    return { bands: zones.length, steps: steps.length,
      off: zones.map((zone, i) => middle(zone) - middle(steps[i]!)), wide: zones.map((zone, i) => zone.width - .3 * steps[i]!.width) }
  })
  expect(seen.bands).toBe(seen.steps)
  for (const px of [...seen.off, ...seen.wide]) expect(Math.abs(px)).toBeLessThan(1)
  return seen.bands
}

for (const timed of [true, false]) {
  test(`every beat activity draws the on-time band ${timed ? 'with' : 'without'} a timing setup`, async ({ page }) => {
    await practised(page)
    await open(page)
    if (timed) await calibrate(page, space, 'keyboard')
    for (const [name, shown, knocks, ms] of [
      ['Walk with the beetle', 4, 4, 13_000], ['Echo the woodpecker', 0, 3, 30_000],
      ['Keep the beat', 8, 8, 22_000], ['Echo the rhythm', 0, 3, 30_000],
    ] as const) {
      await visit(page, name)
      await start(page)
      expect(await bands(page, '#steps'), name).toBe(shown)
      if (!shown) {
        await page.click('#assist')
        expect(await bands(page, '#steps'), name).toBe(knocks)
        await page.click('#footsteps')
        expect(await bands(page, '#steps'), name).toBe(0)
      }
      // One tap in the response, which the guide does not need.
      await run(page, shown ? 3050 : 12_050)
      await page.keyboard.press('Space')
      if (name === 'Echo the rhythm') {
        // The graph of an unscored round shows the faster take.
        await run(page, 8400)
        await page.keyboard.press('Space')
      }
      await run(page, ms)
      await expect(page.locator('#verdict')).toHaveText(timed ? 'Not quite' : 'Not scored')
      expect(await bands(page, '#graph'), name).toBe(knocks)
      await expect(page.locator('#graph .legend span').nth(1)).toHaveText('On-time zone')
      if (!timed) {
        expect(await kinds(page), name).toEqual(['tap'])
        await expect(page.locator('figcaption')).toContainText('Your device may shift these places.')
      }
      if (timed && name === 'Echo the rhythm') {
        await page.click('#next')
        expect(await bands(page, '#steps')).toBe(3)
      }
    }
  })

  test(`Walk with the beetle and Keep the beat look the same ${timed ? 'with' : 'without'} a timing setup`, async ({ page }) => {
    await practised(page)
    await open(page)
    if (timed) await calibrate(page, space, 'keyboard')
    // Every computed style except the place and the width, which follow the width of a step.
    const looks = (plot: string) => page.locator(plot).evaluate(node => {
      const own = /^(left|right|width|inline-size|inset-inline.*|perspective-origin|transform-origin)$/
      const style = (target: Element, pseudo?: string) => {
        const all = getComputedStyle(target, pseudo)
        return [...all].filter(name => !own.test(name)).map(name => `${name}: ${all.getPropertyValue(name)}`)
      }
      const root = node.closest('#graph') ?? node
      const parts: Record<string, string[]> = {}
      const add = (name: string, target: Element, pseudo?: string) => { parts[name] ??= style(target, pseudo) }
      for (const box of node.querySelectorAll('.expected:not(.here)')) {
        add('step', box)
        add('box', box.firstElementChild!)
        add('line', box, '::before')
      }
      for (const zone of node.querySelectorAll('.zone')) add('band', zone)
      for (const place of node.querySelectorAll('.place')) add('place', place)
      for (const mark of node.querySelectorAll<HTMLElement>('i')) add('mark ' + mark.dataset.kind, mark)
      root.querySelectorAll('.legend *').forEach((entry, i) => add(`legend ${i} ${entry.textContent}`, entry))
      return parts
    })
    const seen: Awaited<ReturnType<typeof looks>>[][] = []
    for (const [name, beats] of [['Walk with the beetle', 4], ['Keep the beat', 8]] as const) {
      await visit(page, name)
      await start(page)
      const beat = beats === 4 ? 750 : await tempo(page)
      // On time, late and missed.
      await play(page, space, bar([0, 1.05, 2.3], 4 * beat, beat), 6.6 * beat)
      const before = await looks('#steps')
      expect(Object.keys(before)).toEqual(['step', 'box', 'line', 'band', 'place', 'mark tap'])
      await run(page, (beats + 4.2 - 6.6) * beat)
      seen.push([before, await looks('#graph .plot')])
    }
    expect(Object.keys(seen[0]![1]!)).toEqual(expect.arrayContaining(['band', 'place', ...timed ? ['mark on time', 'mark late', 'mark missed'] : ['mark tap']]))
    expect(seen[1]).toEqual(seen[0])
  })
}

test('at 360x800 the band of 8 steps shows above every tap mark, with a line at the place of the tap', async ({ page }) => {
  await practised(page)
  await page.setViewportSize({ width: 360, height: 800 })
  await open(page)
  await calibrate(page, space, 'keyboard')
  await visit(page, 'Keep the beat')
  await start(page)
  const beat = await tempo(page)
  await play(page, space, bar([-.1, 1, 2.1, 3.25, 3.8], 4 * beat, beat), 8.3 * beat)
  const check = async (plot: string, taps: number) => {
    const seen = await page.locator(plot).evaluate(node => {
      const middle = ({ left, width }: DOMRect) => left + width / 2
      const all = (part: string) => [...node.querySelectorAll(part)].map(one => one.getBoundingClientRect())
      const [zone] = all('.zone')
      const marks = [...node.querySelectorAll<HTMLElement>('i:not([data-kind=missed])')].map(mark => mark.getBoundingClientRect())
      return all('.place').map((line, i) => ({
        visible: marks[i]!.top - Math.max(zone!.top, node.querySelector('b span')!.getBoundingClientRect().bottom),
        taller: zone!.height > marks[i]!.height, thin: line.width,
        apart: Math.abs(middle(line) - middle(marks[i]!)), above: marks[i]!.top - line.top,
      }))
    })
    expect(seen).toHaveLength(taps)
    for (const tap of seen) {
      expect(tap.visible).toBeGreaterThanOrEqual(4)
      expect(tap.above).toBeGreaterThanOrEqual(4)
      expect(tap.apart).toBeLessThan(.6)
      expect(tap.thin).toBeLessThanOrEqual(2)
      expect(tap.taller).toBe(true)
    }
  }
  await check('#steps', 5)
  await run(page, 6 * beat)
  await check('#graph .plot', 5)
})

for (const [name, answers] of [['a set out of reach', [false, false]], ['a set that has just ended', [false, false, false, false]]] as const) {
  test(`the longest Not quite result of Keep the beat fits three screens in ${name}`, async ({ page }) => {
    const trials = answers.map((correct, i) => ({ id: `walk-${90 + i}`, correct, guided: false, independent: true }))
    await page.addInitScript(save => {
      if (!localStorage.getItem('sound-garden')) localStorage.setItem('sound-garden', save)
    }, JSON.stringify({ pulse: { used: ['walk-80', ...trials.map(({ id }) => id)], trials, mastered: false } }))
    await open(page)
    await calibrate(page, space, 'keyboard')
    await visit(page, 'Keep the beat')
    await start(page)
    // The first answer of a visit names the pulse, and help adds the line about practice.
    await page.click('#again')
    const beat = await tempo(page)
    await play(page, space, bar([0, 1.06, 2.12, 3.25, 4.3, 4.45, 5.8], 4 * beat, beat), 12.3 * beat)
    await run(page, 10 * beat)
    await expect(page.locator('#next')).toHaveText('Easier walk')
    await expect(caption(page)).toHaveText('Your taps began to fall behind at step 2. One step may be missed, early or late, but no extra tap. That steady spacing is the pulse.')
    await expect(page.locator('#count')).toContainText('Practice: this round does not count.')
    await expect(page.locator('#graph .legend span')).toHaveText(['When to tap', 'On-time zone', 'On time', 'Early', 'Late', 'Missed', 'Extra'])
    await fits(page, '#graph')
  })
}

test('the practice walk keeps its marker and its sound, repeats with Try again and leads on to a fading walk', async ({ page }) => {
  await open(page)
  await calibrate(page, space, 'keyboard')
  await visit(page, 'Keep the beat')
  await clear(page)
  await start(page)
  expect(await moves(page, 11.9 * 750, 750)).toEqual(bars(4, 8))
  expect(await starts(page, 'step')).toHaveLength(12)
  await fits(page, '#steps')
  await run(page, 10_000)
  await expect(page.locator('#verdict')).toHaveText('Not quite')
  await expect(page.locator('#next')).toHaveText('Next walk')
  await expect(page.locator('#count')).toContainText('Practice: this round does not count.')
  await fits(page, '#graph')
  await clear(page)
  await page.click('#retry')
  expect(await moves(page, 11.9 * 750, 750)).toEqual(bars(4, 8))
  await run(page, 10_000)
  await clear(page)
  await page.click('#next')
  const beat = await tempo(page)
  expect(beat).not.toBe(750)
  expect(await moves(page, 11.5 * beat, beat)).toEqual([...bars(4), 'rest 8'])
})
