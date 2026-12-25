import { expect, type Page } from '@playwright/test'
import { changeRounds, chordOn, scaleOf, scaleRounds, triadOf, triadRounds, type Quality } from '../../src/lessons/examples'
import type { KeyProgress } from '../../src/lessons/notes'
import type { Saved } from '../../src/progress'
import { enter, hide, keyboardPlayer, named, saved, touchPlayer, visit, type Player } from './fixtures'
import { caption, inBoth, inEnglish, run, targetsAreClear, test } from './visit'

test.describe.configure({ mode: 'parallel' })

const games = { 'Scales': 'scales', 'Major or minor': 'chords', 'Build the chord': 'build', 'Chord changes': 'changes' } as const
type Game = keyof typeof games
const names = Object.keys(games) as Game[]
const onward = { 'Scales': 'Major or minor', 'Major or minor': 'Build the chord', 'Build the chord': 'Chord changes', 'Chord changes': 'Mix' }
const answered = (id: string, correct = true) => ({ id, correct, independent: true, guided: false })
const start = { used: [], trials: [], mastered: false, taught: 2 }
const pools = { scales: scaleRounds, triads: [...triadRounds[1], ...triadRounds[2]], changes: Object.values(changeRounds).flat() }
const poolOf = (game: Game) => game === 'Scales' ? Object.values(scaleRounds).flatMap(({ major, minor }) => [...major, ...minor]) : game === 'Chord changes' ? pools.changes : pools.triads

// A save whose next round is this one: it is the only one of its step that was not used.
function only(game: Game, id: string, trials: KeyProgress['trials'] = []): Saved {
  const first = id.split('-')[1]
  const others = poolOf(game).filter(round => round !== id)
  // The latest round had another first note, because two rounds in a row never share it.
  const used = [...others.filter(round => round.split('-')[1] === first), ...others.filter(round => round.split('-')[1] !== first)]
  return { [games[game]]: { ...start, used, trials } }
}
// Answers that lead to step 3 of Chord changes, or to step 2 of the two others.
const up = (id: string, n: number) => Array.from({ length: n }, (_, i) => answered(`${id}/${i + 50}`))

async function garden(page: Page, player: Player, save: Saved = {}) {
  await page.addInitScript(text => {
    if (!localStorage.getItem('sound-garden')) localStorage.setItem('sound-garden', text)
  }, JSON.stringify(save))
  await enter(page, player)
}

const sounds = (page: Page) => page.evaluate(() => window.sounds.length)
const keys = (page: Page) => page.locator('#claviature button')
const letters = ['A', 'W', 'S', 'E', 'D', 'F', 'T', 'G', 'Y', 'H', 'U', 'J', 'K']
const round = async (page: Page, game: Game) =>
  (await saved(page))[games[game]]!.used.at(-1)!.split('/')[0]!.split('-').slice(1).map(Number) as [number, ...number[]]
const kindOf = ([first, ...rest]: readonly number[]): Quality => rest.includes(first! + 4) ? 'major' : 'minor'
const count = (page: Page) => page.locator('#count')
const progress = (page: Page) => page.locator('#progress')

// Runs until the round asks its question.
const asked = async (page: Page) => {
  await expect.poll(async () => {
    await run(page, 250)
    return page.locator('#settle').isVisible()
  }, { intervals: [5] }).toBe(true)
  await expect.poll(async () => {
    await run(page, 250)
    return await page.locator('#several:visible button:enabled').count() + await page.locator('#names button:enabled').count() + await keys(page).and(page.locator(':enabled')).count()
  }, { intervals: [5] }).toBeGreaterThan(0)
}

async function press(page: Page, player: Player, at: number) {
  if (player === touchPlayer) await keys(page).nth(at).tap()
  else await page.keyboard.press('Key' + letters[at])
}
async function choose(page: Page, player: Player, quality: Quality) {
  if (player === touchPlayer) await page.locator('#names').getByRole('button', { name: quality === 'major' ? 'Major' : 'Minor' }).tap()
  else await page.keyboard.press(quality === 'major' ? '1' : '2')
}
async function step(page: Page, player: Player, chord: number) {
  if (player === touchPlayer) await page.locator(`#chords [value="${chord}"]`).tap()
  else await page.keyboard.press(String(chord))
}

