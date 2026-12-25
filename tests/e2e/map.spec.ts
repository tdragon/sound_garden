import { expect, type Locator, type Page } from '@playwright/test'
import { effectOf, settling } from '../../src/lessons/examples'
import type { Saved } from '../../src/progress'
import type { Schedule } from '../../src/review'
import { go, keyboardPlayer, named, saved } from './fixtures'
import {
  bar, birds, calibrate, caption, clear, enter, listen, open, play, progress as taps, run, space, start, starts, targetsAreClear, toConcert, visit, test,
  inBoth,
} from './visit'

test.describe.configure({ mode: 'parallel' })

const map = (page: Page) => page.locator('#map')
const instruction = (page: Page) => page.locator('#instruction')
const card = (page: Page, id: string) => page.locator(`[data-activity="${id}"]`)
const progress = (page: Page, id: string) => card(page, id).locator('.progress')
const sounds = (page: Page) => page.evaluate(() => window.sounds.length)

const purposes = {
  'Birds': ['Meet the birds', 'Hearing two different voices', 'Not played yet'],
  'Walk': ['Walk with the beetle', 'Feeling a steady beat', 'Not played yet'],
  'Woodpecker': ['Echo the woodpecker', 'Copying a beat with a gap', 'Not played yet'],
  'Concert': ['Concert', 'Hearing parts in a mix', 'Not played yet'],
  'Stage 1': ['Find the bird', 'Telling voices apart (timbre)', '0 right in this set, 5 of 6 needed'],
  'Stage 2': ['Keep the beat', 'Keeping a pulse', '0 right in this set, 3 of 4 needed'],
  'Stage 3': ['Echo the rhythm', 'Rhythm and rests', '0 right in this set, 4 of 5 needed'],
  'Higher or lower': ['Higher or lower', 'Hearing which note is higher', '0 right in this set, 5 of 6 needed'],
  'Order the notes': ['Order the notes', 'Sorting notes by pitch', '0 right in this set, 5 of 6 needed'],
  'Follow the tune': ['Follow the tune', 'Hearing a tune rise, fall or stay', '0 right in this set, 5 of 6 needed'],
  'Named notes': ['Named notes', 'Naming notes on keys and staff', '0 right notes in this set, 8 of 10 needed'],
  'Intervals': ['Intervals', 'Hearing the size of a leap', 'Part 1: 0 right in this set, 5 of 6 needed'],
  'Blend or clash': ['Blend or clash', 'Hearing if two notes fit together', '0 right in this set, 5 of 6 needed'],
  'Slide two tones': ['Slide two tones', 'Hearing two tones move apart', 'Experiment, no score'],
  'Hidden notes': ['Hidden notes', 'Hearing the quiet notes in a note', 'Experiment, no score'],
  'Settle the clash': ['Settle the clash', 'Leading a clash to a calm sound', '0 right in this set, 5 of 6 needed'],
  'Scales': ['Scales', 'Hearing and playing major and minor scales', '0 right in this set, 3 of 4 needed'],
  'Major or minor': ['Major or minor', 'Hearing if a chord is major or minor', '0 right in this set, 5 of 6 needed'],
  'Build the chord': ['Build the chord', 'Finding the notes of a chord by ear', '0 right in this set, 5 of 6 needed'],
  'Chord changes': ['Chord changes', 'Hearing chords leave home and return', '0 right in this set, 5 of 6 needed'],
  'Tune by ear': ['Tune by ear', 'Playing a short phrase you heard', '0 right in this set, 2 of 3 needed'],
  'Songbook': ['Songbook', 'Learning whole tunes', '0 of 5 tunes learned'],
  'Add the chords': ['Add the chords', 'Choosing chords that fit a tune', '0 of 5 tunes with chords'],
  'Lead the band': ['Lead the band', 'Playing a tune with the band', '0 of 5 tunes with the band'],
  'Mix': ['Mix', 'Arranging the parts', 'Free play'],
  'Play the keys': ['Play the keys', 'Playing any note you like', 'Free play'],
} as const
const pitchGames = { 'Higher or lower': 'higher', 'Order the notes': 'order', 'Follow the tune': 'tune' } as const
const chordGames = { 'Scales': 'scales', 'Major or minor': 'chords', 'Build the chord': 'build', 'Chord changes': 'changes' } as const
const levels = ['Find the bird', 'Keep the beat', 'Echo the rhythm', ...Object.keys(pitchGames), 'Named notes', 'Intervals', 'Blend or clash', 'Settle the clash', ...Object.keys(chordGames), 'Tune by ear']
const wholeTunes = ['Songbook', 'Add the chords', 'Lead the band']
const experiments = ['Slide two tones', 'Hidden notes']

