import { expect, type Page } from '@playwright/test'
import { ownChords } from '../../src/lessons/band'
import { phraseRounds, readPhrase } from '../../src/lessons/examples'
import { boxesOf, tunes, wholeTune, type Learned } from '../../src/lessons/songbook'
import type { Saved } from '../../src/progress'
import type { TuneNote } from '../../src/scoring'
import { en } from '../../src/texts/en'
import { calibrate, enter, go, hide, keyboardPlayer, leaveTiming, named, players, saved, touchPlayer, visit, type Player } from './fixtures'
import { caption, inBoth, inEnglish, run, test } from './visit'

test.describe.configure({ mode: 'parallel' })

const beat = 750
const letters = ['A', 'W', 'S', 'E', 'D', 'F', 'T', 'G', 'Y', 'H', 'U', 'J', 'K', 'O', 'L']
const [twinkle, mary] = tunes as [typeof tunes[number], typeof tunes[number]]
const ear = { used: ['known-60', 'known-60/2'], trials: [], mastered: false, taught: 2 }
const learned = (phrases: number): Learned => ({ phrases: Object.fromEntries(Array.from({ length: phrases }, (_, i) => [i, 'timed' as const])), whole: 'timed' })
const verdict = (page: Page) => page.locator('#verdict')
const count = (page: Page) => page.locator('#count')
const card = (page: Page, name: string) => page.locator(`#cards [data-activity="${name}"] .progress`)
const sounds = (page: Page) => page.evaluate(() => window.sounds.length)
const wrong = (note: TuneNote) => ({ ...note, pitch: note.pitch === 60 ? 61 : 60 })

async function garden(page: Page, player: Player, save: Saved = {}, timing = true) {
  await page.addInitScript(text => {
    if (!localStorage.getItem('sound-garden')) localStorage.setItem('sound-garden', text)
  }, JSON.stringify({ ear, ...save }))
  await enter(page, player)
  if (!timing) return
  // Two checks in a row confirm the timing where the first one does not.
  await calibrate(page, player)
  await leaveTiming(page, player)
}

// Plays these notes with fingers or letters. The first step comes `from` ms after now.
async function keys(page: Page, player: Player, notes: readonly TuneNote[], from = 50 + 4 * beat) {
  const touch = player === touchPlayer ? await page.context().newCDPSession(page) : undefined
  const events = notes.flatMap(({ pitch, at, length }, id) => [
    { time: from + at * beat, pitch, id, down: true }, { time: from + (at + length) * beat - 25, pitch, id, down: false },
  ]).sort((a, b) => a.time - b.time)
  const spots = touch && await page.locator('#claviature button').evaluateAll(all => all.map(key => {
    const { left, width, top, height } = key.getBoundingClientRect()
    return { x: left + width / 2, y: top + height * (key.classList.contains('white') ? .85 : .3) }
  }))
  let now = 0
  for (const { time, pitch, down } of events) {
    if (time > now) await run(page, time - now)
    now = Math.max(now, time)
    const key = pitch - 60
    if (touch) await touch.send('Input.dispatchTouchEvent', { type: down ? 'touchStart' : 'touchEnd', touchPoints: down ? [spots![key]!] : [] })
    else await page.keyboard[down ? 'down' : 'up']('Key' + letters[key])
  }
}
// Starts a take, plays the notes and waits for its end.
async function take(page: Page, player: Player, notes: readonly TuneNote[], beats: number) {
  await player.press(page.locator('#take'))
  await keys(page, player, notes)
  await run(page, (beats - Math.max(...notes.map(({ at, length }) => at + length)) + 1) * beat)
}
const phrase = async (page: Page) => readPhrase((await saved(page)).ear!.used.at(-1)!, 'flute').notes
const pick = (page: Page, player: Player, title: string) => player.press(page.locator('#songs button', { hasText: title }))
const tried = async (page: Page, beats = 8) => {
  await run(page, beats * beat + 200)
  await expect(caption(page)).toContainText('Try the keys as long as you like.')
}
async function inMap(page: Page, player: Player, name: string, text: string) {
  await player.press(named(page, 'Map'))
  await expect(card(page, name)).toHaveText(text)
  await player.press(page.locator('#map').getByRole('button', { name: 'Close' }))
}

