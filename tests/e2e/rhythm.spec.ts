import { expect, test, type Page } from '@playwright/test'
import {
  bar, birds, calibrate, caption, captionIsClear, clear, enter, listen, open, opening, play, progress, run, space, start, starts, targetsAreClear, touch,
  visit,
} from './visit'

test.describe.configure({ mode: 'parallel' })

// Audio restarts in real time. Run until the first count-in step after clear().
const restarted = (page: Page) => expect.poll(async () => {
  await run(page, 50)
  return (await starts(page, 'step')).length
}, { intervals: [10] }).toBe(1)

test.describe('stump touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 800 } })

  test('touch walks into the woodpecker echo, hears an extra knock at half speed, then leaves the rest', async ({ page }) => {
    await open(page)
    await birds(page)
    await calibrate(page, touch, 'pointer')
    await opening(page, touch)
    await expect(caption(page)).toHaveText('Listen…')
    await play(page, touch, bar([0,1,2,3], 6000, 750), 9150)
    await expect(caption(page)).toHaveText("Let's hear mine, then yours.")
    await clear(page)
    await run(page, 18_200)
    const clicks = await starts(page, 'click')
    expect(clicks.map(at => Math.round((at - clicks[0]!) / 100) * 100)).toEqual([0,1500,3000,4500])
    await expect(caption(page)).toHaveText('I waited on the third step. Try leaving it empty. That gap is a rest.')

    await captionIsClear(page)
    await targetsAreClear(page)

    await page.tap('#retry')
    await play(page, touch, bar([0,1,3], 6000, 750), 9200)
    await expect(caption(page)).toContainText("You left a space on step three. That's a rest.")
    await expect(page.locator('.woodpecker')).toHaveClass(/hopped/)
    await expect(page.locator('#next')).toHaveText('Concert')
  })
})

test('Space scores a walk in Keep the beat and carries a pattern of Echo the rhythm to 100 bpm', async ({ page }) => {
  await open(page)
  await birds(page)
  await calibrate(page, space, 'keyboard')
  await enter(page, '#onward', 'Find the bird')
  await run(page, 2400)
  await page.click('#second')
  await page.keyboard.press('1')
  await page.click('#choose')
  await run(page, 5900)
  await enter(page, '#onward', 'Keep the beat')
  const beat = 60000 / Number((await progress(page, 'garden-pulse')).used[0]!.slice(5))
  await play(page, space, bar([0,1,2,3,4,5,6,7], 4 * beat, beat), 12 * beat + 150)
  expect((await progress(page, 'garden-pulse')).trials).toMatchObject([{ independent: true, correct: true }])
  await expect(caption(page)).toContainText('pulse')
  // A ninth tap stays on the stump instead of pressing Next.
  await page.keyboard.press('Space')
  await expect(page.locator('#next')).toBeVisible()

  await enter(page, '#onward', 'Echo the rhythm')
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
  await play(page, space, bar([0,1,3], 6000, 750), 9150)
  await expect(caption(page)).toHaveText("Let's hear mine, then yours.")
  await run(page, 18_100)
  await expect(page.locator('#verdict')).toHaveText('Not scored')
  await expect(page.locator('#set-timing')).toBeVisible()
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
  await restarted(page)
  await run(page, 3100)
  expect((await starts(page, 'step')).length).toBe(5)
  expect((await starts(page, 'knock')).length).toBe(1)
  await expect(page.locator('#stump')).toBeFocused()
})

for (const [name, leave] of [
  ['Timing is left with Back to garden', async (page: Page) => {
    await page.click('#timing')
    await page.getByText('Back to garden').click()
  }],
  ['Timing is left with Escape', async (page: Page) => {
    await page.click('#timing')
    await page.keyboard.press('Escape')
  }],
  ['the mouse pauses and resumes', async (page: Page) => {
    await page.click('#pause-toggle')
    await expect(caption(page)).toHaveText('Garden paused')
    await page.click('#pause-toggle')
  }],
] as const) {
  test(`Space taps the stump after ${name}`, async ({ page }) => {
    await open(page)
    await birds(page)
    await opening(page, space)
    await run(page, 1000)
    await clear(page)
    await leave(page)
    await restarted(page)
    await expect(page.locator('#stump')).toBeFocused()
    await expect.poll(async () => {
      await run(page, 100)
      return caption(page).textContent()
    }, { intervals: [10] }).toBe('Your turn.')
    await run(page, 400)
    await page.keyboard.press('Space')
    await expect(page.locator('#setup')).toBeHidden()
    await expect(caption(page)).toHaveText('Your turn.')
    expect(await starts(page, 'click')).toHaveLength(1)
    await run(page, 3000)
    await run(page, 18_200)
    // Without the tap the guide would ask for one.
    await expect(caption(page)).toContainText('Did we both leave step three empty?')
  })
}