const today = new Date(2026, 2, 2, 10)
const dates = (): Schedule => ({ completed: '2026-03-01', due: ['2026-03-02', '2026-03-04', '2026-03-08'], step: 0, missed: false })
// Counted answers of one level, oldest first.
const trials = (id: string, answers: boolean[]) => {
  const all = answers.map((correct, i) => ({ id: `${id}-${i}`, correct, guided: false, independent: true }))
  return { used: all.map(trial => trial.id), trials: all, mastered: false }
}

// Opens the garden with a save. A reload keeps what the visit added to it.
async function garden(page: Page, save: Saved = {}) {
  await page.clock.setFixedTime(today)
  await page.addInitScript(text => {
    if (!localStorage.getItem('sound-garden')) localStorage.setItem('sound-garden', text)
    // The steady tones of an experiment are sounds too.
    const { start } = OscillatorNode.prototype
    OscillatorNode.prototype.start = function(at) {
      window.sounds.push({ at: 0, length: 0 })
      start.call(this, at)
    }
  }, JSON.stringify(save))
  await open(page)
}

async function closeMap(page: Page) {
  await map(page).getByRole('button', { name: 'Close' }).click()
  await expect(map(page)).toBeHidden()
}

// Nothing sounds for this long.
async function silent(page: Page, ms = 5000) {
  const before = await sounds(page)
  await run(page, ms)
  expect(await sounds(page)).toBe(before)
}

async function answer(page: Page, window: 'first' | 'second' = 'first') {
  await run(page, 2400)
  await page.click('#' + window)
  await page.keyboard.press('1')
  await page.click('#choose')
  await run(page, 6000)
}

// Runs the mocked clock until sound that restarts in real time has brought the page here.
const until = (page: Page, target: Locator) => expect.poll(async () => {
  await run(page, 50)
  return target.isVisible()
}, { intervals: [10] }).toBe(true)

test('the map lists 26 cards with a name, a purpose and progress', async ({ page }) => {
  await garden(page)
  await page.click('#map-open')
  await expect(map(page).getByRole('listitem')).toHaveCount(26)
  // In the order of the map, before Review.
  await expect(map(page).getByRole('heading', { level: 3 })).toHaveText(Object.values(purposes).map(([name]) => name))
  for (const [id, [name, trains, state]] of Object.entries(purposes)) {
    await expect(card(page, id).getByRole('heading')).toHaveText(name)
    await expect(card(page, id).locator('p')).toHaveText([trains, state])
    await expect(card(page, id).getByRole('button')).toBeEnabled()
  }
  await expect(card(page, 'Review')).toBeHidden()
})

test('an opening activity counts as played once it ends with an answer or with the guide', async ({ page }) => {
  await garden(page)
  const played = async (states: string[]) => {
    await page.click('#map-open')
    for (const [i, id] of ['Birds', 'Walk', 'Woodpecker', 'Concert'].entries()) {
      await expect(progress(page, id), id).toHaveText(states[i] ? 'Played' : 'Not played yet')
    }
    await closeMap(page)
  }
  await toConcert(page)
  // The concert is open, but has not reached its end.
  await played(['yes', 'yes', 'yes', ''])
  await visit(page, 'Concert')
  await start(page)
  await page.click('#assist')
  await run(page, 17_000)
  await played(['yes', 'yes', 'yes', 'yes'])
  await page.reload()
  await listen(page)
  await played(['yes', 'yes', 'yes', 'yes'])
})

test('the Review card shows while a review is due and goes away after one in this visit', async ({ page }) => {
  await garden(page, { birds: trials('bird', [true, true]), reviews: { 'Stage 1': dates(), 'Stage 2': dates() } })
  await page.click('#map-open')
  await expect(map(page).getByRole('listitem')).toHaveCount(27)
  await expect(card(page, 'Review').locator('p')).toHaveText(['Remembering an earlier level', 'A review is due'])
  await named(page, 'Start Review').click()
  await start(page, 'Review: Find the bird')
  await run(page, 2400)
  await page.click('#first')
  await page.click('#choose')
  await run(page, 3200)
  await expect(page.locator('#verdict')).toHaveText('Right')
  await expect(page.locator('#count')).toHaveText("Review: this does not change the level's count.")
  // Keep the beat is due as well, but a visit offers one review.
  await page.click('#map-open')
  await expect(card(page, 'Review')).toBeHidden()
  await expect(progress(page, 'Stage 1')).toHaveText('2 right in this set, 5 of 6 needed')
  await page.reload()
  await listen(page)
  await page.click('#map-open')
  await expect(card(page, 'Review')).toBeVisible()
  await named(page, 'Start Review').click()
  await expect(instruction(page).getByRole('heading')).toHaveText('Review: Keep the beat')
})

