import { expect, type Page } from '@playwright/test'
import { blendRounds, distanceOf, effectOf, settleRounds, settling } from '../../src/lessons/examples'
import { spell } from '../../src/lessons/intervals'
import type { Saved } from '../../src/progress'
import { enter, hide, keyboardPlayer, named, saved, touchPlayer, visit, type Player } from './fixtures'
import { caption, inBoth, inEnglish, run, targetsAreClear, test } from './visit'

declare global {
  interface Window {
    // The steady tones that have started and have no end yet, and what shows their sum.
    steady: Set<OscillatorNode>
    scope: AnalyserNode
    // The start time of every steady tone, and how far ahead it was set, in seconds.
    starts: { at: number, ahead: number }[]
  }
}

test.describe.configure({ mode: 'parallel' })

const none = { used: [], trials: [], mastered: false, taught: 0 }
const right = { correct: true, independent: true, guided: false }
const clashes = settleRounds(1, 2, 6, 11)

async function tones(page: Page) {
  await page.addInitScript(() => {
    window.steady = new Set()
    window.starts = []
    const { start, stop } = OscillatorNode.prototype
    OscillatorNode.prototype.start = function(at = 0) {
      window.steady.add(this)
      window.starts.push({ at, ahead: at - this.context.currentTime })
      start.call(this, at)
    }
    OscillatorNode.prototype.stop = function(at) {
      window.steady.delete(this)
      stop.call(this, at)
    }
    const analyser = AudioContext.prototype.createAnalyser
    AudioContext.prototype.createAnalyser = function() { return window.scope = analyser.call(this) }
  })
}

async function garden(page: Page, player: Player, save: Saved = {}) {
  await page.addInitScript(text => {
    if (!localStorage.getItem('sound-garden')) localStorage.setItem('sound-garden', text)
  }, JSON.stringify(save))
  await tones(page)
  await enter(page, player)
}

const live = (page: Page) => page.evaluate(() => window.steady.size)
const sounds = (page: Page) => page.evaluate(() => window.sounds.length)
const letters = ['A', 'W', 'S', 'E', 'D', 'F', 'T', 'G', 'Y', 'H', 'U', 'J', 'K']
const key = (page: Page, pitch: number) => page.locator('#claviature button').nth(pitch - 60)
const pair = async (page: Page, game: 'blend' | 'settle') =>
  (await saved(page))[game]!.used.at(-1)!.split('/')[0]!.split('-').slice(1, 3).map(Number) as [number, number]

async function tryKey(page: Page, player: Player, pitch: number) {
  if (player === touchPlayer) await key(page, pitch).tap()
  else await page.keyboard.press('Key' + letters[pitch - 60])
}

async function slideTo(page: Page, hz: number) {
  await page.locator('#tone').fill(String(hz))
  await expect(page.locator('#pitch')).toHaveText(`${hz} Hz`)
}

