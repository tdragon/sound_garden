import { expect, type CDPSession, type Page } from '@playwright/test'
import { leapOf, leapRounds, noteRounds, readKeys } from '../../src/lessons/examples'
import type { Saved } from '../../src/progress'
import { enter, keyboardPlayer, named, saved, touchPlayer, visit, type Player } from './fixtures'
import { caption, inBoth, inEnglish, run, test } from './visit'

declare global {
  interface Window { live: Set<AudioBufferSourceNode> }
}

test.describe.configure({ mode: 'parallel' })

const none = { used: [], trials: [], mastered: false }
const ready: Saved = { notes: { ...none, taught: 2 }, intervals: { ...none, second: [], taught: 3 } }
const right = { correct: true, independent: true, guided: false }
// Part 2 with its practice done.
const partTwo = {
  ...none, taught: 5, second: [], trials: Array.from({ length: 6 }, (_, i) => ({ id: `leap-violin-60-${i % 2 ? 62 : 67}/${i + 9}`, ...right })),
}

// Opens the garden with a save and keeps every note that has started and has no end yet.
async function garden(page: Page, player: Player, save: Saved = ready) {
  await page.addInitScript(text => {
    if (!localStorage.getItem('sound-garden')) localStorage.setItem('sound-garden', text)
    window.live = new Set()
    const { start, stop } = AudioBufferSourceNode.prototype
    AudioBufferSourceNode.prototype.start = function(at) {
      window.live.add(this)
      start.call(this, at)
    }
    AudioBufferSourceNode.prototype.stop = function(at) {
      window.live.delete(this)
      stop.call(this, at)
    }
  }, JSON.stringify(save))
  await enter(page, player)
}

const live = (page: Page) => page.evaluate(() => window.live.size)
const sounds = (page: Page) => page.evaluate(() => window.sounds.length)
const key = (page: Page, pitch: number) => page.locator('#claviature button').nth((pitch - 60) % 24 > 12 ? pitch - 72 : pitch - 60)
const letters = ['A', 'W', 'S', 'E', 'D', 'F', 'T', 'G', 'Y', 'H', 'U', 'J', 'K']
const spots = [60, 62, 64, 65, 67]
const nameOf = (pitch: number) => 'CDEFG'[spots.indexOf(pitch)]!
const pressed = (page: Page) => page.locator('#claviature button.down')
const last = async (page: Page, level: 'notes' | 'intervals') => readKeys((await saved(page))[level]!.used.at(-1)!).notes

// Plays a key and answers with the choices of one player.
async function answer(page: Page, player: Player, pitch: number, low: number, choices: { name?: string, place?: number }) {
  const at = pitch - low
  if (player === touchPlayer) await page.locator('#claviature button').nth(at).tap()
  else await page.keyboard.press('Key' + letters[at])
  if (choices.name) await player.press(page.locator('#names').getByRole('button', { name: choices.name, exact: true }))
  if (choices.place) await player.press(page.locator('#spots button').nth(spots.indexOf(choices.place)))
  await player.press(page.locator('#settle'))
}

async function touches(page: Page) {
  const client: CDPSession = await page.context().newCDPSession(page)
  const point = async (pitch: number, id: number) => {
    const { x, y, width, height } = (await key(page, pitch).boundingBox())!
    return { x: x + width / 2, y: y + height * .85, id }
  }
  return {
    down: async (...points: [number, number][]) => client.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: await Promise.all(points.map(([pitch, id]) => point(pitch, id))),
    }),
    // These fingers let go, or all of them.
    up: async (...points: [number, number][]) => client.send('Input.dispatchTouchEvent', {
      type: 'touchEnd', touchPoints: await Promise.all(points.map(([pitch, id]) => point(pitch, id))),
    }),
  }
}