test('every card opens its instruction in silence, and Start begins it', async ({ page }) => {
  await garden(page, { reviews: { 'Stage 1': dates() } })
  const used = async () => {
    const { birds, pulse, rhythm, higher, order, tune, notes, intervals, blend, settle, scales, chords, build, changes, ear } = await saved(page)
    return [birds, pulse, rhythm, higher, order, tune, notes, intervals, blend, settle, scales, chords, build, changes, ear].map(level => level?.used ?? [])
  }
  const first = {
    'Meet the birds': 'Listen to our visitor.', 'Walk with the beetle': 'Can you walk with the beetle?',
    'Echo the woodpecker': 'Listen to the woodpecker.', 'Concert': 'Four steps, then everyone plays.',
    'Find the bird': 'First window', 'Keep the beat': 'Can you walk with the beetle?',
    'Echo the rhythm': 'Listen to the woodpecker.',
    'Higher or lower': 'The left bird sings, then the right.', 'Order the notes': 'The birds sing from left to right.',
    'Follow the tune': 'Listen to the tune.', 'Named notes': 'A starting note, then one note.', 'Intervals': 'One leap up.',
    'Blend or clash': 'Two notes sound together, twice.', 'Slide two tones': 'Move the slider and listen.',
    'Hidden notes': 'Press a hidden note. Then the low note plays again.', 'Settle the clash': 'First an example: a clash…',
    'Scales': 'Warm-up without a score: the first three notes of a scale.', 'Major or minor': 'Three notes, one at a time, then together.',
    'Build the chord': 'Three notes, one at a time, then together.', 'Chord changes': 'This is Home.',
    'Tune by ear': 'Listen to a short phrase.', 'Songbook': 'Pick a tune.', 'Add the chords': 'Learn a tune in the Songbook first. Then you can add its chords here.', 'Lead the band': 'Pick a tune.',
    'Mix': '', 'Play the keys': 'Play any key. It sounds until you let go.', 'Review': 'First window',
  }
  for (const [name, text] of Object.entries(first)) {
    const before = await used()
    await visit(page, name)
    const open = instruction(page)
    await expect(open.getByRole('heading')).toHaveText(name === 'Review' ? 'Review: Find the bird' : name)
    await expect(open.locator('dt')).toHaveText(['You will hear', 'Do this', 'Control', 'Why'])
    for (const line of await open.locator('dd').all()) await expect(line).toHaveText(/^[A-Z].{8,}\.$/)
    const notes = open.locator('#notes')
    if (levels.includes(name)) {
      await expect(notes).toContainText(/(You need|Part 1 needs) \d right (answers|notes|takes) in a set of \d+( rounds)?[.,]/)
      await expect(notes).toContainText('Again, Slower and Play with me turn a round into practice that does not count.')
    }
    if (wholeTunes.includes(name)) {
      await expect(notes).toContainText(/all 5 tunes|each of the 5 tunes/)
      await expect(notes).toContainText('Slower, Play with me and the easier retry are practice.')
    }
    await expect(notes.getByText('Your very first rhythm and Two steps at a time are practice too.')).toHaveCount(name === 'Echo the rhythm' ? 1 : 0)
    await expect(notes.getByText('Taps are scored only after Timing is set up.')).toHaveCount(/beat$|rhythm/.test(name) ? 1 : 0)
    await expect(notes.getByText('Try again and the easier retry are practice too.')).toHaveCount(name in pitchGames ? 1 : 0)
    await expect(notes.getByText('The easier retry is practice too.')).toHaveCount(name in chordGames || ['Tune by ear', 'Named notes', 'Intervals', 'Blend or clash', 'Settle the clash'].includes(name) ? 1 : 0)
    await expect(notes.getByText('An experiment has no score and no review.')).toHaveCount(experiments.includes(name) ? 1 : 0)
    await expect(notes.getByText('Scales of three and five notes are a warm-up without a score.')).toHaveCount(name === 'Scales' ? 1 : 0)
    // No instruction explains why notes blend.
    if (/Blend|Settle|Slide|Hidden/.test(name)) await expect(open).not.toContainText(/overtone|octave|fifth|wave|match|rub/i)
    await silent(page)
    expect(await used(), name).toEqual(before)

    const sounded = await sounds(page)
    await start(page)
    await run(page, 300)
    if (name === 'Play the keys') await page.keyboard.press('KeyA')
    // The list of tunes waits for a choice in silence.
    if (wholeTunes.includes(name)) expect(await sounds(page), name).toBe(sounded)
    else expect(await sounds(page), name).toBeGreaterThan(sounded)
    if (text) await expect(caption(page)).toHaveText(text)
    else await expect(named(page, 'Swap')).toBeVisible()
  }
})