for (const player of [touchPlayer, keyboardPlayer]) {
  test.describe(player.name, () => {
    test.use(player.use)

    test('Blend or clash works from the map, with a right answer, a miss and the easier retry', async ({ page }) => {
      await garden(page, player)
      await visit(page, player, 'Blend or clash')
      for (const missed of [false, true]) {
        await run(page, 3200)
        await expect(caption(page)).toHaveText('Do they blend or clash?')
        await expect(page.locator('#settle')).toBeDisabled()
        const [low, high] = await pair(page, 'blend')
        const choice = (effectOf(low, high) === 'blend') === missed ? 'Clash' : 'Blend'
        if (player === touchPlayer) await page.locator('#names').getByRole('button', { name: choice }).tap()
        else await page.keyboard.press(choice === 'Blend' ? '1' : '2')
        await expect(page.locator('#names [aria-pressed=true]')).toContainText(choice)
        const before = await sounds(page)
        await expect(page.locator('#settle')).toHaveText('Choose')
        await player.press(page.locator('#settle'))
        await run(page, 7000)
        // Both notes at once, then each alone. After a miss a clear example follows.
        expect(await sounds(page) - before).toBe(missed ? 6 : 4)
        await expect(page.locator('#verdict')).toHaveText(missed ? 'Not quite' : 'Right')
        const names = spell(low, distanceOf(low, high))
        await expect(caption(page)).toContainText(`${names.join(' and ')} ${effectOf(low, high)}. This distance is `)
        const keys = page.locator('#claviature button')
        const from = low < 72 ? 60 : 72
        await expect(keys.nth(low - from)).toHaveAttribute('aria-label', `${names[0]}, heard`)
        await expect(keys.nth(high - from)).toHaveAttribute('aria-label', `${names[1]}, heard`)
        await expect(page.locator('#onward')).toHaveText('Slide two tones')
        if (!missed) await player.press(page.locator('#next'))
      }
      await player.press(named(page, 'Easier retry'))
      await run(page, 3200)
      await expect(caption(page)).toHaveText('Which one clashes, first or second?')
      await expect(page.locator('#names button')).toHaveText(['1 First', '2 Second'])
      await page.keyboard.press('1')
      await player.press(page.locator('#settle'))
      await run(page, 9000)
      await expect(caption(page)).toContainText('pair clashes')
      await expect(page.locator('#count')).toContainText('Practice: this round does not count. 1 right so far.')
      await player.press(page.locator('#onward'))
      await expect(page.locator('#instruction-title')).toHaveText('Slide two tones')
    })

    test('Settle the clash works from the map, with an example, free tries, an open key and the easier retry', async ({ page }) => {
      await garden(page, player, { settle: { ...none, used: clashes.filter(id => id !== 'settle-65-66') } })
      await visit(page, player, 'Settle the clash')
      await run(page, 300)
      await expect(caption(page)).toHaveText('First an example: a clash…')
      await expect(page.locator('#claviature :is(.stays, .moves)')).toHaveCount(0)
      await run(page, 700)
      await expect(caption(page)).toHaveText('…moves to a calm pair.')
      await run(page, 5000)
      await expect(caption(page)).toHaveText('Try other keys in place of the moving note, until the pair sounds calm.')
      await expect(page.locator('#claviature .stays')).toHaveText('Stays')
      await expect(page.locator('#claviature .moves')).toHaveText('Moves')
      await expect(key(page, 65)).toBeDisabled()
      await expect(page.locator('#settle')).toBeDisabled()
      // Each key sounds together with the staying note.
      for (const pitch of [62, 69]) {
        const before = await sounds(page)
        await tryKey(page, player, pitch)
        expect(await sounds(page) - before).toBe(2)
      }
      // B flat is a fourth above F. The round stays open.
      await tryKey(page, player, 70)
      await player.press(page.locator('#settle'))
      await expect(caption(page)).toContainText('This key is open')
      await expect(page.locator('#verdict')).toBeHidden()
      expect((await saved(page)).settle!.trials).toEqual([])
      await tryKey(page, player, 67)
      const before = await sounds(page)
      await player.press(page.locator('#settle'))
      await run(page, 9000)
      // The clash, the own pair together and apart, then the closest key that settles it.
      expect(await sounds(page) - before).toBe(8)
      await expect(page.locator('#verdict')).toHaveText('Not quite')
      await expect(caption(page)).toContainText('F♯ or G♭ clashed with F, and so does your G: the closest key that settles it is G♯ or A♭.')
      await expect(caption(page)).toContainText('A clash is not a mistake.')
      for (const pitch of settling(65)) await expect(key(page, pitch)).toHaveAttribute('aria-label', /, settles the clash$/)
      await expect(key(page, 67)).toHaveAttribute('aria-label', 'G, your key')
      await expect(page.locator('#key-legend')).toHaveText(/What you heard\s*Your answer\s*Settles the clash/)
      await player.press(named(page, 'Easier retry'))
      await run(page, 3000)
      await expect(page.locator('#claviature button:enabled')).toHaveCount(3)
      const keys = await page.locator('#claviature button').evaluateAll(all => all.flatMap((node, i) => (node as HTMLButtonElement).disabled ? [] : [60 + i]))
      await tryKey(page, player, keys.find(pitch => effectOf(65, pitch) === 'blend')!)
      await player.press(page.locator('#settle'))
      await run(page, 9000)
      await expect(page.locator('#verdict')).toHaveText('Right')
      await expect(page.locator('#count')).toContainText('Practice: this round does not count. 0 right so far. 5 more needed, 5 rounds left')
    })

    test('Slide two tones works from the map and leads to Hidden notes and Settle the clash', async ({ page }) => {
      await garden(page, player)
      await visit(page, player, 'Slide two tones')
      expect(await live(page)).toBe(2)
      await expect(page.locator('#slow')).toBeHidden()
      await expect(page.locator('#assist')).toBeHidden()
      await player.press(page.locator('#wider'))
      await expect(page.locator('#pitch')).toHaveText('441 Hz')
      await player.press(page.locator('#closer'))
      await player.press(page.locator('#closer'))
      await expect(page.locator('#apart')).toHaveText('0 Hz apart')
      if (player === touchPlayer) {
        const { x, y, width, height } = (await page.locator('#tone').boundingBox())!
        await page.touchscreen.tap(x + width / 2, y + height / 2)
        expect(Number((await page.locator('#pitch').textContent())!.split(' ')[0])).toBeGreaterThan(500)
      } else {
        await page.locator('#tone').focus()
        for (const press of ['ArrowRight', 'ArrowRight', 'ArrowUp', 'ArrowLeft']) await page.keyboard.press(press)
        await expect(page.locator('#pitch')).toHaveText('442 Hz')
        await expect(page.locator('#tone')).toHaveAttribute('aria-valuetext', '442 Hz, 2 Hz apart')
      }
      await player.press(page.locator('#to-hidden'))
      expect(await live(page)).toBe(0)
      await expect(page.locator('#instruction-title')).toHaveText('Hidden notes')
      await player.press(page.locator('#other'))
      await player.press(named(page, 'Start Slide two tones'))
      await player.press(page.locator('#start'))
      await player.press(page.locator('#to-settle'))
      await expect(page.locator('#instruction-title')).toHaveText('Settle the clash')
    })

    test('Hidden notes shows each name, mark and explanation only after its sound', async ({ page }) => {
      await garden(page, player)
      await visit(page, player, 'Hidden notes')
      await run(page, 300)
      const section = page.locator('#hidden-notes')
      const told = section.locator('.told')
      expect(await sounds(page)).toBeGreaterThan(0)
      await expect(page.locator('#found text')).toHaveCount(0)
      const notes = ['C4', 'G4', 'C5', 'E5', 'G5']
      for (const [i, name] of notes.entries()) {
        const before = await sounds(page)
        await player.press(section.getByRole('button', { name: `Hidden note ${i + 1}`, exact: true }))
        await run(page, 2300)
        expect(await sounds(page) - before).toBe(2)
        await expect(page.locator('#found')).not.toContainText(name)
        await expect(page.locator('#found')).not.toHaveAttribute('aria-label', new RegExp(name))
        await expect(told.locator('p')).toHaveCount(i ? i > 3 ? 2 : 1 : 0)
        await run(page, 500)
        await expect(page.locator('#found')).toContainText(name)
        await expect(page.locator('#found')).toHaveAttribute('aria-label', new RegExp(`Hidden note ${i + 1} is (close to )?${name}`))
      }
      await expect(told.locator('p')).toHaveText([/They are called overtones\.$/, /only close to E5/])

      await player.press(section.getByRole('button', { name: 'Two notes side by side' }))
      await expect(told).toHaveText('')
      await expect(section).not.toContainText(/fifth|minor|C♯|match|rub/i, { useInnerText: true })
      const pairs = page.locator('#pairs button')
      for (const [i, name, text] of [[0, 'Fifth: C4 and G4', 2], [1, 'Minor second: C4 and C♯4', 6]] as const) {
        await player.press(pairs.nth(i))
        await run(page, 1500)
        await expect(pairs.nth(i)).toHaveText(i ? 'Second pair' : 'First pair')
        await expect(page.locator(`#columns i.${i ? 'rub' : 'match'}`)).toHaveCount(0)
        await expect(told).toHaveText('')
        await run(page, 800)
        await expect(pairs.nth(i)).toHaveText(name)
        await expect(page.locator('#columns button')).toHaveCount(text)
        await expect(page.locator(`#columns i.${i ? 'rub' : 'match'}`)).toHaveCount(text)
        await expect(page.locator('#columns .note')).toHaveCount(12)
      }
      await expect(section.locator('.legend')).toHaveText(/Match\s*Rub/)
      await expect(page.locator('#columns')).toHaveAttribute('aria-label', /^The first six notes inside C4 and C♯4, .*Note 6 of C4 rubs against note 6 of C♯4\.$/)
      await expect(told).toHaveText('In a fifth, some hidden notes match. In a minor second, they rub against each other, and you hear that as rough.')
      const before = await sounds(page)
      await player.press(page.locator('#columns button').first())
      await run(page, 300)
      expect(await sounds(page) - before).toBe(1)
      await expect(page.locator('#columns button').first()).toBeFocused()
      if (player === touchPlayer) await targetsAreClear(page)
    })
  })
}