// Answers the open round. A wrong answer has one wrong note, name or chord.
async function answer(page: Page, player: Player, game: Game, right = true) {
  const [first, ...rest] = await round(page, game)
  const quality = kindOf([first, ...rest])
  const wrong = quality === 'major' ? 'minor' : 'major'
  const send = () => player.press(page.locator('#settle'))
  if (game === 'Major or minor') await choose(page, player, right ? quality : wrong)
  if (game === 'Scales') {
    await choose(page, player, quality)
    await send()
    for (const pitch of [first, ...right ? rest : scaleOf(first, wrong).slice(1)]) await press(page, player, pitch - first)
  }
  if (game === 'Build the chord') for (const pitch of (right ? rest : triadOf(first, wrong).slice(1)).reverse()) await press(page, player, pitch - first)
  if (game === 'Chord changes') for (const [i, chord] of rest.entries()) await step(page, player, right || i ? chord : [1, 4, 5].find(other => other !== chord)!)
  await send()
}
const finished = (page: Page) => run(page, 30_000)

for (const player of [touchPlayer, keyboardPlayer]) {
  test.describe(player.name, () => {
    test.use(player.use)

    for (const game of names) test(`${game} works from the map to the result, after a right answer and after a miss`, async ({ page }) => {
      const id = { 'Scales': 'scale-61-63-64-66-68-69-71-73', 'Major or minor': 'chord-61-64-68', 'Build the chord': 'chord-61-64-68', 'Chord changes': 'changes-61-4-5' }[game]
      await garden(page, player, only(game, id, game === 'Scales' || game === 'Chord changes' ? [] : up('chord-60-64-67', 2)))
      await visit(page, player, game)
      await asked(page)
      expect(await round(page, game)).toEqual(id.split('-').slice(1).map(Number))
      // The given first note is the only mark.
      await expect(page.locator('#claviature .given')).toHaveCount(1)
      await expect(keys(page).first()).toHaveAttribute('aria-label', 'Black key 1, first note')
      await expect(page.locator('#claviature b').filter({ hasText: /./ })).toHaveCount(0)
      const before = await sounds(page)
      await answer(page, player, game)
      await finished(page)
      // The keys and chords of the player, then both versions. Scales adds three steps in two versions over the first note.
      const plays = { 'Scales': 8 + 16 + 12, 'Major or minor': 12, 'Build the chord': 2 + 12, 'Chord changes': 6 + 12 }[game]
      expect(await sounds(page) - before).toBe(plays)
      await expect(page.locator('#verdict')).toHaveText('Right')
      await expect(caption(page)).toHaveText({
        'Scales': 'This was C♯ minor: your name and all eight notes were right.', 'Major or minor': 'This was C♯ minor: C♯, E and G♯.',
        'Build the chord': 'This was C♯ minor: C♯, E and G♯.',
        'Chord changes': 'The chords were G♭ and A♭, on steps 4 and 5. Step 1 feels like home, the place where the music comes to rest.',
      }[game])
      await expect(page.locator('#key-legend')).toHaveText(/What you heard\s*Your answer/)
      await expect(page.locator('#onward')).toHaveText(onward[game])
      await expect(page.locator('#next')).toHaveText('Next round')
      await player.press(page.locator('#next'))

      // A miss plays and shows both versions.
      await asked(page)
      const [first, ...rest] = await round(page, game)
      const sounded = await sounds(page)
      await answer(page, player, game, false)
      await finished(page)
      expect(await sounds(page) - sounded).toBe(plays)
      await expect(page.locator('#verdict')).toHaveText('Not quite')
      const chords = game === 'Chord changes' ? [chordOn(first, rest[0]!)] : [[first, ...rest]]
      for (const pitch of chords[0]!) await expect(keys(page).nth(pitch - first)).toHaveAttribute('aria-label', /^[A-G][♯♭]?( or [A-G]♭)?, .*heard/)
      expect(await page.locator('#claviature [aria-label*="your key"]').count()).toBeGreaterThanOrEqual(3)
      const labels = await keys(page).evaluateAll(all => all.map(key => key.getAttribute('aria-label')!))
      expect(labels.filter(label => label.includes('your key') && !label.includes('heard')).length).toBeGreaterThan(0)
      await expect(caption(page)).toHaveText({
        'Scales': /your name was right, but your steps 3, 6 and 7 differed: step 3 was .+ instead of .+\.$/,
        'Major or minor': /, but you chose (major|minor), where the middle note is one key (higher|lower): .+\.$/,
        'Build the chord': /, but you played .+ instead of .+\.$/, 'Chord changes': /Your chord 1 was .+ \(step \d\), not .+ \(step \d\)\. Step 1 feels like home/,
      }[game])
      await expect(page.locator('#next')).toHaveText('Easier retry')
      const text = (await count(page).textContent())!
      await player.press(page.locator('#next'))
      await asked(page)
      await finished(page)
      await expect(page.locator('#next')).toBeHidden()
      // The easier retry of a first round: three notes, a chord that is known, a middle note, one chord.
      if (game === 'Scales') for (const pitch of [first, ...rest.slice(0, 2)]) await press(page, player, pitch - first)
      if (game === 'Major or minor') await choose(page, player, kindOf([first, ...rest]))
      if (game === 'Build the chord') await press(page, player, rest[0]! - first)
      if (game === 'Chord changes') for (const chord of (await round(page, game)).slice(rest.length > 2 ? 1 : 2)) await step(page, player, chord)
      await player.press(page.locator('#settle'))
      await finished(page)
      await expect(page.locator('#verdict')).toHaveText('Right')
      await expect(page.locator('#next')).toHaveText(game === 'Scales' ? 'Next part' : 'Next round')
      await expect(count(page)).toContainText('Practice: this round does not count.')
      expect(text).toContain((await count(page).textContent())!.replace('Practice: this round does not count. ', ''))
    })

    test('an unfinished answer can be heard, taken back and cleared, and only the full one can be sent', async ({ page }) => {
      await garden(page, player, only('Build the chord', 'chord-60-64-67'))
      await visit(page, player, 'Build the chord')
      await asked(page)
      await expect(progress(page)).toHaveText('1 of 3 notes')
      await expect(page.locator('#undo')).toBeDisabled()
      for (const [at, text] of [[4, '2 of 3 notes'], [4, '2 of 3 notes'], [0, '2 of 3 notes'], [7, '3 of 3 notes'], [9, '3 of 3 notes']] as const) {
        const before = await sounds(page)
        await press(page, player, at)
        await expect(progress(page)).toHaveText(text)
        // Every press sounds, also one that adds nothing.
        expect(await sounds(page)).toBe(before + 1)
        await expect(page.locator('#settle')).toBeEnabled({ enabled: text.startsWith('3') })
      }
      await player.press(page.locator('#undo'))
      await expect(progress(page)).toHaveText('2 of 3 notes')
      await expect(page.locator('#settle')).toBeDisabled()
      const before = await sounds(page)
      await player.press(page.locator('#recite'))
      await run(page, 1500)
      expect(await sounds(page)).toBe(before + 2)
      await player.press(page.locator('#clear'))
      await expect(progress(page)).toHaveText('1 of 3 notes')
      await expect(page.locator('#clear')).toBeDisabled()
      expect((await saved(page)).build!.trials).toEqual([])

      await player.press(named(page, 'Map'))
      await page.keyboard.press('Escape')
      await visit(page, player, 'Chord changes')
      await asked(page)
      await expect(progress(page)).toHaveText('0 of 2 chords')
      await step(page, player, 4)
      await expect(progress(page)).toHaveText('1 of 2 chords: 4')
      await step(page, player, 4)
      await expect(progress(page)).toHaveText('2 of 2 chords: 4, 4')
      await expect(page.locator('#settle')).toBeEnabled()
      await player.press(page.locator('#undo'))
      await expect(progress(page)).toHaveText('1 of 2 chords: 4')
      await expect(page.locator('#settle')).toBeDisabled()
    })

    test('Change the middle note plays both chords, moves only that note and leaves the count alone', async ({ page }) => {
      await garden(page, player, only('Build the chord', 'chord-65-69-72'))
      await visit(page, player, 'Build the chord')
      await asked(page)
      await expect(page.locator('#middle')).toBeHidden()
      await answer(page, player, 'Build the chord')
      await finished(page)
      const [text, before] = [await count(page).textContent(), await saved(page)]
      const heard = () => page.locator('#claviature [aria-label*="heard"]').evaluateAll(all => all.map(key => key.getAttribute('aria-label')!.split(',')[0]))
      expect(await heard()).toEqual(['F', 'A', 'C'])
      for (const [middle, told] of [['A♭', 'Now it is minor: the middle note moved one key down, from A to A♭. F and C stay.'],
        ['A', 'Now it is major: the middle note moved one key up, from A♭ to A. F and C stay.']] as const) {
        const sounded = await sounds(page)
        await player.press(page.locator('#middle'))
        await run(page, 3000)
        expect(await sounds(page) - sounded).toBe(6)
        await expect(caption(page)).toHaveText(told)
        expect(await heard()).toEqual(['F', middle, 'C'])
      }
      await expect(count(page)).toHaveText(text!)
      expect(await saved(page)).toEqual(before)
      await player.press(page.locator('#next'))
      await expect(page.locator('#middle')).toBeHidden()
    })
  })
}