test('an instruction shows on every entry and not between rounds', async ({ page }) => {
  await garden(page)
  const rounds: [string, (page: Page) => Promise<void>][] = [
    ['Find the bird', page => answer(page)],
    ['Keep the beat', page => run(page, 32_000)],
    ['Echo the rhythm', page => run(page, 45_000)],
  ]
  for (const [name, finish] of rounds) {
    await visit(page, name)
    await start(page, name)
    for (const _ of [1, 2]) {
      await finish(page)
      await page.click('#next')
      await expect(instruction(page)).toBeHidden()
      await expect(page.locator('#next')).toBeHidden()
    }
  }
  // The same activity asks again from the map and on a new visit.
  await visit(page, 'Echo the rhythm')
  await start(page, 'Echo the rhythm')
  await page.reload()
  await listen(page)
  await enter(page, '#onward', 'Echo the rhythm')
})

test('the map opens from an instruction and returns to it without a choice', async ({ page }) => {
  await garden(page)
  await page.click('#wake')
  for (const close of [() => closeMap(page), () => page.keyboard.press('Escape')]) {
    await instruction(page).getByRole('button', { name: 'Map' }).click()
    await expect(map(page)).toBeVisible()
    await expect(instruction(page)).toBeHidden()
    await close()
    await expect(instruction(page).getByRole('heading')).toHaveText('Meet the birds')
  }
  await silent(page)
  // Only Start begins. Escape offers the map instead.
  await page.keyboard.press('Escape')
  await expect(map(page)).toBeVisible()
  await named(page, 'Start Mix').click()
  await start(page, 'Mix')
  await expect(named(page, 'Swap')).toBeVisible()
})

test('before Listen a choice plays the quiet chirp first', async ({ page }) => {
  await garden(page)
  await page.reload()
  await page.getByRole('slider').fill('60')
  await page.click('#map-open')
  await run(page, 3000)
  expect(await sounds(page)).toBe(0)
  await closeMap(page)
  await expect(caption(page)).toHaveText("Want to hear who's here?")

  await visit(page, 'Keep the beat')
  await expect(page.locator('#map-open')).toBeDisabled()
  await expect(page.locator('output')).toHaveText('10%')
  await expect(instruction(page)).toBeHidden()
  await until(page, instruction(page))
  expect(await sounds(page)).toBe(1)
  await silent(page)
  await start(page, 'Keep the beat')
  await run(page, 300)
  expect(await sounds(page)).toBeGreaterThan(1)
})

test('during a round the map stops the sound and drops the take', async ({ page }) => {
  await garden(page)
  await visit(page, 'Keep the beat')
  await start(page)
  await run(page, 4000)
  await page.keyboard.press('Space')
  await page.click('#map-open')
  await silent(page, 20_000)
  expect((await saved(page)).pulse!.trials).toEqual([])
  // Without a choice the phrase starts again, as after the Garden guide.
  await clear(page)
  await closeMap(page)
  await expect.poll(async () => {
    await run(page, 50)
    return (await starts(page, 'step')).length
  }, { intervals: [10] }).toBeGreaterThan(0)
  // A step is scheduled up to 100 ms before it sounds.
  await run(page, 200)
  await expect(page.locator('#sign')).toHaveText('4')
  await visit(page, 'Find the bird')
  await start(page, 'Find the bird')
  await expect(caption(page)).toHaveText('Listen through two windows.')
})

test('at a result the map leaves the answer in place', async ({ page }) => {
  await garden(page)
  await visit(page, 'Find the bird')
  await start(page)
  await answer(page)
  const text = await caption(page).textContent()
  await page.click('#map-open')
  await expect(progress(page, 'Stage 1')).toHaveText('1 right in this set, 5 of 6 needed')
  await closeMap(page)
  await silent(page)
  await expect(page.locator('#verdict')).toHaveText('Right')
  await expect(caption(page)).toHaveText(text!)
  await expect(page.locator('#next')).toHaveText('Next pair')
})