for (const player of players) {
  test.describe(player.name, () => {
    test.use(player.use)

    test('plays Tune by ear and a phrase of the Songbook from the map to a result', async ({ page }) => {
      await garden(page, player)
      await visit(page, player, 'Tune by ear')
      await tried(page)
      await take(page, player, await phrase(page), 8)
      await expect(verdict(page)).toHaveText('Right')
      await run(page, 18 * beat)
      await expect(caption(page)).toHaveText('Every note was right and in time.')
      await expect(count(page)).toHaveText('1 right so far. 1 more needed, 2 rounds left in this set.')
      await inMap(page, player, 'Tune by ear', '1 right in this set, 2 of 3 needed')
      await run(page, 100)

      await go(page, player, page.locator('#onward'), 'Songbook')
      await expect(page.locator('#songs button')).toHaveCount(5)
      await pick(page, player, en.tunes.twinkle)
      await pick(page, player, 'Phrase 1')
      await tried(page)
      await take(page, player, twinkle.phrases[0]!, 8)
      await expect(verdict(page)).toHaveText('Right')
      await expect(count(page)).toHaveText('1 of 3 phrases learned. 0 of 5 tunes learned.')
      // The way on is the main button, beside a new try.
      await expect(page.locator('main button.leaf:visible')).toHaveText(['Phrase 2'])
      await expect(page.locator('#retry')).toHaveText('Try again')
      await player.press(page.locator('#contents'))
      await expect(page.locator('#songs button').first()).toContainText('Phrases: 1 of 3')
    })

    test('plays Add the chords and Lead the band from the map to a result', async ({ page }) => {
      await garden(page, player, { songbook: { mary: learned(4) } })
      await visit(page, player, 'Add the chords')
      await pick(page, player, en.tunes.mary)
      await expect(page.locator('#boxes button')).toHaveCount(8)
      await expect(page.locator('#check')).toBeDisabled()
      const steps = ownChords(mary)
      for (const step of steps) {
        if (player === touchPlayer) await page.locator(`#steps-choice [value="${step}"]`).tap()
        else await page.keyboard.press(String(step))
      }
      await player.press(page.locator('#check'))
      await expect(verdict(page)).toHaveText('Right')
      await expect(page.locator('#boxes .fits')).toHaveCount(8)
      await expect(count(page)).toHaveText('1 of 5 tunes with chords.')
      await inMap(page, player, 'Add the chords', '1 of 5 tunes with chords')

      await go(page, player, page.locator('#onward'), 'Lead the band')
      await pick(page, player, en.tunes.mary)
      const { notes, beats } = wholeTune(mary)
      // The take can start before the tune was heard to its end.
      await take(page, player, notes, beats)
      await expect(verdict(page)).toHaveText('Right')
      await expect(count(page)).toHaveText('1 of 5 tunes with the band.')
      await expect(page.locator('#replay-take')).toHaveText('Replay')
      await expect(page.locator('#onward')).toHaveText('Mix')
      await expect(named(page, 'All tunes')).toHaveCount(1)
      await inMap(page, player, 'Lead the band', '1 of 5 tunes with the band')
      expect((await saved(page)).band).toEqual({ mary: 'timed' })
    })
  })
}