test('a chord or scale of the other kind has the names of its own scale beside D♭ major', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await garden(page, keyboardPlayer, only('Build the chord', 'chord-61-65-68', up('chord-60-64-67', 2)))
  const shown = () => page.locator('#claviature b').evaluateAll(all => all.map(name => name.textContent).filter(Boolean))
  await visit(page, keyboardPlayer, 'Build the chord')
  await asked(page)
  await answer(page, keyboardPlayer, 'Build the chord', false)
  await finished(page)
  await expect(caption(page)).toHaveText('This was D♭ major: D♭, F and A♭, but you played E instead of F. Minor is written C♯, E and G♯.')
  expect(await shown()).toEqual(['C♯ D♭', 'E', 'F', 'G♯ A♭'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  for (const [names, told] of [
    [['C♯', 'E', 'G♯'], 'Now it is minor: the middle note moved one key down, from F to E. D♭ and A♭ stay, now written C♯ and G♯.'],
    [['D♭', 'F', 'A♭'], 'Now it is major: the middle note moved one key up, from E to F. C♯ and G♯ stay, now written D♭ and A♭.'],
  ] as const) {
    await page.click('#middle')
    await run(page, 3000)
    await expect(caption(page)).toHaveText(told)
    expect(await shown()).toEqual(names)
  }
})

test('Scales counts no short scale and says that it is a warm-up', async ({ page }) => {
  await garden(page, keyboardPlayer)
  await visit(page, keyboardPlayer, 'Scales')
  await expect(caption(page)).toHaveText('Warm-up without a score: the first three notes of a scale.')
  for (const [length, next] of [[3, 'five'], [5, 'eight']] as const) {
    await asked(page)
    expect(await round(page, 'Scales')).toHaveLength(length)
    const notes = await round(page, 'Scales')
    await choose(page, keyboardPlayer, kindOf(notes))
    await page.click('#settle')
    for (const pitch of notes) await press(page, keyboardPlayer, pitch - notes[0])
    await page.click('#settle')
    await finished(page)
    await expect(count(page)).toHaveText(`Warm-up: this round does not count. Scales of ${next} notes are open now. 0 right so far. 3 more needed, 4 rounds left in this set.`)
    if (length === 3) {
      await page.reload()
      await page.click('#listen')
      await expect.poll(async () => {
        await run(page, 50)
        return page.locator('#wake').isVisible()
      }, { intervals: [10] }).toBe(true)
      await visit(page, keyboardPlayer, 'Scales')
    } else await page.click('#next')
  }
  await asked(page)
  expect(await round(page, 'Scales')).toHaveLength(8)
})

// Everything on the page and everything a screen reader gets, from the map to the question.
async function views(page: Page, game: Game, id: string, trials: KeyProgress['trials']) {
  await garden(page, keyboardPlayer, only(game, id, trials))
  await page.evaluate(() => {
    const spoken: string[] = []
    Object.assign(window, { spoken })
    new MutationObserver(() => spoken.push(document.querySelector('#caption')!.textContent!)).observe(document.querySelector('#caption')!, { childList: true, characterData: true, subtree: true })
  })
  await visit(page, keyboardPlayer, game)
  expect((await round(page, game)).join('-')).toBe(id.split('-').slice(1).join('-'))
  const all: string[] = []
  const look = async () => { all.push(await page.evaluate(() => document.documentElement.outerHTML), await page.locator('body').ariaSnapshot()) }
  for (let ms = 0; ms < 9000; ms += 250) {
    all.push(await page.evaluate(() => document.documentElement.outerHTML))
    await run(page, 250)
  }
  await expect(page.locator('#settle')).toBeVisible()
  await look()
  if (game === 'Scales') {
    // The same name is right for one of the two rounds.
    await page.keyboard.press('1')
    await page.click('#settle')
    await expect(caption(page)).toHaveText('Now play the same eight notes in order. The first key is marked.')
    await expect(page.locator('#verdict')).toBeHidden()
    await look()
    for (const letter of ['KeyA', 'KeyS', 'KeyD']) await page.keyboard.press(letter)
    await look()
  }
  return [...all, ...await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken)]
}