// Everything on the page, also what only a screen reader gets.
const everything = async (page: Page) => [
  await page.evaluate(() => document.body.innerHTML), await page.locator('body').ariaSnapshot(),
]
const phone = { hasTouch: true, isMobile: true, viewport: { width: 360, height: 800 } }

test('a blend and a clash from one lowest note show the same page before the answer', async ({ browser }) => {
  const ids = ['blend-60-67', 'blend-60-61']
  const { blend, clash } = blendRounds[1]
  const used = [...blend, ...clash].filter(id => !ids.includes(id)).sort()
  const seen = await Promise.all(ids.map(async (id, i) => {
    const page = await browser.newPage(phone)
    await inEnglish(page)
    await garden(page, touchPlayer, { blend: { ...none, used, listened: 0 } })
    await page.evaluate(draw => { Math.random = () => draw }, i * .9)
    await visit(page, touchPlayer, 'Blend or clash')
    expect((await saved(page)).blend!.used.at(-1)).toBe(id)
    const views = [await everything(page)]
    for (const ms of [100, 700, 800, 2500]) {
      await run(page, ms)
      views.push(await everything(page))
    }
    await page.keyboard.press('1')
    views.push(await everything(page))
    await page.close()
    return views
  }))
  expect(seen[0]).toEqual(seen[1])
  for (const [, spoken] of seen[0]!) {
    expect(spoken).toContain('White key 1')
    expect(spoken).not.toMatch(/heard|fifth|second"|semitone|distance/)
  }
})

test('trying a key that settles the clash and one that does not show the same page', async ({ browser }) => {
  const seen = await Promise.all([67, 61, 65].map(async pitch => {
    const page = await browser.newPage(phone)
    await inEnglish(page)
    await garden(page, touchPlayer, { settle: { ...none, used: clashes.filter(id => id !== 'settle-60-62') } })
    await visit(page, touchPlayer, 'Settle the clash')
    const views = [await everything(page)]
    for (const ms of [200, 1000, 5000]) {
      await run(page, ms)
      views.push(await everything(page))
    }
    await tryKey(page, touchPlayer, pitch)
    await expect(key(page, pitch)).toHaveAttribute('aria-pressed', 'true')
    // Only the mark of the last tried key moves.
    views.push((await everything(page)).map(text => text.replace(/ (tabindex|aria-pressed)="[^"]*"/g, '').replaceAll(' [pressed]', '')))
    await page.close()
    return views
  }))
  expect(seen[1]).toEqual(seen[0])
  expect(seen[2]).toEqual(seen[0])
  const [, spoken] = seen[0]![3]!
  expect(spoken).toContain('White key 1, stays')
  expect(spoken).toContain('White key 2, moves')
})

test('each text of Slide two tones waits for two seconds in its range', async ({ page }) => {
  await garden(page, keyboardPlayer)
  await visit(page, keyboardPlayer, 'Slide two tones')
  const told = page.locator('#slide .told p')
  await run(page, 3000)
  await expect(told).toHaveCount(0)
  const texts = [
    'The sound swells and fades. The two waves help each other, then cancel each other.',
    'The wobble is now too fast to follow, so it sounds rough.', 'Now most people hear two separate notes.',
  ]
  // Between two ranges nothing appears, and a new range starts its own two seconds.
  for (const [i, [first, second, outside]] of ([[441, 450, 455], [460, 500, 530], [560, 600, 600]] as const).entries()) {
    await slideTo(page, first)
    await run(page, 1200)
    await expect(told).toHaveCount(i)
    if (outside !== 600) {
      await slideTo(page, outside)
      await run(page, 3000)
      await expect(told).toHaveCount(i)
      await slideTo(page, first)
      await run(page, 1200)
      await expect(told).toHaveCount(i)
    }
    // The slider may move inside the range.
    await slideTo(page, second)
    await run(page, 1000)
    await expect(told).toHaveText(texts.slice(0, i + 1))
  }
})

test('with reduced motion the picture changes only when the slider moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await garden(page, keyboardPlayer)
  await visit(page, keyboardPlayer, 'Slide two tones')
  const picture = () => page.evaluate(() => document.querySelector<HTMLCanvasElement>('#wave')!.toDataURL())
  const seen = []
  for (const hz of [441, 450, 520]) {
    await slideTo(page, hz)
    const still = await picture()
    for (let i = 0; i < 3; i++) {
      await page.waitForTimeout(60)
      await run(page, 900)
      expect(await picture()).toBe(still)
    }
    seen.push(still)
  }
  expect(new Set(seen).size).toBe(3)
})

test('the steady tones have the shown pitch, one loudness and no click, and the drawn wave follows them', async ({ page }) => {
  await tones(page)
  await page.goto('/')
  await page.click('#listen')
  await page.locator('#wake').click()
  await page.locator('#other').click()
  await named(page, 'Start Slide two tones').click()
  await page.locator('#start').click()
  // Both tones start in the same sample: the shared time is still ahead when the second one is set.
  const starts = await page.evaluate(() => window.starts)
  expect(starts.map(({ at }) => at)).toEqual([starts[0]!.at, starts[0]!.at])
  expect(starts[1]!.ahead).toBeGreaterThan(0)
  // The sound of one tone over its last samples: pitch between its rising zeros, and peak.
  const measure = (which: number) => page.evaluate(async i => {
    const tone = [...window.steady][i]!
    const { context } = tone
    const scope = new AnalyserNode(context, { fftSize: 32768 })
    tone.connect(scope)
    const from = context.currentTime
    while (context.currentTime - from < 33500 / context.sampleRate) await new Promise(resolve => setTimeout(resolve, 20))
    const data = new Float32Array(32768)
    scope.getFloatTimeDomainData(data)
    tone.disconnect(scope)
    const zeros = []
    for (let k = 1; k < data.length; k++) if (data[k - 1]! < 0 && data[k]! >= 0) zeros.push(k - data[k]! / (data[k]! - data[k - 1]!))
    return (zeros.length - 1) * context.sampleRate / (zeros.at(-1)! - zeros[0]!)
  }, which)
  // The lowest and the highest place of the picture's outline, as parts of its height.
  const outline = () => page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('#wave')!
    const { width, height } = canvas
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height)
    // Eight columns hold more than two whole waves of 440 Hz.
    const heights = Array.from({ length: width / 8 }, (_, part) => {
      let [top, bottom] = [height, 0]
      for (let y = 0; y < height; y++) for (let x = 8 * part; x < 8 * part + 8; x++) {
        if (data[4 * (y * width + x) + 3]! > 128) [top, bottom] = [Math.min(top, y), Math.max(bottom, y + 1)]
      }
      return (bottom - top) / height
    })
    return { least: Math.min(...heights), most: Math.max(...heights), url: canvas.toDataURL() }
  })
  const strength = (hz: number) => {
    const f = hz * hz
    return 12194 ** 2 * f * f / ((f + 20.6 ** 2) * Math.sqrt((f + 107.7 ** 2) * (f + 737.9 ** 2)) * (f + 12194 ** 2))
  }
  for (const apart of [0, 1, 10, 60, 160]) {
    await slideTo(page, 440 + apart)
    // A change without a step: no two samples lie further apart than in the steepest wave.
    await page.waitForTimeout(150)
    const { step, sampleRate } = await page.evaluate(() => {
      const data = new Float32Array(window.scope.fftSize)
      window.scope.getFloatTimeDomainData(data)
      let step = 0
      for (let i = 1; i < data.length; i++) step = Math.max(step, Math.abs(data[i]! - data[i - 1]!))
      return { step, sampleRate: window.scope.context.sampleRate }
    })
    expect(step).toBeLessThan(1.05 * .08 * 2 * Math.PI * (440 + 600) / sampleRate)
    const [first, second] = await Promise.all([measure(0), measure(1)])
    expect(Math.abs(first - 440), `first tone, ${apart} apart`).toBeLessThan(.5)
    expect(Math.abs(second - 440 - apart), `second tone, ${apart} apart`).toBeLessThan(.5)
    // Alone, the tones weighted by the ear are equally strong.
    const gains = await page.evaluate(() => {
      const data = new Float32Array(window.scope.fftSize)
      window.scope.getFloatTimeDomainData(data)
      return data.reduce((most, value) => Math.max(most, Math.abs(value)), 0)
    })
    if (apart > 1) expect(20 * Math.log10((gains - .08) * strength(440 + apart) / (.08 * strength(440)))).toBeCloseTo(0, 0)
    const { least, most, url } = await outline()
    expect(most).toBeGreaterThan(.8)
    if (!apart) expect(least).toBeGreaterThan(.8)
    if (apart === 10) {
      expect(least).toBeLessThan(.2)
      await page.waitForTimeout(100)
      expect((await outline()).url).not.toBe(url)
    }
  }
})