for (const viewport of [{ width: 320, height: 568 }, { width: 375, height: 629 }, { width: 802, height: 293 }]) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ hasTouch: true, isMobile: true, viewport })

    test('step entry keeps Knock and Rest on screen on small phones', async ({ page }) => {
      await open(page)
      await birds(page)
      await opening(page, touch)
      await play(page, touch, bar([0,1,3], 6000, 750), 9150)
      await run(page, 18_100)
      await expect(page.locator('#verdict')).toHaveText('Not scored')
      await page.tap('#set-timing')
      await page.tap('#untimed')
      await run(page, 3200)
      for (const [i, id] of ['knock','knock','rest','knock'].entries()) {
        await expect(caption(page)).toHaveText(`Step ${i + 1} of 4`)
        // The sticky header can cover what is in the viewport.
        const header = (await page.locator('header').boundingBox())!
        for (const part of ['#caption', '#knock', '#rest']) {
          await expect(page.locator(part)).toBeInViewport({ ratio: 1 })
          // At 320x568 the header covers the top of the text even on an unscrolled page.
          if (part === '#caption' && viewport.width === 320) continue
          expect((await page.locator(part).boundingBox())!.y, part).toBeGreaterThanOrEqual(header.y + header.height)
        }
        // A finger taps what is on screen. Playwright would scroll to the button first.
        const { x, y, width, height } = (await page.locator('#' + id).boundingBox())!
        await page.touchscreen.tap(x + width / 2, y + height / 2)
      }
      await run(page, 18_200)
      await expect(caption(page)).toContainText('Your knocks and rests match.')
    })
  })
}

test('a pause during step entry returns to the lesson caption, its buttons and the first step', async ({ page }) => {
  await open(page)
  await birds(page)
  await opening(page, space)
  await page.click('#timing')
  await page.click('#untimed')
  await run(page, 3200)
  await expect(caption(page)).toHaveText('Step 1 of 4')
  await page.click('#pause-toggle')
  await clear(page)
  await page.click('#pause-toggle')
  await restarted(page)
  await expect(caption(page)).toHaveText('Listen…')
  for (const id of ['again','slow','assist','footsteps']) await expect(page.locator('#' + id)).toBeVisible()
  await expect(page.locator('#knock')).toBeHidden()
  await run(page, 6200)
  await expect(caption(page)).toHaveText('Step 1 of 4')
  await expect(page.locator('#knock')).toBeVisible()
})