for (const [game, one, two, trials] of [
  ['Scales', 'scale-63-65-67-68-70-72-74-75', 'scale-63-65-66-68-70-71-73-75', []],
  ['Major or minor', 'chord-60-64-67', 'chord-60-63-67', []],
  ['Major or minor', 'chord-63-67-70', 'chord-63-66-70', up('chord-60-64-67', 2)],
  ['Build the chord', 'chord-63-67-70', 'chord-63-66-70', up('chord-60-64-67', 2)],
  ['Chord changes', 'changes-66-1-4-1-5', 'changes-66-5-4-5-1', up('changes-60-1-4', 4)],
] as const) test(`${game}: two rounds that differ only in the answer look the same before it, ${one}`, async ({ browser }) => {
  const [first, second] = await Promise.all([one, two].map(async id => {
    const page = await browser.newPage(keyboardPlayer.use as object)
    await inEnglish(page)
    const all = await views(page, game, id, [...trials])
    await page.close()
    return all
  })) as [string[], string[]]
  expect(first.length).toBeGreaterThan(38)
  expect(second).toHaveLength(first.length)
  for (const [i, view] of first.entries()) expect(second[i], `view ${i}`).toBe(view)
})

for (const game of names) {
  test(`Again, Slower and Play with me leave the count of ${game} alone`, async ({ page }) => {
    const id = { 'Scales': 'scale-60-62-64-65-67-69-71-72', 'Major or minor': 'chord-60-64-67', 'Build the chord': 'chord-60-64-67', 'Chord changes': 'changes-60-1-4' }[game]
    await garden(page, keyboardPlayer, { [games[game]]: { ...start, trials: [answered(id + '/9')] } })
    for (const help of ['#again', '#slow', '#assist']) {
      await visit(page, keyboardPlayer, game)
      await asked(page)
      await page.click(help)
      await finished(page)
      if (help !== '#assist') {
        await answer(page, keyboardPlayer, game)
        await run(page, 60_000)
        await expect(page.locator('#verdict')).toHaveText('Right')
      }
      await expect(count(page)).toContainText('Practice: this round does not count. 1 right so far.')
      if (help === '#slow') {
        await visit(page, keyboardPlayer, game)
        await page.click('#slow')
      }
    }
    await page.click('#map-open')
    await expect(page.locator(`[data-activity="${game}"] .progress`)).toHaveText(`1 right in this set, ${game === 'Scales' ? '3 of 4' : '5 of 6'} needed`)
  })

  test(`pause, mute, the map and a tab switch stop ${game}, and a heard round without an answer is replaced`, async ({ page }) => {
    await garden(page, keyboardPlayer, { [games[game]]: start })
    await visit(page, keyboardPlayer, game)
    for (const [what, stop, back] of [
      ['pause', () => page.click('#pause-toggle'), () => page.click('#pause-toggle')],
      ['map', () => page.click('#map-open'), async () => {
        // As in every level an open question waits behind the map. Choosing the game again replaces it.
        const id = (await saved(page))[games[game]]!.used.at(-1)
        const left = page.locator(game === 'Major or minor' ? '#names [aria-pressed=true]' : '#progress')
        const text = await left.textContent()
        await page.locator('#map').getByRole('button', { name: 'Close' }).click()
        await run(page, 1000)
        await expect(left).toHaveText(text!)
        expect((await saved(page))[games[game]]!.used.at(-1)).toBe(id)
        await visit(page, keyboardPlayer, game)
      }],
      ['tab', () => hide(page, true), async () => {
        await hide(page, false)
        await page.click('#pause-toggle')
      }],
      ['mute', () => page.click('#mute'), async () => {
        await page.click('#mute')
        // The chirp comes first after a mute.
        await page.click('#map-open')
        await named(page, 'Start ' + game).click()
        await expect.poll(async () => {
          await run(page, 50)
          return page.locator('#instruction').isVisible()
        }, { intervals: [10] }).toBe(true)
        await page.locator('#start').click()
      }],
    ] as const) {
      await asked(page)
      const before = await round(page, game)
      const id = (await saved(page))[games[game]]!.used.at(-1)
      // Part of an answer is there.
      if (game === 'Scales' || game === 'Major or minor') await choose(page, keyboardPlayer, 'major')
      if (game === 'Scales') await page.click('#settle')
      if (game === 'Scales' || game === 'Build the chord') await press(page, keyboardPlayer, kindOf(before) === 'major' ? 4 : 3)
      if (game === 'Chord changes') await step(page, keyboardPlayer, 4)
      if (game !== 'Major or minor') await expect(progress(page)).toHaveText(/^[12] of/)
      await run(page, 200)
      await stop()
      const silent = await sounds(page)
      await run(page, 5000)
      expect(await sounds(page)).toBe(silent)
      await back()
      await expect.poll(async () => {
        await run(page, 50)
        return (await saved(page))[games[game]]!.used.at(-1)
      }, { intervals: [10], message: what }).not.toBe(id)
      await asked(page)
      if (game === 'Scales' || game === 'Major or minor') await expect(page.locator('#names [aria-pressed=true]')).toHaveCount(0)
      else await expect(progress(page)).toHaveText(game === 'Build the chord' ? '1 of 3 notes' : '0 of 2 chords')
    }
    expect((await saved(page))[games[game]]!.trials).toEqual([])
  })
}