test.describe('on a narrow phone', () => {
  test.use(touchPlayer.use)

  test('two phrases from the same key show the same page before the take ends', async ({ browser }) => {
    const pages: string[][] = []
    for (const id of ['climb-60', 'arch-60']) {
      const page = await browser.newPage({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 800 } })
      await inEnglish(page)
      // The open round is the only phrase that was not used. The last one had another starting key.
      const used = [...phraseRounds.filter(other => other !== id && other.endsWith('-60')), ...phraseRounds.filter(other => !other.endsWith('-60'))]
      await garden(page, touchPlayer, { ear: { ...ear, used } })
      await visit(page, touchPlayer, 'Tune by ear')
      expect((await saved(page)).ear!.used.at(-1)).toBe(id)
      const shots: string[] = []
      const look = async () => shots.push(await page.locator('main').evaluate(main => {
        const copy = main.cloneNode(true) as HTMLElement
        for (const node of copy.querySelectorAll('#landscape, script')) node.remove()
        return copy.outerHTML
      }), await page.locator('main').ariaSnapshot())
      for (let i = 0; i < 8; i++) {
        await run(page, beat)
        await look()
      }
      await run(page, 200)
      await look()
      await page.locator('#take').tap()
      for (let i = 0; i < 11; i++) {
        await run(page, beat)
        await look()
      }
      expect(await page.locator('#claviature .given').count()).toBe(1)
      expect(shots.join()).not.toMatch(/twinkle/i)
      pages.push(shots)
      await page.close()
    }
    expect(pages[1]).toEqual(pages[0])
  })

  test('draws a wrong, early, late, missed and extra note with its own shape and in words', async ({ page }) => {
    await garden(page, touchPlayer)
    await visit(page, touchPlayer, 'Songbook')
    await pick(page, touchPlayer, en.tunes.twinkle)
    await pick(page, touchPlayer, 'Whole tune')
    const { notes, beats } = wholeTune(twinkle)
    const short = notes.map(note => ({ ...note, length: .3 }))
    const played = [...short.flatMap((note, i) => i === 1 ? [wrong(note)] : i === 3 ? [{ ...note, at: note.at - .4 }] : i === 5 ? [{ ...note, at: note.at + .4 }] : i === 8 ? [] : [note]),
      { pitch: 74, at: 6.7, length: .2 }].sort((a, b) => a.at - b.at)
    await take(page, touchPlayer, played, beats)
    // 38 of 42 notes are right, so the tune passes and still names every slip.
    await expect(verdict(page)).toHaveText('Right')
    await expect(caption(page)).toContainText('Phrase 1, note 2 was C, but you played C♯ or D♭.')
    await expect(page.locator('#staves li')).toHaveText(['Phrase 1, note 2 was C, but you played C♯ or D♭.', 'Phrase 1, note 4, G, came too early.', 'Phrase 1, note 6, A, came too late.',
      'In phrase 1, you played an extra D after note 7.', 'Phrase 2, note 2, F, was missing.'])
    const picture = page.locator('#staves .staves')
    await expect(picture).toHaveAttribute('aria-label', /^Expected notes: C, C, G.* Phrase 1, note 4, G, came too early\./)
    const looks = await Promise.all(['on time', 'wrong', 'early', 'late', 'missed', 'extra'].map(kind =>
      page.locator(`#staves .stave [data-kind="${kind}"]`).first().evaluate(node => {
        const { backgroundColor, clipPath, borderStyle, borderRadius } = getComputedStyle(node)
        return { color: backgroundColor, shape: [clipPath, borderStyle, borderRadius].join() }
      })))
    expect(new Set(looks.map(({ color }) => color)).size).toBe(6)
    expect(new Set(looks.map(({ shape }) => shape)).size).toBe(6)
    await expect(page.locator('#staves .legend')).toHaveText('The tuneOn timeEarlyLateMissedExtraWrong note')
    // One row for each phrase, and the whole tune fits the width.
    await expect(page.locator('.stave')).toHaveCount(6)
    const wide = await page.locator('#staves').evaluate(panel => {
      const { left, right } = panel.getBoundingClientRect()
      return { left, right, over: panel.scrollWidth - panel.clientWidth,
        inside: [...panel.querySelectorAll('.stave b, .stave i, .stave small')].every(node => node.getBoundingClientRect().left >= left && node.getBoundingClientRect().right <= right) }
    })
    expect(wide.left).toBeGreaterThanOrEqual(0)
    expect(wide.right).toBeLessThanOrEqual(360)
    expect(wide).toMatchObject({ over: 0, inside: true })
    await expect(page.locator('#staves small').first()).toHaveText('C')
  })

  test('without timing judges the notes only and says so until a right take with timing', async ({ page }) => {
    await garden(page, touchPlayer, {}, false)
    await visit(page, touchPlayer, 'Songbook')
    await pick(page, touchPlayer, en.tunes.twinkle)
    await pick(page, touchPlayer, 'Phrase 1')
    await tried(page)
    await page.locator('#take').tap()
    await expect(page.locator('#take')).toHaveText('Done')
    // Slower than the tune and without a beat.
    await keys(page, touchPlayer, twinkle.phrases[0]!.map(note => ({ ...note, at: note.at * 1.4 })), 100)
    await page.locator('#take').tap()
    await expect(verdict(page)).toHaveText('Right')
    await expect(count(page)).toContainText('Notes only: timing was not judged.')
    await expect(page.locator('#staves p')).toHaveText('Notes only. Timing was not judged.')
    await expect(page.locator('#set-timing')).toBeVisible()
    await inMap(page, touchPlayer, 'Songbook', '0 of 5 tunes learned, notes only')
    await page.locator('#contents').tap()
    await expect(page.locator('#songs button').first()).toContainText('Phrases: 1 of 3, notes only')

    await calibrate(page, touchPlayer)
    await leaveTiming(page, touchPlayer)
    await pick(page, touchPlayer, en.tunes.twinkle)
    await pick(page, touchPlayer, 'Phrase 1')
    await tried(page)
    await take(page, touchPlayer, twinkle.phrases[0]!, 8)
    await expect(verdict(page)).toHaveText('Right')
    await expect(count(page)).not.toContainText('Notes only')
    await inMap(page, touchPlayer, 'Songbook', '0 of 5 tunes learned')
    await page.locator('#contents').tap()
    await expect(page.locator('#songs button').first()).toContainText('Phrases: 1 of 3 ')
  })

  test('ends a phrase of Tune by ear with Done when timing is not set up', async ({ page }) => {
    await garden(page, touchPlayer, {}, false)
    await visit(page, touchPlayer, 'Tune by ear')
    await tried(page)
    await page.locator('#take').tap()
    await keys(page, touchPlayer, await phrase(page), 100)
    await page.locator('#take').tap()
    await expect(verdict(page)).toHaveText('Right')
    await run(page, 20 * beat)
    await expect(count(page)).toContainText('Notes only: timing was not judged.')
    await inMap(page, touchPlayer, 'Tune by ear', '1 right in this set, 2 of 3 needed, notes only')
    await page.locator('#set-timing').tap()
    await expect(page.locator('#setup')).toBeVisible()
  })
})