for (const player of [touchPlayer, keyboardPlayer]) {
  test.describe(player.name, () => {
    test.use(player.use)

    test('Named notes works from the map, from the first mystery note to a counted round', async ({ page }) => {
      await garden(page, player, {})
      await visit(page, player, 'Named notes')
      await expect(page.locator('#key-legend')).toBeHidden()
      await run(page, 4000)
      await expect(caption(page)).toHaveText('Find the note after the starting note on the keys.')
      await expect(page.locator('#named')).toBeHidden()
      const [mystery] = await last(page, 'notes')
      await answer(page, player, mystery!, 60, {})
      await run(page, 6000)
      await expect(page.locator('#verdict')).toHaveText('Right')
      await expect(page.locator('#claviature b').filter({ hasText: /./ })).toHaveText(['C', 'D', 'E', 'F', 'G'])
      await expect(page.locator('#score')).toHaveAttribute('aria-label', new RegExp(`^${nameOf(mystery!)} is `))
      await player.press(page.locator('#next'))
      await run(page, 4000)
      await answer(page, player, 64, 60, { name: 'E', place: 64 })
      await run(page, 6000)
      await expect(page.locator('#verdict')).toHaveText('Right')
      await player.press(page.locator('#next'))
      await run(page, 4000)

      const notes = await last(page, 'notes')
      expect(notes).toHaveLength(2)
      await answer(page, player, notes[0]!, 60, { name: nameOf(notes[0]!), place: notes[0]! })
      await expect(caption(page)).toContainText('Second note')
      await expect(page.locator('#count')).toBeHidden()
      const before = await sounds(page)
      // The second name is wrong.
      const wrong = notes[1] === 60 ? 'D' : 'C'
      await answer(page, player, notes[1]!, 60, { name: wrong, place: notes[1]! })
      await run(page, 9000)
      // The key itself, then middle C with both notes and both keys of the player.
      expect(await sounds(page) - before).toBe(6)
      await expect(page.locator('#verdict')).toHaveText('Not quite')
      await expect(caption(page)).toHaveText(`The second note was ${nameOf(notes[1]!)}, but you gave name ${wrong}.`)
      await expect(page.locator('#count')).toHaveText('1 right note so far. 7 more needed, 8 notes left in this set.')
      for (const [i, pitch] of notes.entries()) {
        await expect(key(page, pitch)).toHaveAttribute('aria-label', `${nameOf(pitch)}, heard ${i + 1}, your key ${i + 1}`)
        await expect(key(page, pitch).locator('i')).toHaveText([String(i + 1), String(i + 1)])
      }
      await expect(page.locator('#key-legend')).toHaveText(/What you heard\s*Your answer/)
      await expect(page.locator('#next')).toHaveText('Easier retry')
    })

    test('Intervals works from the map, with a round, a miss and the easier retry', async ({ page }) => {
      await garden(page, player)
      await visit(page, player, 'Intervals')
      await run(page, 3000)
      await expect(caption(page)).toHaveText('Find the second key, then name the leap.')
      const [first, second] = await last(page, 'intervals') as [number, number]
      await expect(page.locator('#claviature .given')).toHaveCount(1)
      await expect(key(page, first)).toHaveAttribute('aria-label', /, first note$/)
      const name = leapOf([first, second])
      const before = await sounds(page)
      const wrong = second === 72 ? 71 : second + 1
      await answer(page, player, wrong, 60, { name })
      await run(page, 9000)
      expect(await sounds(page) - before).toBe(5)
      await expect(page.locator('#verdict')).toHaveText('Not quite')
      await expect(caption(page)).toContainText(` is a ${name}, but your key was `)
      await expect(key(page, first)).toHaveAttribute('aria-label', /, heard 1$/)
      await expect(key(page, second)).toHaveAttribute('aria-label', /^[A-G].*, heard 2$/)
      await expect(key(page, wrong)).toHaveAttribute('aria-label', /^[A-G].*, your key 2$/)
      await player.press(page.locator('#next'))
      await run(page, 6000)
      await expect(caption(page)).toHaveText(`Which leap was the ${name}, the first or the second?`)
      const pair = await page.evaluate(() => [...document.querySelectorAll<HTMLButtonElement>('#names button')].map(b => b.value))
      expect(pair).toEqual(['first', 'second'])
      await player.press(page.locator('#names button').first())
      await player.press(page.locator('#settle'))
      await run(page, 9000)
      await expect(page.locator('#verdict')).toHaveText(/Right|Not quite/)
      await expect(page.locator('#count')).toContainText('Practice: this round does not count.')
    })

    test('Play the keys starts with the flute, the lower octave and names, and changes all three', async ({ page }) => {
      await garden(page, player)
      for (const _ of [1, 2]) {
        await visit(page, player, 'Play the keys')
        await expect(page.locator('#voices [aria-pressed=true]')).toHaveText('Flute')
        await expect(page.locator('#octave')).toHaveText('Higher octave')
        await expect(page.locator('#claviature button').first()).toHaveAttribute('aria-label', 'C')
        await expect(page.locator('#claviature button').nth(1)).toHaveAttribute('aria-label', /^C♯ or D♭$/)
        for (const hidden of ['#count', '#verdict', '#again', '#slow', '#assist', '#settle']) await expect(page.locator(hidden)).toBeHidden()
        const before = await sounds(page)
        if (player === touchPlayer) await page.locator('#claviature button').nth(1).tap()
        else await page.keyboard.press('KeyW')
        expect(await sounds(page) - before).toBe(1)
        await player.press(named(page, 'Trumpet'))
        await expect(page.locator('#voices [aria-pressed=true]')).toHaveText('Trumpet')
        await player.press(page.locator('#octave'))
        await expect(page.locator('#octave')).toHaveText('Lower octave')
        await player.press(page.locator('#key-names'))
        await expect(page.locator('#claviature b').filter({ hasText: /./ })).toHaveCount(0)
        await expect(page.locator('#claviature button').nth(2)).toHaveAttribute('aria-label', 'White key 2')
      }
      expect((await saved(page)).place).toBe('Play the keys')
    })
  })
}