test('a change of level makes no click while an earlier one still runs', async ({ page }) => {
  await page.goto('/')
  const steps = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path)
    const { fade } = await load('/src/audio.ts') as typeof import('../../src/audio')
    return Promise.all([44100, 48000].map(async rate => {
      const context = new OfflineAudioContext(1, rate, rate)
      const source = new ConstantSourceNode(context)
      const level = new GainNode(context, { gain: 0 })
      source.connect(level).connect(context.destination)
      source.start()
      // Up and down in turn. Each change of 30 ms is replaced after 512 samples, less than half of it.
      for (let i = 1; i < 80; i++) {
        void context.suspend(i * 512 / rate).then(() => {
          fade(level.gain, context.currentTime, i % 2, .03)
          return context.resume()
        })
      }
      const data = (await context.startRendering()).getChannelData(0)
      return data.reduce((most, value, i) => Math.max(most, Math.abs(value - (data[i - 1] ?? 0))), 0)
    }))
  })
  // The whole way from 0 to 1 in 30 ms takes less than .0008 per sample.
  for (const step of steps) expect(step).toBeLessThan(.001)
})

test('pause, mute, the map, an open window and a tab switch stop the steady tones', async ({ page }) => {
  await garden(page, keyboardPlayer)
  await visit(page, keyboardPlayer, 'Slide two tones')
  const back = () => expect.poll(async () => {
    await run(page, 25)
    return live(page)
  }).toBe(2)
  await slideTo(page, 470)
  for (const [stop, go] of [
    [() => page.click('#pause-toggle'), () => page.click('#pause-toggle')],
    [() => page.click('#map-open'), () => page.locator('#map').getByRole('button', { name: 'Close' }).click()],
    [() => page.click('#guide'), () => page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()],
    [() => page.click('#timing'), () => page.getByText('Back to garden').click()],
    [() => hide(page, true), async () => {
      await hide(page, false)
      expect(await live(page)).toBe(0)
      await page.click('#pause-toggle')
    }],
  ]) {
    expect(await live(page)).toBe(2)
    await stop!()
    expect(await live(page)).toBe(0)
    await go!()
    await back()
    // The place of the slider stays.
    await expect(page.locator('#pitch')).toHaveText('470 Hz')
  }
  await page.click('#mute')
  expect(await live(page)).toBe(0)
  await expect(page.locator('#slide')).toBeHidden()
  await page.click('#mute')
  await run(page, 1000)
  expect(await live(page)).toBe(0)
})