test('the garden and all four games start without an account, a sign-in or a permission request', async ({ page }) => {
  await page.addInitScript(() => {
    const asked: string[] = []
    Object.assign(window, { asked })
    const watch = (owner: object | undefined, name: string) => {
      if (owner && name in owner) Object.assign(owner, { [name]: () => { asked.push(name); return Promise.reject(new Error(name)) } })
    }
    watch(navigator.mediaDevices, 'getUserMedia')
    watch(navigator.mediaDevices, 'getDisplayMedia')
    watch(navigator, 'requestMIDIAccess')
    watch(Notification, 'requestPermission')
    watch(navigator.geolocation, 'getCurrentPosition')
  })
  const hosts = new Set<string>()
  page.on('request', request => { if (!/^(data|blob):/.test(request.url())) hosts.add(new URL(request.url()).host) })
  await garden(page, keyboardPlayer)
  const own = new URL(page.url()).host
  for (const game of names) {
    await visit(page, keyboardPlayer, game)
    await asked(page)
    await expect(page.locator('input[type=password], input[type=email], form[action]')).toHaveCount(0)
    await expect(page.getByText(/sign in|log in|account/i).filter({ visible: true })).toHaveCount(0)
  }
  expect(await page.evaluate(() => (window as unknown as { asked: string[] }).asked)).toEqual([])
  expect([...hosts]).toEqual([own])
})