test.describe('held keys', () => {
  test.use(touchPlayer.use)

  test('two fingers hold two notes, and a released one leaves the other', async ({ page }) => {
    await garden(page, touchPlayer)
    await visit(page, touchPlayer, 'Play the keys')
    const { down, up } = await touches(page)
    await down([60, 1])
    await down([60, 1], [64, 2])
    expect(await live(page)).toBe(2)
    await expect(pressed(page)).toHaveCount(2)
    await up([64, 2])
    expect(await live(page)).toBe(1)
    await expect(key(page, 60)).toHaveClass(/down/)
    await expect(pressed(page)).toHaveCount(1)
    // A letter on the key the finger holds adds no second sound.
    await page.keyboard.down('KeyA')
    expect(await live(page)).toBe(1)
    await up()
    expect(await live(page)).toBe(1)
    await page.keyboard.up('KeyA')
    expect(await live(page)).toBe(0)
    await expect(pressed(page)).toHaveCount(0)
  })

  test('two letters hold two notes, by the place of the key on any layout', async ({ page }) => {
    await garden(page, touchPlayer)
    await visit(page, touchPlayer, 'Play the keys')
    const client = await page.context().newCDPSession(page)
    const send = (type: 'keyDown' | 'keyUp', code: string, key: string, autoRepeat = false) =>
      client.send('Input.dispatchKeyEvent', { type, code, key, autoRepeat })
    await send('keyDown', 'KeyA', 'ф')
    await send('keyDown', 'KeyA', 'ф', true)
    await send('keyDown', 'KeyS', 'ы')
    expect(await live(page)).toBe(2)
    await expect(page.locator('#claviature button').nth(0)).toHaveClass(/down/)
    await expect(page.locator('#claviature button').nth(2)).toHaveClass(/down/)
    await send('keyUp', 'KeyA', 'ф')
    expect(await live(page)).toBe(1)
    await expect(page.locator('#claviature button').nth(2)).toHaveClass(/down/)
    await send('keyUp', 'KeyS', 'ы')
    expect(await live(page)).toBe(0)
  })

  test('every way to leave the keys stops the notes', async ({ page }) => {
    await garden(page, touchPlayer)
    await visit(page, touchPlayer, 'Play the keys')
    const ways: [string, () => Promise<unknown>, () => Promise<unknown>][] = [
      ['pause', () => page.keyboard.press('Escape'), () => page.click('#pause-toggle')],
      ['map', () => page.click('#map-open'), () => page.locator('#map').getByRole('button', { name: 'Close' }).click()],
      ['Garden guide', () => page.locator('#keys').click(), () => page.keyboard.press('Escape')],
      ['lost focus', () => page.evaluate(() => { window.dispatchEvent(new Event('blur')) }), async () => {}],
      ['a hidden tab', () => page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true })
        document.dispatchEvent(new Event('visibilitychange'))
      }), async () => {
        await page.evaluate(() => {
          Object.defineProperty(document, 'hidden', { configurable: true, value: false })
          document.dispatchEvent(new Event('visibilitychange'))
        })
        await page.click('#pause-toggle')
      }],
      ['mute', () => page.keyboard.press('m'), async () => {}],
    ]
    for (const [name, leave, back] of ways) {
      // The way back starts the keys again a moment later, which also stops them.
      await expect(async () => {
        await run(page, 25)
        await page.keyboard.up('KeyA')
        await page.keyboard.up('KeyG')
        await page.keyboard.down('KeyA')
        await page.keyboard.down('KeyG')
        await page.waitForTimeout(100)
        expect(await live(page), name).toBe(2)
      }).toPass()
      await leave()
      expect(await live(page), name).toBe(0)
      await expect(pressed(page)).toHaveCount(0)
      await page.keyboard.up('KeyA')
      await page.keyboard.up('KeyG')
      await back()
    }
  })
})