test('the list shows phrases, whole tune, chords and band take of each tune', async ({ page }) => {
  await garden(page, keyboardPlayer, {
    songbook: { twinkle: learned(3), mary: { phrases: { 0: 'notes' } } }, harmony: { twinkle: { chords: ownChords(twinkle) as number[], done: true } }, band: { twinkle: 'notes' },
  }, false)
  await visit(page, keyboardPlayer, 'Songbook')
  const rows = page.locator('#songs button')
  await expect(rows.nth(0)).toHaveText(`${en.tunes.twinkle}Phrases: 3 of 3 Whole tune: yes Chords: yes Band: yes, notes only`)
  await expect(rows.nth(1)).toHaveText(`${en.tunes.mary}Phrases: 1 of 4, notes only Whole tune: not yet Chords: not yet Band: not yet`)
  await inMap(page, keyboardPlayer, 'Songbook', '1 of 5 tunes learned, notes only')
})

test('Add the chords leads to the Songbook while no tune is learned', async ({ page }) => {
  await garden(page, keyboardPlayer, {}, false)
  await visit(page, keyboardPlayer, 'Add the chords')
  await expect(caption(page)).toHaveText('Learn a tune in the Songbook first. Then you can add its chords here.')
  await go(page, keyboardPlayer, page.locator('#next'), 'Songbook')
  await expect(page.locator('#songs button')).toHaveCount(5)
})