for (const [width, height] of [[360, 800], [844, 390], [820, 1180], [1280, 800], [667, 375]] as const) {
  test(`every text, key and button of the four games stays apart and on screen at ${width}x${height}`, async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: width !== 1280 })
    await inEnglish(page)
    const player = { ...touchPlayer, press: (target: Parameters<Player['press']>[0]) => target.click() }
    // The longest results: a set that has just ended with a miss that also leads a step down.
    const ended = (id: string, size: number) => [...up(id, size - 3).map(trial => ({ ...trial, correct: false })), ...up(id, 2)]
    const four = [...up('changes-60-1-4', 4), answered('changes-60-1-4/80')]
    await garden(page, player, {
      ...only('Scales', 'scale-68-70-71-73-75-76-78-80', ended('scale-60-62-64-65-67-69-71-72', 4)),
      ...only('Major or minor', 'chord-68-71-75', ended('chord-60-64-67', 6)), ...only('Build the chord', 'chord-68-71-75', ended('chord-60-64-67', 6)),
      ...only('Chord changes', 'changes-70-4-1-4-5', four),
    })
    const apart = (state: string) => inBoth(page, language => apartIn(`${state} in ${language}`))
    const apartIn = async (state: string) => {
      await page.evaluate(() => scrollTo(0, 0))
      const boxes = await page.locator('header, .bubble, #piano:visible').evaluateAll(all => all.map(node => {
        const { left, right, top, bottom } = node.getBoundingClientRect()
        return { name: node.id || node.className || node.tagName, left, right, top, bottom }
      }))
      expect(boxes, state).toHaveLength(3)
      for (const [i, a] of boxes.entries()) {
        expect(a.left, `${state} ${a.name}`).toBeGreaterThanOrEqual(0)
        expect(a.right, `${state} ${a.name}`).toBeLessThanOrEqual(width)
        for (const b of boxes.slice(i + 1)) expect(Math.max(a.top - b.bottom, b.top - a.bottom), `${state}: ${a.name} and ${b.name}`).toBeGreaterThanOrEqual(0)
      }
      // No text is wider than its button.
      const cut = await page.locator('.bubble button:visible, #piano button:visible:not(#claviature button)').evaluateAll(all =>
        all.filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.textContent!.trim()))
      expect(cut, state).toEqual([])
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), state).toBe(true)
      for (const button of await page.locator('.bubble button:visible, #piano button:visible:not(#claviature button)').all()) {
        await button.scrollIntoViewIfNeeded()
        await expect(button).toBeInViewport({ ratio: .98 })
        const { width, height } = (await button.boundingBox())!
        expect(Math.min(width, height), state).toBeGreaterThanOrEqual(43.9)
      }
      await page.evaluate(() => scrollTo(0, 0))
    }
    for (const game of names) {
      await visit(page, player, game)
      await asked(page)
      await apart(`${game} question`)
      const whites = await page.locator('#claviature .white').evaluateAll(all => all.map(node => node.getBoundingClientRect().width))
      expect(Math.min(...whites)).toBeGreaterThanOrEqual(game === 'Chord changes' ? 30 : 36)
      if (game === 'Scales') {
        await page.keyboard.press('1')
        await page.click('#settle')
        await apart('Scales building')
        for (const at of [0, 1, 4, 5, 7, 9, 11, 12]) await keys(page).nth(at).tap()
        await page.click('#settle')
      } else if (game === 'Chord changes') {
        for (const chord of [1, 5, 1, 4]) await step(page, player, chord)
        await apart('Chord changes answer')
        await page.click('#settle')
      } else await answer(page, player, game, false)
      await finished(page)
      await expect(page.locator('#verdict')).toHaveText('Not quite')
      if (game !== 'Scales') await expect(count(page)).toContainText('goes back to step')
      await apart(`${game} result`)
      if (height > 380) await targetsAreClear(page)
    }
    await page.close()
  })
}