test('S plays a note and Shift+S is Slower only while the keys are on screen', async ({ page }) => {
  await garden(page, keyboardPlayer)
  await visit(page, keyboardPlayer, 'Find the bird')
  await run(page, 2400)
  await expect(page.locator('#slow')).toHaveAttribute('aria-keyshortcuts', 'S')
  for (const on of ['true', 'false']) {
    await page.keyboard.press('s')
    await expect(page.locator('#slow')).toHaveAttribute('aria-pressed', on)
  }
  await visit(page, keyboardPlayer, 'Named notes')
  await run(page, 4000)
  await expect(page.locator('#slow')).toHaveAttribute('aria-keyshortcuts', 'Shift+S')
  await page.keyboard.press('s')
  await expect(page.locator('#slow')).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('#claviature [aria-pressed=true]')).toHaveAttribute('aria-label', 'White key 2')
  await page.keyboard.press('Shift+S')
  await expect(page.locator('#slow')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#claviature [aria-pressed=true]')).toHaveCount(0)
  await visit(page, keyboardPlayer, 'Find the bird')
  await run(page, 2400)
  await page.keyboard.press('s')
  await expect(page.locator('#slow')).toHaveAttribute('aria-pressed', 'false')
})

// Everything on the page, also what only a screen reader gets.
const everything = async (page: Page) => [
  await page.evaluate(() => document.body.innerHTML), await page.locator('body').ariaSnapshot(),
]

test('two rounds that differ only in their hidden notes show the same page before the answer', async ({ browser }) => {
  const leapsOf = (['major second', 'perfect fifth'] as const).flatMap(leap => leapRounds(leap))
  // The last used round has another instrument, so the only new round comes next.
  const but = (all: readonly string[], round: string) =>
    [...all.filter(id => id !== round && id.includes('flute')), ...all.filter(id => id !== round && !id.includes('flute'))]
  for (const [name, level, all, ids, draws] of [
    ['Named notes', 'notes', noteRounds, ['notes-flute-60-67', 'notes-flute-65-62'], [0, 0]],
    ['Intervals', 'intervals', leapsOf, ['leap-flute-62-64', 'leap-flute-62-69'], [0, .9]],
  ] as const) {
    const seen = await Promise.all(ids.map(async (id, i) => {
      const page = await browser.newPage({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 800 } })
      await inEnglish(page)
      await garden(page, touchPlayer, { ...ready, [level]: { ...ready[level]!, used: but(all, id) } })
      await page.evaluate(draw => { Math.random = () => draw }, draws[i]!)
      await visit(page, touchPlayer, name)
      expect((await saved(page))[level]!.used.at(-1)).toBe(id)
      const views = [await everything(page)]
      for (const ms of [600, 700, 3000]) {
        await run(page, ms)
        views.push(await everything(page))
      }
      // The same free tries, then the same first answer.
      await page.keyboard.press('KeyD')
      views.push(await everything(page))
      if (level === 'notes') {
        await answer(page, touchPlayer, 62, 60, { name: 'E', place: 65 })
        views.push(await everything(page))
      }
      await page.close()
      return views
    }))
    expect(seen[0]).toEqual(seen[1])
    for (const [, spoken] of seen[0]!) {
      expect(spoken).toContain('White key 3')
      expect(spoken).not.toMatch(/on the (bottom|second) line|heard|semitone/)
    }
  }
})

test('a round left unanswered after its notes were heard is replaced', async ({ page }) => {
  await garden(page, keyboardPlayer)
  await visit(page, keyboardPlayer, 'Intervals')
  await run(page, 3000)
  const before = (await saved(page)).intervals!.used.at(-1)
  await page.click('#pause-toggle')
  await page.click('#pause-toggle')
  await expect.poll(async () => {
    await run(page, 50)
    return (await saved(page)).intervals!.used.at(-1)
  }).not.toBe(before)
  expect((await saved(page)).intervals!.trials).toEqual([])
})