test('while paused a choice, or Start after a tab switch, leaves the pause', async ({ page }) => {
  await garden(page)
  await visit(page, 'Echo the rhythm')
  await start(page)
  await run(page, 1000)
  await page.click('#pause-toggle')
  await page.click('#map-open')
  await closeMap(page)
  await expect(caption(page)).toHaveText('Garden paused')
  await silent(page)

  await visit(page, 'Keep the beat')
  await until(page, instruction(page))
  await expect(page.locator('#pause-toggle')).toHaveText('Pause')
  await silent(page)

  for (const hidden of [true, false]) {
    await page.evaluate(value => {
      Object.defineProperty(document, 'hidden', { configurable: true, value })
      document.dispatchEvent(new Event('visibilitychange'))
    }, hidden)
  }
  await expect(page.locator('#pause-toggle')).toHaveText('Resume')
  await clear(page)
  await start(page, 'Keep the beat')
  await expect.poll(async () => {
    await run(page, 50)
    return (await starts(page, 'step')).length
  }, { intervals: [10] }).toBeGreaterThan(0)
  await run(page, 200)
  await expect(page.locator('#pause-toggle')).toHaveText('Pause')
  await expect(caption(page)).toHaveText('Can you walk with the beetle?')
})

test('while muted the map opens but starts nothing', async ({ page }) => {
  await garden(page)
  await visit(page, 'Echo the rhythm')
  await start(page)
  await page.click('#mute')
  await page.click('#map-open')
  await expect(page.locator('#map-muted')).toBeVisible()
  await expect(page.locator('#map-muted')).toContainText('Unmute')
  const buttons = await map(page).getByRole('button', { name: /^Start / }).all()
  expect(buttons).toHaveLength(26)
  for (const button of buttons) await expect(button).toBeDisabled()
  await silent(page)
  await closeMap(page)
  await expect(caption(page)).toHaveText('Sound is muted. Unmute to listen.')
  await page.click('#mute')
  await page.click('#map-open')
  await expect(page.locator('#map-muted')).toBeHidden()
  await named(page, 'Start Mix').click()
  await until(page, instruction(page))
  await start(page, 'Mix')
})

test('no button says Stage 1, 2 or 3', async ({ page }) => {
  await garden(page, { place: 'Stage 3' })
  const check = async () => {
    const texts = await page.locator('button').evaluateAll(all => all.map(b => `${b.textContent} ${b.getAttribute('aria-label') ?? ''}`))
    expect(texts.filter(text => /stage/i.test(text))).toEqual([])
  }
  const onward = async (name: string) => {
    await expect(page.locator('#onward')).toHaveText(name)
    await check()
  }
  await onward('Echo the rhythm')
  await birds(page)
  await onward('Find the bird')
  await enter(page, '#onward', 'Find the bird')
  await answer(page)
  await onward('Keep the beat')
  await enter(page, '#onward', 'Keep the beat')
  // An answer without timing hides the shortcut. The guide keeps it.
  await page.click('#assist')
  await run(page, 32_000)
  await onward('Echo the rhythm')
  await enter(page, '#onward', 'Echo the rhythm')
  await page.click('#assist')
  await run(page, 45_000)
  await onward('Mix')
  await enter(page, '#onward', 'Mix')
  await run(page, 4000)
  await onward('Find the bird')
  await page.click('#map-open')
  await check()
})

for (const [name, answers, practice, result, state] of [
  ['a fresh set', [], false, '1 right so far. 4 more needed, 5 rounds left in this set.', '1 right in this set, 5 of 6 needed'],
  ['a set out of reach', [false, false], false,
    '1 right so far. 4 more needed, 3 rounds left: this set can no longer reach its goal. A new set starts after those rounds.',
    '1 right in this set, 5 of 6 needed. Too few rounds left: a new set starts after 3 rounds'],
  ['a practice round', [true, false], true,
    'Practice: this round does not count. 1 right so far. 4 more needed, 4 rounds left in this set.',
    '1 right in this set, 5 of 6 needed'],
  ['a mastered level', Array<boolean>(6).fill(true), false, 'Mastered: at least 5 of 6 right in one set.', 'Mastered'],
] as const) {
  test(`the result and the map show the same count in ${name}`, async ({ page }) => {
    await garden(page, { birds: trials('bird', [...answers]) })
    await visit(page, 'Find the bird')
    await start(page)
    if (practice) await page.click('#again')
    await answer(page)
    await expect(page.locator('#verdict')).toHaveText('Right')
    // A step change of the voices follows the count.
    await expect(page.locator('#count')).toContainText(result)
    await page.click('#map-open')
    await expect(progress(page, 'Stage 1')).toHaveText(state)
    if (name !== 'a mastered level') return
    await named(page, 'Start Find the bird').click()
    await start(page, 'Find the bird')
    await expect(caption(page)).toHaveText('Listen through two windows.')
  })
}