for (const [width, height] of [[844, 390], [667, 375]] as const) for (const game of ['Major or minor', 'Build the chord'] as const) {
  test(`the marks and both names of a shared key fit in it after a miss in ${game} at ${width}x${height}`, async ({ browser }) => {
    for (const id of ['chord-61-65-68', 'chord-68-71-75']) {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true })
      await inEnglish(page)
      await garden(page, touchPlayer, only(game, id, up('chord-60-64-67', 2)))
      await visit(page, touchPlayer, game)
      await asked(page)
      expect(await round(page, game)).toEqual(id.split('-').slice(1).map(Number))
      // The wrong answer is the chord of the other kind.
      await answer(page, touchPlayer, game, false)
      await finished(page)
      await expect(page.locator('#verdict')).toHaveText('Not quite')
      const { legend, marked } = await page.evaluate(() => {
        const box = (node: Element) => {
          const { left, right, top, bottom } = node.getBoundingClientRect()
          return { left, right, top, bottom }
        }
        return {
          legend: box(document.querySelector('#key-legend')!),
          marked: [...document.querySelectorAll('#claviature button:has(.marks i)')].map(key => ({
            name: key.querySelector('b')!.textContent!, key: box(key), text: box(key.querySelector('b')!), marks: [...key.querySelectorAll('.marks i')].map(box),
          })),
        }
      })
      expect(marked.map(({ name, marks }) => [name.split(' ').length, marks.length]), id).toEqual([[2, 2], [1, 1], [1, 1], [2, 2]])
      type Box = typeof legend
      const inside = (a: Box, b: Box) => a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom
      const apart = (a: Box, b: Box) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top
      for (const { name, key, text, marks } of marked) {
        expect(inside(text, key), `${id}: the name ${name} is in its key`).toBe(true)
        for (const [i, mark] of marks.entries()) {
          expect(inside(mark, key), `${id}: mark ${i + 1} of ${name} is in its key`).toBe(true)
          for (const other of [legend, text, ...marks.slice(i + 1)]) expect(apart(mark, other), `${id}: mark ${i + 1} of ${name} stands alone`).toBe(true)
        }
      }
      await page.close()
    }
  })
}