// Every ending of an open take, and the way back to it.
const breaks: Record<string, { leave(page: Page): Promise<unknown>, back(page: Page): Promise<unknown> }> = {
  Pause: { leave: page => page.click('#pause-toggle'), back: page => page.click('#pause-toggle') },
  'a tab switch': { leave: page => hide(page, true), async back(page) {
    await hide(page, false)
    await page.click('#pause-toggle')
  } },
  'the map': { leave: page => page.click('#map-open'), back: page => page.locator('#map').getByRole('button', { name: 'Close' }).click() },
  'the garden guide': { leave: page => page.click('#guide'), back: page => page.locator('dialog[open]').getByRole('button', { name: 'Close' }).click() },
  Timing: { leave: page => page.click('#timing'), back: page => named(page, 'Back to garden').click() },
  Mute: { leave: page => page.click('#mute'), async back(page) {
    await page.click('#mute')
    await page.click('#listen')
    await expect.poll(async () => {
      await run(page, 50)
      return page.locator('#onward').isVisible()
    }, { intervals: [10] }).toBe(true)
    await page.click('#onward')
    await page.locator('#start').click()
  } },
}
for (const [name, { leave, back }] of Object.entries(breaks)) {
  test(`${name} stops a band take, which then starts again with a count-in`, async ({ page }) => {
    await garden(page, keyboardPlayer, {}, false)
    await visit(page, keyboardPlayer, 'Lead the band')
    await pick(page, keyboardPlayer, en.tunes.mary)
    await page.click('#take')
    await run(page, 6000)
    await page.keyboard.down('KeyD')
    await run(page, 200)
    await expect(caption(page)).toHaveText('Your turn.')
    await leave(page)
    await page.keyboard.up('KeyD')
    const before = await sounds(page)
    await run(page, 4000)
    expect(await sounds(page)).toBe(before)
    await back(page)
    await expect.poll(async () => {
      await run(page, 25)
      return caption(page).textContent()
    }, { intervals: [10] }).toBe('Count-in: 4')
    const start = await page.evaluate(() => {
      window.sounds = []
      return performance.now()
    })
    await run(page, 3 * beat - 100)
    await expect(caption(page)).toHaveText('Count-in: 2')
    await run(page, 1000)
    await expect(caption(page)).toHaveText('Your turn.')
    // The first knock and the first bass note wait for the first step after the count.
    const heard = await page.evaluate(() => window.sounds)
    expect(Math.min(...heard.filter(({ length }) => length !== 193).map(({ at }) => at)) - start).toBeGreaterThan(3 * beat)
    // Nothing of the old take is left.
    await run(page, 40 * beat)
    await expect(caption(page)).toHaveText('Phrase 1, note 1, E, was missing.')
    await expect(page.locator('#staves [data-kind=wrong], #staves [data-kind=right]')).toHaveCount(0)
  })
}

test('stops a replay in the middle, offers it again, and forgets it after the map', async ({ page }) => {
  await garden(page, keyboardPlayer, {}, false)
  await visit(page, keyboardPlayer, 'Lead the band')
  await pick(page, keyboardPlayer, en.tunes.mary)
  await take(page, keyboardPlayer, wholeTune(mary).notes, 32)
  const replay = page.locator('#replay-take')
  await replay.click()
  await expect(replay).toHaveText('Stop')
  const first = await sounds(page)
  await run(page, 5000)
  expect(await sounds(page)).toBeGreaterThan(first + 10)
  await replay.click()
  await expect(replay).toHaveText('Replay')
  const stopped = await sounds(page)
  await run(page, 5000)
  expect(await sounds(page)).toBe(stopped)
  await replay.click()
  await run(page, 1000)
  expect(await sounds(page)).toBeGreaterThan(stopped)
  await visit(page, keyboardPlayer, 'Lead the band')
  await expect(page.locator('#songs button')).toHaveCount(5)
  await expect(replay).toBeHidden()
  await pick(page, keyboardPlayer, en.tunes.mary)
  await expect(replay).toBeHidden()
  expect(JSON.stringify((await saved(page)).band)).toBe('{"mary":"notes"}')
})

// Everything on screen, without overlap. The footer of a sideways phone lies below the fold.
async function clear(page: Page, where: string, white = false) {
  for (const [width, height] of [[360, 800], [844, 390], [820, 1180]] as const) {
    await page.setViewportSize({ width, height })
    const size = `${where} at ${width}x${height}`
    const { controls, bubble, panel, whites } = await page.evaluate(low => {
      const box = (node: Element) => {
        const { left, right, top, bottom } = node.getBoundingClientRect()
        return { name: node.id || node.textContent!.trim(), left, right, top, bottom }
      }
      const seen = [...document.querySelectorAll('main button')].filter(node => node.checkVisibility() && !node.closest('#claviature, dialog') && !(low && node.closest('footer') && getComputedStyle(node).position !== 'fixed'))
      const panel = ['#piano', '#songs', '#harmony', '#staves'].map(id => document.querySelector(id)!).find(node => node.checkVisibility())!
      return { controls: seen.map(box), bubble: box(document.querySelector('.bubble')!), panel: box(panel),
        whites: [...document.querySelectorAll('#piano:not([hidden]) .white')].filter(node => node.checkVisibility()).map(box) }
    }, height < 500)
    for (const [i, a] of [...controls, ...whites].entries()) {
      expect(Math.min(a.left, a.top), `${a.name}, ${size}`).toBeGreaterThanOrEqual(0)
      expect(a.right, `${a.name}, ${size}`).toBeLessThanOrEqual(width)
      expect(a.bottom, `${a.name}, ${size}`).toBeLessThanOrEqual(height)
      if (i < controls.length) expect(Math.min(a.right - a.left, a.bottom - a.top), `${a.name}, ${size}`).toBeGreaterThanOrEqual(43.9)
      for (const b of [...controls, ...whites].slice(i + 1)) {
        expect(Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom), `${a.name} and ${b.name}, ${size}`).toBeGreaterThan(-.1)
      }
    }
    expect(panel.top - bubble.bottom, `panel, ${size}`).toBeGreaterThanOrEqual(0)
    if (!white) continue
    expect(whites, size).toHaveLength(9)
    for (const { left, right } of whites) expect(right - left, size).toBeGreaterThanOrEqual(36)
  }
}