for (const [name, key] of Object.entries(pitchGames)) {
  test(`the result and the map show the same count in ${name}`, async ({ page }) => {
    await garden(page, { [key]: trials(`${key}-flute-60-67-72`, [true, false]) })
    await visit(page, name)
    await start(page, name)
    await run(page, 4000)
    if (key === 'higher') {
      await page.keyboard.press('1')
      await page.click('#choose')
    } else {
      if (key === 'tune') for (const move of await page.locator('.move').all()) await move.getByText('Up').click()
      await page.click('#confirm')
    }
    await run(page, 9000)
    const right = await page.locator('#verdict').textContent() === 'Right' ? 2 : 1
    await expect(page.locator('#count')).toContainText(`${right} right so far. ${5 - right} more needed, 3 rounds left`)
    await page.click('#map-open')
    await expect(progress(page, name)).toContainText(`${right} right in this set, 5 of 6 needed`)
  })
}

for (const [name, save, done, result, state] of [
  ['Named notes', { notes: { ...trials('notes-flute-60-62', [true, false]), taught: 2 } }, 2,
    '2 right notes so far. 6 more needed, 6 notes left in this set.', '2 right notes in this set, 8 of 10 needed'],
  ['Intervals', { intervals: { ...trials('leap-flute-60-62', [true, true]), second: [], taught: 3 } }, 1,
    'Part 1. 3 right so far. 2 more needed, 3 rounds left in this set.', 'Part 1: 3 right in this set, 5 of 6 needed'],
] as [string, Saved, number, string, string][]) {
  test(`the result and the map show the same count in ${name}`, async ({ page }) => {
    await garden(page, save)
    await visit(page, name)
    await start(page, name)
    await run(page, 4000)
    for (let i = 0; i < done; i++) {
      const id = (await saved(page))[name === 'Intervals' ? 'intervals' : 'notes']!.used.at(-1)!
      const pitch = Number(id.split('/')[0]!.split('-')[name === 'Intervals' ? 3 : 2 + i])
      const right = name === 'Intervals' || i === 0
      await page.locator('#claviature button').nth(pitch - 60).click()
      const names: Record<number, string> = { 60: 'C', 62: 'D', 64: 'E', 65: 'F', 67: 'G' }
      const leap = Number(id.split('-')[3]?.split('/')[0]) - Number(id.split('-')[2]) === 2 ? 'major second' : 'perfect fifth'
      await page.locator('#names').getByRole('button', { name: name === 'Intervals' ? leap : names[right ? pitch : pitch === 60 ? 62 : 60]!, exact: true }).click()
      if (name === 'Named notes') await page.locator('#spots button').nth([60, 62, 64, 65, 67].indexOf(pitch)).click()
      await page.click('#settle')
    }
    await run(page, 9000)
    await expect(page.locator('#count')).toHaveText(result)
    await page.click('#map-open')
    await expect(progress(page, name)).toHaveText(state)
  })
}

for (const [name, key] of [['Blend or clash', 'blend'], ['Settle the clash', 'settle']] as const) {
  test(`the result and the map show the same count in ${name}`, async ({ page }) => {
    await garden(page, { [key]: { ...trials(key === 'blend' ? 'blend-60-67/9' : 'settle-60-61/9', [true, false]), taught: 0, listened: 0 } })
    await visit(page, name)
    await start(page, name)
    await run(page, 6500)
    const [one, two] = (await saved(page))[key]!.used.at(-1)!.split('/')[0]!.split('-').slice(1).map(Number) as [number, number]
    if (key === 'blend') await page.keyboard.press(effectOf(one, two) === 'blend' ? '1' : '2')
    else await page.locator('#claviature button').nth(settling(one)[0]! - 60).click()
    await page.click('#settle')
    await run(page, 9000)
    await expect(page.locator('#verdict')).toHaveText('Right')
    await expect(page.locator('#count')).toContainText('2 right so far. 3 more needed, 3 rounds left in this set.')
    await page.click('#map-open')
    await expect(progress(page, name)).toHaveText('2 right in this set, 5 of 6 needed')
  })
}