// The piano, the texts and every button are on screen and apart.
const fits = (page: Page, state: string) => inBoth(page, language => fitsIn(page, `${state} in ${language}`))
async function fitsIn(page: Page, state: string) {
  await page.evaluate(() => scrollTo(0, 0))
  const { width, height } = page.viewportSize()!
  const parts = await page.locator('#claviature, #score:visible, #key-legend:visible, #verdict:visible, #caption, #count:visible, #placed:visible h3, #named:visible h3, h1, .volume, button:visible')
    .evaluateAll(nodes => nodes.filter(node => !node.parentElement!.closest('#claviature') && !node.closest('.residents, #guide') && !node.matches('#guide') && !node.closest('.volume button')).map(node => {
      // A line of text can be narrower than its block, and its letters taller than the line.
      const text = document.createRange()
      text.selectNodeContents(node)
      const { top, bottom } = node.getBoundingClientRect()
      const { left, right } = (['verdict', 'caption', 'count'].includes(node.id) || node.tagName === 'H3' ? text : node).getBoundingClientRect()
      return { name: node.id || node.textContent!.trim(), button: node.tagName === 'BUTTON', left, right, top, bottom }
    }))
  for (const id of ['map-open', 'mute', 'pause-toggle', 'timing', 'keys']) expect(parts.map(({ name }) => name), state).toContain(id)
  for (const [i, a] of parts.entries()) {
    const where = `${state}: ${a.name} at ${width}x${height}`
    expect(a.left, where).toBeGreaterThanOrEqual(0)
    expect(a.top, where).toBeGreaterThanOrEqual(0)
    expect(a.right, where).toBeLessThanOrEqual(width)
    expect(a.bottom, where).toBeLessThanOrEqual(height)
    if (a.button) expect(Math.min(a.right - a.left, a.bottom - a.top), where).toBeGreaterThanOrEqual(43.9)
    for (const b of parts.slice(i + 1)) {
      expect(Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom), `${where} and ${b.name}`).toBeGreaterThanOrEqual(-.1)
    }
  }
  const widths = await page.locator('#claviature button.white').evaluateAll(all => all.map(node => node.getBoundingClientRect().width))
  expect(widths).toHaveLength(8)
  expect(Math.min(...widths), state).toBeGreaterThanOrEqual(40)
}

for (const [width, height] of [[360, 800], [844, 390], [820, 1180]] as const) {
  test.describe(`${width}x${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true })

    test('the keys and all buttons are on screen without overlap', async ({ page }) => {
      // The longest counts: a set that has just ended and one out of reach.
      const trials = (n: number) => Array.from({ length: n }, (_, i) => ({ ...right, id: `notes-violin-60-62/${i + 9}`, correct: i > 2 }))
      await garden(page, touchPlayer, { notes: { ...none, taught: 2, trials: trials(8) }, intervals: { ...partTwo, second: trials(5).map((trial, i) => ({ ...trial, id: `leap-violin-60-${[62, 63, 64, 67, 62][i]}/${i + 30}` })) } })
      const player = { ...touchPlayer, press: (target: Parameters<Player['press']>[0]) => target.click() }
      await visit(page, player, 'Named notes')
      await fits(page, 'listening')
      await run(page, 4000)
      await fits(page, 'question')
      const notes = await last(page, 'notes')
      await answer(page, player, 67, 60, { name: 'D', place: 60 })
      await answer(page, player, notes[1] === 64 ? 65 : 64, 60, { name: 'G', place: 67 })
      await run(page, 9000)
      await expect(page.locator('#count')).toContainText('That set ended with')
      await fits(page, 'result')
      await visit(page, player, 'Intervals')
      await run(page, 3000)
      await expect(page.locator('#names button')).toHaveCount(4)
      await fits(page, 'leap')
      const [, second] = await last(page, 'intervals')
      await answer(page, player, second === 66 ? 68 : 66, 60, { name: leapOf(await last(page, 'intervals')) === 'perfect fifth' ? 'major third' : 'perfect fifth' })
      await run(page, 9000)
      await expect(page.locator('#count')).toContainText('can no longer reach its goal')
      await fits(page, 'leap result')
      await page.click('#next')
      await run(page, 7000)
      await fits(page, 'easier retry')
      await visit(page, player, 'Play the keys')
      await fits(page, 'free play')
    })
  })
}