test('fits the keys and all buttons on small screens', async ({ page }) => {
  await garden(page, keyboardPlayer, { songbook: { twinkle: learned(3) } }, false)
  await visit(page, keyboardPlayer, 'Tune by ear')
  await clear(page, 'listening', true)
  await tried(page)
  await clear(page, 'trying', true)
  await page.click('#take')
  await keys(page, keyboardPlayer, (await phrase(page)).map((note, i) => i ? note : wrong(note)), 100)
  await clear(page, 'taking', true)
  await page.click('#take')
  await run(page, 30 * beat)
  await expect(page.locator('#next')).toHaveText('Easier retry')
  await clear(page, 'result')

  await visit(page, keyboardPlayer, 'Songbook')
  await clear(page, 'tunes')
  await pick(page, keyboardPlayer, en.tunes.twinkle)
  await clear(page, 'phrases')
  await pick(page, keyboardPlayer, 'Whole tune')
  await clear(page, 'whole tune', true)
  await page.click('#take')
  await run(page, 60 * beat)
  await expect(verdict(page)).toHaveText('Not quite')
  await expect(page.locator('main button.leaf:visible')).toHaveText(['Try again'])
  await clear(page, 'result of a whole tune')

  await visit(page, keyboardPlayer, 'Add the chords')
  await pick(page, keyboardPlayer, en.tunes.twinkle)
  await clear(page, 'boxes')
  for (const _ of boxesOf(twinkle)) await page.keyboard.press('5')
  await page.click('#check')
  await clear(page, 'result of the chords')

  await visit(page, keyboardPlayer, 'Lead the band')
  await clear(page, 'tunes of the band')
  await pick(page, keyboardPlayer, en.tunes.twinkle)
  await clear(page, 'band', true)
  await page.click('#take')
  await run(page, 4000)
  await clear(page, 'band take', true)
  await run(page, 60 * beat)
  await clear(page, 'result of the band')
})

// The longest texts of Tune by ear: the first visit names the tune, and the end of a set tells about the next one.
for (const [name, trials] of [['the first visit', undefined], ['the end of a set', [false, false]]] as const) {
  test(`the text stays off the keys and the picture on low screens on ${name}`, async ({ page }) => {
    await garden(page, keyboardPlayer, trials ? { ear: { ...ear, trials: trials.map((correct, i) => ({ id: `climb-${60 + i}`, correct, guided: false, independent: true })) } } : { ear: undefined }, false)
    await visit(page, keyboardPlayer, 'Tune by ear')
    const apart = (panel: string) => inBoth(page, async language => {
      for (const [width, height] of [[360, 800], [667, 375], [740, 360], [780, 360], [844, 390], [820, 1180]] as const) {
        await page.setViewportSize({ width, height })
        const boxes = await page.evaluate(panel => ['.master', '.bubble', panel].map(part => document.querySelector(part)!.getBoundingClientRect().toJSON()), panel)
        const [header, bubble, below] = boxes as [DOMRect, DOMRect, DOMRect]
        expect(bubble.top, `header at ${width}x${height} in ${language}`).toBeGreaterThanOrEqual(header.bottom)
        expect(below.top, `${panel} at ${width}x${height} in ${language}`).toBeGreaterThanOrEqual(bubble.bottom)
        expect(below.bottom, `${panel} at ${width}x${height} in ${language}`).toBeLessThanOrEqual(height)
      }
    })
    await tried(page)
    await apart('#piano')
    await page.click('#take')
    await page.keyboard.press('KeyA')
    await page.keyboard.press('KeyW')
    await page.click('#take')
    await run(page, 30 * beat)
    await expect(page.locator('#next')).toBeVisible()
    await expect(page.locator('#staves .ask button')).toHaveCount(trials ? 0 : 3)
    await apart('#staves')
  })
}