for (const [name, key] of Object.entries(chordGames)) {
  test(`the result and the map show the same count in ${name}`, async ({ page }) => {
    // One right and one missed round, both with ids that no new round takes.
    const id = { scales: 'scale-60-62-64-65-67-69-71-72', chords: 'chord-60-64-67', build: 'chord-60-64-67', changes: 'changes-60-1-4' }[key]
    await garden(page, { [key]: { ...trials(id + '/9', [true, false]), taught: 2 } })
    await visit(page, name)
    await start(page, name)
    await run(page, 7500)
    const numbers = (await saved(page))[key]!.used.at(-1)!.split('/')[0]!.split('-').slice(1).map(Number) as [number, ...number[]]
    const [first, ...rest] = numbers
    const kind = () => page.keyboard.press(rest.includes(first + 4) ? '1' : '2')
    if (key === 'scales' || key === 'chords') {
      await kind()
      await page.click('#settle')
    }
    if (key === 'scales' || key === 'build') for (const pitch of key === 'scales' ? numbers : rest) await page.locator('#claviature button').nth(pitch - first).click()
    if (key === 'changes') for (const step of rest) await page.keyboard.press(String(step))
    if (key !== 'chords') await page.click('#settle')
    await run(page, 25_000)
    await expect(page.locator('#verdict')).toHaveText('Right')
    const [needed, left, goal] = key === 'scales' ? [1, 1, '3 of 4'] : [3, 3, '5 of 6']
    await expect(page.locator('#count')).toContainText(`2 right so far. ${needed} more needed, ${left} round${left === 1 ? '' : 's'} left in this set.`)
    await page.click('#map-open')
    await expect(progress(page, name)).toHaveText(`2 right in this set, ${goal} needed`)
  })
}