test('the generated notes of Hidden notes stop the same way', async ({ page }) => {
  await garden(page, keyboardPlayer)
  for (const stop of ['#pause-toggle', '#map-open', '#guide', '#mute']) {
    await visit(page, keyboardPlayer, 'Hidden notes')
    await page.locator('#inside button').nth(1).click()
    await run(page, 300)
    const before = await sounds(page)
    await page.click(stop)
    await run(page, 3000)
    // The whole low note never comes, so the hidden note stays unnamed.
    expect(await sounds(page)).toBe(before)
    await expect(page.locator('#found text')).toHaveCount(0)
    if (stop === '#guide') await page.keyboard.press('Escape')
    if (stop === '#map-open') await page.locator('#map').getByRole('button', { name: 'Close' }).click()
    if (stop === '#pause-toggle') await page.click(stop)
    await run(page, 300)
  }
})

test('help, the easier retry and listening rounds leave the count unchanged', async ({ page }) => {
  // A finished set, so a listening round is next.
  const trials = [67, 61, 67, 61, 67, 61].map((high, i) => ({ ...right, id: `blend-60-${high}/${i + 50}`, correct: i < 2 }))
  await garden(page, keyboardPlayer, { blend: { ...none, trials, listened: 0 }, settle: { ...none, trials: [{ ...right, id: 'settle-60-61/9' }] } })
  await visit(page, keyboardPlayer, 'Blend or clash')
  await expect(caption(page)).toContainText('A listening round without a score.')
  await run(page, 3200)
  await expect(caption(page)).toHaveText('No score here. What do you hear, blend or clash?')
  await page.keyboard.press('2')
  await page.click('#settle')
  await run(page, 6000)
  await expect(page.locator('#verdict')).toBeHidden()
  await expect(caption(page)).toContainText('People and styles differ on it')
  await expect(page.locator('#count')).toHaveText('This listening round has no score.')
  const counts = async (blend: string, settle: string) => {
    await page.click('#map-open')
    await expect(page.locator('[data-activity="Blend or clash"] .progress')).toHaveText(`${blend} right in this set, 5 of 6 needed`)
    await expect(page.locator('[data-activity="Settle the clash"] .progress')).toHaveText(`${settle} right in this set, 5 of 6 needed`)
    await page.locator('#map').getByRole('button', { name: 'Close' }).click()
  }
  await counts('0', '1')
  for (const [name, game] of [['Blend or clash', 'blend'], ['Settle the clash', 'settle']] as const) {
    for (const help of ['#again', '#slow', '#assist']) {
      await visit(page, keyboardPlayer, name)
      await run(page, 6500)
      await page.click(help)
      await run(page, 14_000)
      if (help !== '#assist') {
        const [one, two] = await pair(page, game)
        if (game === 'blend') await page.keyboard.press(effectOf(one, two) === 'blend' ? '1' : '2')
        else await tryKey(page, keyboardPlayer, settling(one)[0]!)
        await page.click('#settle')
        await run(page, 16_000)
        await expect(page.locator('#verdict')).toHaveText('Right')
      }
      await expect(page.locator('#count')).toContainText('Practice: this round does not count.')
      if (help === '#slow') {
        await visit(page, keyboardPlayer, name)
        await page.click('#slow')
      }
    }
  }
  await counts('0', '1')
})