test('all seven result buttons and the guide stay inside tablet and sideways phone screens', async ({ page }) => {
  await open(page)
  await birds(page)
  await opening(page, space)
  await run(page, 9150)
  await run(page, 18_100)
  for (const [width, height] of [[820, 1180], [844, 390], [912, 800]] as const) {
    await page.setViewportSize({ width, height })
    const buttons = page.locator('.bubble button:visible')
    await expect(buttons).toHaveText(['Hear it again', 'Try slower', 'Play with me', 'Footsteps', 'Set up timing', 'Concert', 'Try again'])
    for (const target of [...await buttons.all(), page.locator('#guide')]) {
      const box = (await target.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
    }
    const bubble = (await page.locator('.bubble').boundingBox())!
    expect(bubble.y + bubble.height).toBeLessThan((await page.locator('#stump').boundingBox())!.y)
    await captionIsClear(page)
  }
})

test('a paused practice replay resumes under its own caption', async ({ page }) => {
  await open(page)
  await page.click('#timing')
  await page.click('#walk')
  await run(page, 6200)
  await page.click('#replay-practice')
  await run(page, 1000)
  await page.click('#pause-toggle')
  await clear(page)
  await page.click('#pause-toggle')
  await restarted(page)
  await expect(caption(page)).toHaveText('Listen to your steps.')
  await run(page, 10_000)
  await expect(page.locator('#setup')).toBeVisible()
})

// Runs the clock and notes each new sign with its time after the first step since clear(), in beats.
async function signs(page: Page, ms: number, beat: number) {
  const seen = await page.evaluate(length => {
    const sign = document.querySelector<HTMLElement>('#sign')!
    const all: [string, number][] = []
    for (let i = 0; i < length; i += 25) {
      const text = sign.hidden ? '' : sign.textContent!
      if (text !== all.at(-1)?.[0]) all.push([text, performance.now()])
      window.run(25)
    }
    return all
  }, ms)
  const first = (await starts(page, 'step'))[0]!
  // The sign that was already up has no beat of its own.
  return seen.map(([text, at], i) => i ? `${text} ${Math.round((at - first) / beat * 4) / 4}` : text)
}

const counted = (at: number) => [`4 ${at}`, `3 ${at + 1}`, `2 ${at + 2}`, `1 ${at + 3}`, `Your turn ${at + 3.5}`]
const quick = 600 / 750
// The faster take of Echo the rhythm counts at 100 bpm, in beats of the first take.
const fast = (at: number) => [0, 1, 2, 3, 3.5].map((step, i) =>
  `${['4', '3', '2', '1', 'Your turn'][i]} ${Math.round((at + step * quick) * 4) / 4}`)

for (const [name, beats, expected] of [
  ['Walk with the beetle', 7, ['Listen', ...counted(0)]],
  ['Echo the woodpecker', 11, ['Listen', ...counted(4)]],
  ['Keep the beat', 11, ['Listen', ...counted(0)]],
  ['Echo the rhythm', 22, ['Listen', ...counted(4), 'Listen 12', ...fast(16)]],
] as const) {
  test(`the sign of ${name} counts on the beat, also in Slower and after a pause`, async ({ page }) => {
    await open(page)
    await visit(page, name)
    await clear(page)
    await start(page, name)
    const tempo = async () => name === 'Keep the beat' ?
      60_000 / Number((await progress(page, 'garden-pulse')).used.at(-1)!.slice(5)) : 750
    const beat = await tempo()
    expect(await signs(page, beats * beat, beat)).toEqual(expected)

    await clear(page)
    await page.click('#slow')
    expect(await signs(page, beats * beat * 2, beat * 2)).toEqual(expected)
    await page.click('#slow')
    await run(page, 1000)

    await page.click('#pause-toggle')
    await expect(page.locator('#sign')).toBeHidden()
    await clear(page)
    await page.click('#pause-toggle')
    await expect.poll(async () => {
      await run(page, 25)
      return page.locator('#sign').textContent()
    }, { intervals: [10] }).toBe('4')
    // A walk has its own four lead-in steps. An echo gets four steps more.
    const walk = !expected.some(entry => entry === '4 4')
    // A walk that was already heard is replaced, so its tempo can change.
    expect((await signs(page, 12 * beat, await tempo())).slice(0, walk ? 5 : 10)).toEqual(
      ['4', '3 1', '2 2', '1 3', ...walk ? ['Your turn 3.5'] : ['Listen 4', ...counted(8)]])
  })

  test(`the sign of ${name} never says Your turn while the guide plays`, async ({ page }) => {
    await open(page)
    await visit(page, name)
    await start(page, name)
    await page.click('#assist')
    const words = (await signs(page, 23 * 850, 750)).join()
    expect(words).toContain('The guide plays')
    expect(words).not.toContain('Your turn')
  })
}

test('the two-steps retry counts in before every echo', async ({ page }) => {
  await open(page)
  await calibrate(page, space, 'keyboard')
  await visit(page, 'Echo the rhythm')
  await start(page)
  await run(page, 45_000)
  await expect(page.locator('#verdict')).toHaveText('Not quite')
  await expect(page.locator('#next')).toHaveText('Two steps at a time')
  await clear(page)
  await page.click('#next')
  expect(await signs(page, 23 * 750, 750)).toEqual([
    'Listen', ...counted(2), 'Listen 7.5', ...counted(10), ...counted(16),
  ])
})

test('two different patterns show the same garden from the start to the answer', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('sound-garden', JSON.stringify({ rhythm: { used: ['rhythm-1011'], trials: [], mastered: false } }))
    // The pulse light is animated, so the page itself never shows it.
    const animate = Element.prototype.animate
    Element.prototype.animate = function(...args) {
      document.dispatchEvent(new CustomEvent('light', { detail: JSON.stringify(args) }))
      return animate.apply(this, args)
    }
  })
  await open(page)
  const shown = async (draw: number) => {
    await page.reload()
    await listen(page)
    await visit(page, 'Echo the rhythm')
    await page.evaluate(value => { Math.random = () => value }, draw)
    await start(page)
    const seen = await page.evaluate(() => {
      const all: { at: number, what: string }[] = []
      const began = performance.now()
      document.addEventListener('light', event => {
        if (event instanceof CustomEvent) all.push({ at: performance.now() - began, what: 'light ' + event.detail })
      })
      const main = document.querySelector('main')!
      let last = ''
      for (; !document.querySelector('#verdict')!.textContent && performance.now() - began < 20_000; window.run(25)) {
        if (main.outerHTML !== last) all.push({ at: performance.now() - began, what: last = main.outerHTML })
      }
      return all
    })
    return { seen, pattern: (await progress(page, 'garden-rhythm')).used.at(-1)! }
  }
  const [one, two] = [await shown(0), await shown(.9)]
  expect(one.pattern).not.toBe(two.pattern)
  expect(one.seen.filter(({ what }) => what.startsWith('light ')).length).toBeGreaterThan(15)
  expect(two.seen.map(({ what }) => what)).toEqual(one.seen.map(({ what }) => what))
  // Two ticks of the test clock. A knock on another step would be at least 600 ms away.
  two.seen.forEach(({ at }, i) => expect(Math.abs(at - one.seen[i]!.at)).toBeLessThanOrEqual(50))
})

test('without timing a beat round gives no verdict, and Set up timing opens the Timing window', async ({ page }) => {
  await open(page)
  await visit(page, 'Keep the beat')
  await start(page)
  await run(page, 4000)
  await page.keyboard.press('Space')
  await run(page, 30_000)
  await expect(page.locator('#verdict')).toHaveText('Not scored')
  await expect(page.locator('#count')).toContainText('Timing was not set up, so your taps were not scored.')
  await expect(page.locator('.bubble')).not.toContainText(/Right|Not quite/)
  await page.getByRole('button', { name: 'Set up timing' }).click()
  await expect(page.locator('#setup')).toBeVisible()
  await expect(page.locator('#calibrate')).toBeVisible()
})