for (const [name, use] of Object.entries({
  'a narrow phone': { viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true },
  'a tablet': { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true },
  'a sideways phone': { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true },
  'a small phone': { viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true },
  'a small sideways phone': { viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true },
  'a low sideways phone': { viewport: { width: 740, height: 360 }, hasTouch: true, isMobile: true },
  'a long low sideways phone': { viewport: { width: 780, height: 360 }, hasTouch: true, isMobile: true },
})) {
  test.describe(name, () => {
    test.use(use)

    // Every button of a window can be reached inside the screen, at 44 px and apart from the others.
    async function fits(page: Page, root: Locator) {
      const boxes = await root.locator('button:visible').evaluateAll(all => all.map(b => b.getBoundingClientRect().toJSON()))
      for (const [i, a] of boxes.entries()) {
        expect(Math.min(a.width, a.height)).toBeGreaterThanOrEqual(44)
        for (const b of boxes.slice(i + 1)) {
          expect(Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom)).toBeGreaterThanOrEqual(0)
        }
      }
      for (const button of await root.locator('button:visible').all()) {
        await button.scrollIntoViewIfNeeded()
        // Scrolling can stop at a part of a pixel.
        await expect(button).toBeInViewport({ ratio: .98 })
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    }

    test('the map, the instruction and the results keep their buttons on screen', async ({ page }) => {
      await garden(page, { reviews: { 'Stage 1': dates() } })
      await page.click('#map-open')
      await fits(page, map(page))
      await named(page, 'Start Echo the rhythm').click()
      await fits(page, instruction(page))
      await start(page)
      await run(page, 45_000)
      await expect(page.locator('#set-timing')).toBeVisible()
      await targetsAreClear(page)
      await fits(page, page.locator('.bubble'))
      await visit(page, 'Find the bird')
      await start(page)
      await answer(page, 'second')
      await expect(page.locator('#verdict')).toHaveText('Not quite')
      await targetsAreClear(page)
      await fits(page, page.locator('.bubble'))
    })

    // The header covers no text or sign, and the whole bubble is on screen without scrolling.
    async function bubbleIsClear(page: Page) {
      await page.evaluate(() => scrollTo(0, 0))
      await targetsAreClear(page)
      const header = (await page.locator('.master').boundingBox())!
      const parts = page.locator('.bubble').locator('#sign, #steps, #graph, #verdict, #caption, #count, button').filter({ visible: true })
      for (const part of await parts.all()) {
        const { x, y, width, height } = (await part.boundingBox())!
        expect(y).toBeGreaterThanOrEqual(header.y + header.height)
        expect(x).toBeGreaterThanOrEqual(0)
        expect(x + width).toBeLessThanOrEqual(use.viewport.width)
        expect(y + height).toBeLessThanOrEqual(use.viewport.height)
      }
    }

    test('the header stays clear of the birds, the signs and the concert', async ({ page }) => {
      await garden(page)
      await visit(page, 'Find the bird')
      await start(page)
      await run(page, 2400)
      await expect(caption(page)).toHaveText('Pick a window and a nest.')
      await bubbleIsClear(page)
      await visit(page, 'Echo the rhythm')
      await start(page)
      for (const [ms, sign] of [[500, 'Listen'], [3000, '4'], [2800, 'Your turn']] as const) {
        await run(page, ms)
        await expect(page.locator('#sign')).toHaveText(sign)
        await bubbleIsClear(page)
      }
      for (const name of ['Concert', 'Mix']) {
        await visit(page, name)
        await start(page, name)
        await run(page, 4000)
        await bubbleIsClear(page)
      }
    })

    for (const [name, answers, text] of [
      ['a fresh set', [], '0 right so far. 3 more needed, 4 rounds left in this set.'],
      ['a set out of reach', [false, false], 'can no longer reach its goal'],
      ['a set that has just ended', [false, false, false, false], 'That set ended with 0 right, 3 needed.'],
    ] as const) {
      test(`the longest results of Keep the beat stay off the stump in ${name}`, async ({ page }) => {
        const pulse = trials('walk', [...answers])
        await garden(page, { pulse: { ...pulse, used: ['walk-80', ...pulse.used] } })
        for (const again of [false, true]) {
          await visit(page, 'Keep the beat')
          await start(page)
          if (again) await page.click('#again')
          const beat = 60_000 / Number((await taps(page, 'garden-pulse')).used.at(-1)!.slice(5))
          await play(page, space, bar([0, 1.05, 2.3, 2.5, 3.7], 4 * beat, beat), 30 * beat)
          await expect(page.locator('#verdict')).toHaveText('Not scored')
          await expect(page.locator('#count')).toContainText('Timing was not set up, so your taps were not scored.')
          await expect(page.locator('#count')).toContainText(text)
          await inBoth(page, () => bubbleIsClear(page))
        }
      })
    }

    // One test for all activities ran past the 30 s limit on a busy machine.
    for (const names of [
      ['Find the bird', 'Concert', 'Mix', 'Keep the beat'],
      ['Higher or lower', 'Order the notes', 'Follow the tune'],
      ['Named notes', 'Intervals', 'Play the keys'],
      ['Blend or clash', 'Settle the clash'],
      ['Slide two tones', 'Hidden notes'],
      ['Scales', 'Major or minor'],
      ['Build the chord', 'Chord changes'],
      ['Tune by ear', 'Songbook'],
      ['Add the chords', 'Lead the band'],
    ]) {
      test(`the timing check and the practice walk show the stump from ${names.join(', ')}`, async ({ page }) => {
        await garden(page)
        // A finger taps what is on screen. Playwright would scroll to the stump first.
        const finger = async () => {
          await expect(page.locator('#stump')).toBeVisible()
          await expect(page.locator('#stump svg')).toBeInViewport({ ratio: .9 })
          const { x, y, width, height } = (await page.locator('#stump svg').boundingBox())!
          await page.touchscreen.tap(x + width / 2, y + height / 2)
        }
        await calibrate(page, finger, 'pointer')
        for (const name of names) {
          await visit(page, name)
          await start(page, name)
          await run(page, 2400)
          await calibrate(page, finger, 'pointer')
          await page.click('#timing')
          await page.click('#walk')
          await play(page, finger, bar([4, 5, 6, 7], 0, 750), 6200)
          await expect(page.locator('#replay-practice')).toBeVisible()
          await page.getByText('Back to garden').click()
        }
      })
    }

    test('Space takes the timing check from the first screen', async ({ page }) => {
      await garden(page)
      await calibrate(page, space, 'keyboard')
    })
  })
}

test('the map and the instruction work with the keyboard alone', async ({ page }) => {
  await garden(page)
  await keyboardPlayer.press(named(page, 'Map'))
  await page.keyboard.press('Escape')
  await expect(map(page)).toBeHidden()
  await keyboardPlayer.press(named(page, 'Map'))
  await keyboardPlayer.press(named(page, 'Start Keep the beat'))
  await expect(instruction(page).getByRole('button', { name: 'Start' })).toBeFocused()
  await keyboardPlayer.press(instruction(page).getByRole('button', { name: 'Map' }))
  await go(page, keyboardPlayer, named(page, 'Start Echo the rhythm'), 'Echo the rhythm')
  await expect(page.locator('#stump')).toBeFocused()
  await expect(page.locator('#sign')).toHaveText('Listen')
})