for (const [width, height] of [[360, 800], [844, 390], [820, 1180], [1280, 800]] as const) {
  test(`every text and button of the four activities stays apart at ${width}x${height}`, async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width, height } })
    await inEnglish(page)
    const player = { ...touchPlayer, press: (target: Parameters<Player['press']>[0]) => target.click() }
    // The longest result: the first finished set, ended by a miss that moves a step down.
    const trials = [61, 67, 61, 67, 61].map((high, i) => ({ ...right, id: `blend-60-${high}/${i + 50}`, correct: i > 1 }))
    await garden(page, player, { blend: { ...none, trials, listened: 0 } })
    const apart = (state: string) => inBoth(page, language => apartIn(`${state} in ${language}`))
    const apartIn = async (state: string) => {
      const boxes = await page.locator('header, .bubble, #piano:visible, .experiment:visible').evaluateAll(all => all.map(node => {
        const { left, right, top, bottom } = node.getBoundingClientRect()
        return { left, right, top, bottom }
      }))
      expect(boxes, state).toHaveLength(3)
      for (const [i, a] of boxes.entries()) {
        expect(a.left, state).toBeGreaterThanOrEqual(0)
        expect(a.right, state).toBeLessThanOrEqual(width)
        for (const b of boxes.slice(i + 1)) expect(Math.max(a.top - b.bottom, b.top - a.bottom), state).toBeGreaterThanOrEqual(0)
      }
    }
    await visit(page, player, 'Blend or clash')
    await run(page, 3200)
    await apart('question')
    const [low, high] = await pair(page, 'blend')
    await page.keyboard.press(effectOf(low, high) === 'blend' ? '2' : '1')
    await page.click('#settle')
    await run(page, 7000)
    await expect(page.locator('#count')).toContainText('goes back to step')
    await expect(caption(page)).toContainText('What blends also depends on')
    await apart('result')
    await targetsAreClear(page)
    await visit(page, player, 'Settle the clash')
    await run(page, 6500)
    await apart('clash')
    await key(page, (await pair(page, 'settle'))[1]).click()
    await page.click('#settle')
    await run(page, 9000)
    await expect(caption(page)).toContainText('feels like rest')
    await apart('clash result')
    await targetsAreClear(page)
    await visit(page, player, 'Slide two tones')
    for (const hz of [445, 480, 580]) {
      const before = (await page.locator('#tone').boundingBox())!
      await slideTo(page, hz)
      await run(page, 2300)
      // A new text does not move the slider away from the finger.
      const after = (await page.locator('#tone').boundingBox())!
      for (const side of ['x', 'y', 'width'] as const) expect(after[side], side).toBeCloseTo(before[side], 0)
    }
    await apart('three texts')
    await targetsAreClear(page)
    await visit(page, player, 'Hidden notes')
    for (const note of [1, 4]) {
      await page.locator('#inside button').nth(note).click()
      await run(page, 2700)
    }
    await apart('hidden notes')
    await targetsAreClear(page)
    await page.locator('#parts button').nth(1).click()
    for (const which of [0, 1]) {
      await page.locator('#pairs button').nth(which).click()
      await run(page, 2300)
      await apart(`pair ${which}`)
      await targetsAreClear(page)
    }
    await expect(page.locator('#hidden-notes .told p')).toBeInViewport({ ratio: 1 })
    // On a low screen the lowest mark is reached by scrolling.
    await page.locator('#columns button').first().scrollIntoViewIfNeeded()
    await expect(page.locator('#columns button').first()).toBeInViewport({ ratio: 1 })
    await page.close()
  })
}
