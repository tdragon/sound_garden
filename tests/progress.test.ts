import { describe, expect, it } from 'vitest'
import type { GardenAudio } from '../src/audio'
import type { mountGarden } from '../src/garden'
import type { Line } from '../src/language'
import { Interruption } from '../src/interruption'
import { BirdLesson } from '../src/lessons/birds'
import { Assessment, cardText, countText } from '../src/lessons/assessment'
import { PitchLesson, type PitchGarden } from '../src/lessons/pitch'
import { Mixer } from '../src/mixer'
import { key, Store } from '../src/progress'
import { pitchStages, Reviews } from '../src/review'
import { BlendLesson, type BlendProgress } from '../src/lessons/blend'
import { IntervalsLesson, type LeapProgress } from '../src/lessons/intervals'
import { NotesLesson, type KeyProgress } from '../src/lessons/notes'
import { BuildLesson, ChangesLesson, MajorMinorLesson } from '../src/lessons/chords'
import { ScalesLesson } from '../src/lessons/scales'
import { SettleLesson } from '../src/lessons/settle'
import { BandLesson, HarmonyLesson, type BandProgress, type HarmonyProgress } from '../src/lessons/band'
import { SongbookLesson, type SongbookProgress } from '../src/lessons/songbook'
import { EarLesson, type EarProgress } from '../src/lessons/tunes'
import { resultsOf, Stats, weakAreas } from '../src/stats'
import { keysOpen, said, tunesOpen } from './lesson'

function memory() {
  const items = new Map<string, string>()
  return {
    items,
    getItem: (name: string) => items.get(name) ?? null,
    setItem: (name: string, value: string) => { items.set(name, value) },
  }
}

describe('store', () => {
  it('returns every part on the next visit and starts empty without one', () => {
    const storage = memory()
    const store = new Store(() => storage)
    expect(store.get('birds')).toBeUndefined()
    store.set('birds', { used: ['bird-1'], trials: [], mastered: false })
    store.set('vibration', true)
    store.set('place', 'Stage 2')
    const next = new Store(() => storage)
    expect(next.get('birds')).toEqual({ used: ['bird-1'], trials: [], mastered: false })
    expect([next.get('vibration'), next.get('place')]).toEqual([true, 'Stage 2'])
    storage.items.clear()
    expect(new Store(() => storage).get('vibration')).toBeUndefined()
  })

  it('keeps what another tab saved in a different part', () => {
    const storage = memory()
    const [one, two] = [new Store(() => storage), new Store(() => storage)]
    one.set('pulse', { used: ['walk-72'], trials: [], mastered: false })
    two.set('vibration', true)
    expect(JSON.parse(storage.items.get(key)!)).toEqual({ pulse: { used: ['walk-72'], trials: [], mastered: false }, vibration: true })
  })

  it.each(['loaded', 'saved'])('writes nothing back after the data it %s is cleared', how => {
    const storage = memory()
    if (how === 'loaded') new Store(() => storage).set('vibration', true)
    const store = new Store(() => storage)
    if (how === 'saved') store.set('vibration', true)
    storage.items.clear()
    store.set('place', 'Mix')
    store.set('pulse', { used: ['walk-72'], trials: [], mastered: false })
    expect(storage.items.size).toBe(0)
    expect([store.get('place'), store.get('vibration')]).toEqual(['Mix', true])

    // The next load is a first visit that saves. The old page still adds nothing.
    const next = new Store(() => storage)
    expect(next.get('vibration')).toBeUndefined()
    next.set('place', 'Walk')
    store.set('vibration', true)
    expect(JSON.parse(storage.items.get(key)!)).toEqual({ place: 'Walk' })
  })

  it('keeps progress for the visit when the browser blocks storage', () => {
    const store = new Store(() => { throw new Error('blocked') })
    store.set('place', 'Mix')
    expect(store.get('place')).toBe('Mix')
  })
})

// Written by the version before the map, after the opening, a concert, a mix and rounds of two levels.
const older = {
  reviews: {
    'Stage 1': { completed: '2026-03-01', due: ['2026-03-02', '2026-03-04', '2026-03-08'], step: 0, missed: false },
    'Stage 2': { completed: '2026-03-01', due: ['2026-03-02', '2026-03-04', '2026-03-08'], step: 0, missed: false },
  },
  place: 'Stage 2',
  mix: { muted: ['buzz'], selected: 'woodpecker', swapped: ['woodpecker'] },
  birds: {
    used: ['bird-0', 'bird-1', 'bird-2', 'bird-3', 'bird-4'],
    trials: [
      { id: 'bird-0', correct: true, guided: false, independent: true },
      { id: 'bird-1', correct: true, guided: false, independent: true },
      { id: 'bird-2', correct: false, guided: false, independent: true },
      { id: 'bird-2', correct: true, guided: false, independent: false },
      { id: 'bird-3', correct: true, guided: false, independent: true },
      { id: 'bird-4', correct: true, guided: false, independent: true },
    ],
    mastered: false,
  },
  pulse: {
    used: ['walk-72'],
    trials: [{ id: 'walk-72', correct: true, guided: true, independent: false }],
    mastered: false,
  },
}

describe('a save from before the map', () => {
  const open = (saved: object) => {
    const storage = memory()
    storage.items.set(key, JSON.stringify(saved))
    return { storage, store: new Store(() => storage) }
  }

  it('keeps its answers, mastery, review dates, latest activity and mix', () => {
    const { storage, store } = open(older)
    for (const name of ['birds', 'pulse', 'reviews', 'place', 'mix'] as const) expect(store.get(name)).toEqual(older[name])
    const count = new Assessment(6, 5, store.get('birds')).count
    expect([count.right, count.left, count.mastered]).toEqual([4, 1, false])
    expect(new Reviews(() => {}, store.get('reviews'), () => new Date(2026, 2, 2)).due).toEqual({ stage: 'Stage 1', day: 1, step: 0 })
    store.set('played', ['Walk'])
    expect(JSON.parse(storage.items.get(key)!)).toEqual({ ...older, played: ['Walk'] })
  })

  it('opens Find the bird and the mix with the answers and choices of the synthetic voices', () => {
    const { store } = open({ ...older, mix: { muted: ['buzz'], solo: 'whistle', selected: 'buzz', swapped: ['whistle', 'buzz'] } })
    let nests: readonly string[] = []
    const captions: string[] = []
    const garden = {
      showPair(_phase: string, pair: readonly string[]) { nests = pair },
      showConcert() {}, parts() {}, caption(text: Line) { captions.push(said(text)) }, slow: false,
    } as unknown as ReturnType<typeof mountGarden>
    const interruption = new Interruption({ pause() {} } as GardenAudio)
    const birds = new BirdLesson(garden, () => {}, interruption, saved => store.set('birds', saved),
      { go() {}, completed() {}, recalled: () => false, played() {}, answered() {} }, store.get('birds'))
    expect(birds.count).toMatchObject({ right: 4, left: 1 })
    birds.stage()
    // Right, right, miss, right, right: step 2.
    expect([...nests].sort()).toEqual(['trumpet', 'violin'])
    expect(store.get('birds')!.used.slice(0, 5)).toEqual(older.birds.used)

    let gates: Record<string, boolean> = {}
    const mixer = new Mixer(garden, { play() {}, open(parts) { gates = parts } }, interruption,
      choices => store.set('mix', choices), store.get('mix'))
    mixer.again()
    expect(gates).toEqual({ whistle: true, buzz: false, woodpecker: false })
    mixer.conduct({ type: 'try' })
    expect(captions.at(-1)).toBe('The cello tries its next pattern on the next bar.')
    mixer.conduct({ type: 'part-mute', part: 'whistle' })
    expect(store.get('mix')).toEqual({ muted: ['buzz', 'whistle'], solo: 'whistle', selected: 'buzz', swapped: ['whistle', 'buzz'] })
  })

  it('counts Meet the birds as played only with review dates of its level', () => {
    const { store } = open(older)
    expect((['Birds', 'Walk', 'Woodpecker', 'Concert'] as const).map(name => store.played(name))).toEqual([true, false, false, false])
    const { 'Stage 2': other } = older.reviews
    expect(open({ ...older, reviews: { 'Stage 2': other } }).store.played('Birds')).toBe(false)
    store.set('played', ['Concert'])
    expect(store.played('Concert')).toBe(true)
  })
})

// Written by the version before the pitch games.
const current = {
  ...older,
  rhythm: {
    used: ['rhythm-1011', 'rhythm-0111'],
    trials: [
      { id: 'rhythm-1011', correct: true, guided: false, independent: false },
      { id: 'rhythm-0111', correct: true, guided: false, independent: true },
    ],
    mastered: false,
  },
  place: 'Stage 3', played: ['Birds', 'Walk', 'Woodpecker', 'Concert'], vibration: true,
}

it('loads a save from before the pitch games unchanged and starts the new levels at zero', () => {
  const storage = memory()
  storage.items.set(key, JSON.stringify(current))
  const store = new Store(() => storage)
  for (const name of ['birds', 'pulse', 'rhythm', 'reviews', 'place', 'mix', 'played', 'vibration'] as const) {
    expect(store.get(name)).toEqual(current[name])
  }
  expect(said(cardText(new Assessment(6, 5, store.get('birds')).count))).toBe('4 right in this set, 5 of 6 needed')
  expect(said(cardText(new Assessment(5, 4, store.get('rhythm')).count))).toBe('1 right in this set, 4 of 5 needed')
  expect(new Reviews(() => {}, store.get('reviews'), () => new Date(2026, 2, 2)).due).toEqual({ stage: 'Stage 1', day: 1, step: 0 })
  const none = () => {}
  const garden = { showPair: none, showBoard: none } as unknown as PitchGarden
  const levels = (['higher', 'order', 'tune'] as const).map((name, i) => {
    expect(store.get(name)).toBeUndefined()
    const lesson = new PitchLesson(pitchStages[i]!, garden, none, new Interruption({ pause() {} } as GardenAudio),
      saved => store.set(name, saved), { go: none, completed: none, recalled: () => false, answered: none }, store.get(name))
    expect(said(cardText(lesson.count))).toBe('0 right in this set, 5 of 6 needed')
    return { name, lesson }
  })
  for (const { lesson } of levels) lesson.stage()
  // The new levels join the same record under names of their own.
  const { higher, order, tune, ...rest } = JSON.parse(storage.items.get(key)!)
  expect(rest).toEqual(current)
  for (const level of [higher, order, tune]) expect(level).toMatchObject({ trials: [], mastered: false })
})

// Written by the version before the piano.
const level = { used: ['higher-flute-60-67'], trials: [{ id: 'higher-flute-60-67', correct: true, guided: false, independent: true }], mastered: false }
const beforeKeys = {
  ...current, higher: level, order: { used: [], trials: [], mastered: true }, tune: { used: [], trials: [], mastered: false }, place: 'Follow the tune',
}

it('loads a save from before the piano unchanged and starts both new levels at zero', () => {
  const storage = memory()
  storage.items.set(key, JSON.stringify(beforeKeys))
  const store = new Store(() => storage)
  for (const [name, value] of Object.entries(beforeKeys)) expect(store.get(name as 'birds')).toEqual(value)
  expect(new Reviews(() => {}, store.get('reviews'), () => new Date(2026, 2, 2)).due).toEqual({ stage: 'Stage 1', day: 1, step: 0 })
  expect([store.get('notes'), store.get('intervals')]).toEqual([undefined, undefined])
  const notes = keysOpen<KeyProgress>((garden, play, interruption, _save, host) =>
    new NotesLesson(garden, play, interruption, saved => store.set('notes', saved), host, store.get('notes')))
  const intervals = keysOpen<LeapProgress>((garden, play, interruption, _save, host) =>
    new IntervalsLesson(garden, play, interruption, saved => store.set('intervals', saved), host, store.get('intervals')))
  expect(said(notes.lesson.card)).toBe('0 right notes in this set, 8 of 10 needed')
  expect(said(intervals.lesson.card)).toBe('Part 1: 0 right in this set, 5 of 6 needed')
  notes.lesson.stage()
  intervals.lesson.stage()
  const { notes: one, intervals: two, ...rest } = JSON.parse(storage.items.get(key)!)
  expect(rest).toEqual(beforeKeys)
  expect(one).toMatchObject({ trials: [], mastered: false, taught: 0 })
  expect(two).toMatchObject({ trials: [], second: [], mastered: false, taught: 0 })
})

// Written by the version before Blend or clash.
const answered = (id: string) => ({ id, correct: true, guided: false, independent: true })
const beforeBlend = {
  ...beforeKeys,
  notes: { used: ['notes-flute-60-62'], trials: [answered('notes-flute-60-62'), answered('notes-flute-60-62')], mastered: false, taught: 2 },
  intervals: { used: ['leap-violin-60-67'], trials: [answered('leap-violin-60-67')], second: [], mastered: false, taught: 3 },
  reviews: { ...beforeKeys.reviews, Intervals: { completed: '2026-03-01', due: ['2026-03-04', '2026-03-08'], last: '2026-03-02', step: 0, missed: false } },
  place: 'Play the keys',
}

it('loads a save from before Blend or clash unchanged and starts both new games at zero', () => {
  const storage = memory()
  storage.items.set(key, JSON.stringify(beforeBlend))
  const store = new Store(() => storage)
  for (const [name, value] of Object.entries(beforeBlend)) expect(store.get(name as 'birds')).toEqual(value)
  expect(said(cardText(new Assessment(10, 8, store.get('notes'), 'note').count))).toBe('2 right notes in this set, 8 of 10 needed')
  expect(said(cardText(new Assessment(6, 5, store.get('intervals')).count))).toBe('1 right in this set, 5 of 6 needed')
  expect(new Reviews(() => {}, store.get('reviews'), () => new Date(2026, 2, 2)).due).toEqual({ stage: 'Stage 1', day: 1, step: 0 })
  expect([store.get('blend'), store.get('settle')]).toEqual([undefined, undefined])
  const blend = keysOpen<BlendProgress>((garden, play, interruption, _save, host) =>
    new BlendLesson(garden, play, interruption, saved => store.set('blend', saved), host, store.get('blend')))
  const settle = keysOpen<KeyProgress>((garden, play, interruption, _save, host) =>
    new SettleLesson(garden, play, interruption, saved => store.set('settle', saved), host, store.get('settle')))
  for (const { lesson } of [blend, settle]) {
    expect(said(lesson.card)).toBe('0 right in this set, 5 of 6 needed')
    lesson.stage()
  }
  const { blend: one, settle: two, ...rest } = JSON.parse(storage.items.get(key)!)
  expect(rest).toEqual(beforeBlend)
  expect(one).toMatchObject({ trials: [], mastered: false, listened: 0 })
  expect(two).toMatchObject({ trials: [], mastered: false })
})

// Written by the version before Scales.
const beforeScales = {
  ...beforeBlend,
  blend: { used: ['blend-60-67', 'blend-61-62'], trials: [answered('blend-60-67'), answered('blend-61-62')], mastered: false, taught: 0, listened: 1 },
  settle: { used: ['settle-60-61'], trials: [answered('settle-60-61')], mastered: false, taught: 0 },
  reviews: { ...beforeBlend.reviews, 'Settle the clash': { completed: '2026-03-01', due: ['2026-03-04', '2026-03-08'], last: '2026-03-02', step: 0, missed: false } },
  place: 'Settle the clash',
}

it('loads a save from before Scales unchanged and starts all four new levels at zero', () => {
  const storage = memory()
  storage.items.set(key, JSON.stringify(beforeScales))
  const store = new Store(() => storage)
  for (const [name, value] of Object.entries(beforeScales)) expect(store.get(name as 'birds')).toEqual(value)
  for (const [name, right] of [['blend', 2], ['settle', 1]] as const) {
    expect(said(cardText(new Assessment(6, 5, store.get(name)).count))).toBe(`${right} right in this set, 5 of 6 needed`)
  }
  expect(new Reviews(() => {}, store.get('reviews'), () => new Date(2026, 2, 2)).due).toEqual({ stage: 'Stage 1', day: 1, step: 0 })
  const added = {
    scales: [ScalesLesson, '3 of 4'], chords: [MajorMinorLesson, '5 of 6'], build: [BuildLesson, '5 of 6'], changes: [ChangesLesson, '5 of 6'],
  } as const
  for (const [name, [Lesson, goal]] of Object.entries(added) as [keyof typeof added, typeof added[keyof typeof added]][]) {
    expect(store.get(name)).toBeUndefined()
    const { lesson } = keysOpen<KeyProgress>((garden, play, interruption, _save, host) =>
      new Lesson(garden, play, interruption, saved => store.set(name, saved), host, store.get(name)))
    expect(said(lesson.card)).toBe(`0 right in this set, ${goal} needed`)
    lesson.stage()
  }
  const { scales, chords, build, changes, ...rest } = JSON.parse(storage.items.get(key)!)
  expect(rest).toEqual(beforeScales)
  for (const level of [scales, chords, build, changes]) expect(level).toMatchObject({ trials: [], mastered: false, taught: 0 })
})

// Written by the version before the tune games.
const beforeTunes = {
  ...beforeScales,
  scales: { used: ['scale-60-3', 'scale-62'], trials: [answered('scale-62')], mastered: false, taught: 2 },
  chords: { used: ['chord-60-64-67'], trials: [answered('chord-60-64-67')], mastered: false, taught: 0 },
  build: { used: ['build-65-69-72'], trials: [answered('build-65-69-72')], mastered: false, taught: 0 },
  changes: { used: ['changes-60-1-5'], trials: [answered('changes-60-1-5')], mastered: false, taught: 0 },
  reviews: { ...beforeScales.reviews, 'Chord changes': { completed: '2026-03-01', due: ['2026-03-04', '2026-03-08'], last: '2026-03-02', step: 0, missed: false } },
  place: 'Chord changes',
}

it('loads a save from before the tune games unchanged and starts all four at zero', () => {
  const storage = memory()
  storage.items.set(key, JSON.stringify(beforeTunes))
  const store = new Store(() => storage)
  for (const [name, value] of Object.entries(beforeTunes)) expect(store.get(name as 'birds')).toEqual(value)
  expect(said(cardText(new Assessment(4, 3, store.get('scales')).count))).toBe('1 right in this set, 3 of 4 needed')
  for (const name of ['chords', 'build', 'changes'] as const) {
    expect(said(cardText(new Assessment(6, 5, store.get(name)).count))).toBe('1 right in this set, 5 of 6 needed')
  }
  expect(new Reviews(() => {}, store.get('reviews'), () => new Date(2026, 2, 2)).due).toEqual({ stage: 'Stage 1', day: 1, step: 0 })
  expect((['ear', 'songbook', 'harmony', 'band'] as const).map(name => store.get(name))).toEqual(Array(4).fill(undefined))
  const ear = tunesOpen<EarProgress, EarLesson>((garden, host, interruption) => new EarLesson(garden, host, interruption, saved => store.set('ear', saved), store.get('ear')))
  const songbook = tunesOpen<SongbookProgress, SongbookLesson>((garden, host, interruption) => new SongbookLesson(garden, host, interruption, saved => store.set('songbook', saved), store.get('songbook')))
  const harmony = tunesOpen<HarmonyProgress, HarmonyLesson>((garden, host, interruption) => new HarmonyLesson(garden, host, interruption, saved => store.set('harmony', saved), store.get('harmony')))
  const band = tunesOpen<BandProgress, BandLesson>((garden, host, interruption) => new BandLesson(garden, host, interruption, saved => store.set('band', saved), store.get('band')))
  expect([ear, songbook, harmony, band].map(({ lesson }) => said(lesson.card))).toEqual([
    '0 right in this set, 2 of 3 needed', '0 of 5 tunes learned', '0 of 5 tunes with chords', '0 of 5 tunes with the band'])
  ear.lesson.stage()
  const { ear: added, ...rest } = JSON.parse(storage.items.get(key)!)
  expect(rest).toEqual(beforeTunes)
  expect(added).toMatchObject({ trials: [], mastered: false, taught: 0 })
})

it('counts a set the same way for the result and the map', () => {
  const set = new Assessment(6, 5)
  const round = (correct: boolean, help = false) => {
    set.begin(`bird-${set.snapshot().used.length}`)
    if (help) set.help()
    set.finish(correct)
    return [said(set.summary), said(cardText(set.count))]
  }
  expect([said(set.summary), said(cardText(set.count))]).toEqual([
    '0 right so far. 5 more needed, 6 rounds left in this set.', '0 right in this set, 5 of 6 needed'])
  round(true)
  round(true)
  round(false)
  expect(round(true)).toEqual([
    '3 right so far. 2 more needed, 2 rounds left in this set.', '3 right in this set, 5 of 6 needed'])
  expect(round(true, true)[0]).toBe(
    'Practice: this round does not count. 3 right so far. 2 more needed, 2 rounds left in this set.')
  expect(round(false)).toEqual([
    '3 right so far. 2 more needed, 1 round left: this set can no longer reach its goal. A new set starts after that round.',
    '3 right in this set, 5 of 6 needed. Too few rounds left: a new set starts after 1 round'])
  expect(round(true)).toEqual([
    'That set ended with 4 right, 5 needed. New set: 0 right so far. 5 more needed, 6 rounds left in this set.',
    '0 right in this set, 5 of 6 needed'])
  for (let i = 0; i < 5; i++) round(true)
  expect(said(countText(set.count))).toBe('5 right so far. No more needed, 1 round left in this set.')
  expect(set.mastered).toBe(false)
  expect(round(false)).toEqual(['Mastered: at least 5 of 6 right in one set.', 'Mastered'])
  expect(round(false)[1]).toBe('Mastered')
})

it('continues an unfinished set, never scores the unanswered item and keeps reviewed examples out', () => {
  const set = new Assessment(4, 3)
  set.begin('walk-72')
  set.finish(true)
  set.begin('walk-90')
  set.use('walk-81')
  const saved = JSON.parse(JSON.stringify(set.snapshot()))
  const next = new Assessment(4, 3, saved)
  expect(next.snapshot().trials).toHaveLength(1)
  expect(next.remaining).toBe(3)
  for (const id of ['walk-90', 'walk-81']) {
    next.begin(id)
    expect(next.finish(true).independent).toBe(false)
  }
  for (const id of ['walk-75', 'walk-85']) {
    next.begin(id)
    next.finish(true)
  }
  expect(next.mastered).toBe(false)
  next.begin('walk-95')
  next.finish(true)
  expect(new Assessment(4, 3, next.snapshot()).mastered).toBe(true)
})

describe('a save from before Your results', () => {
  const trial = (correct: boolean, independent = true, guided = false) => ({ id: 'any', correct, independent, guided })
  const level = (...trials: ReturnType<typeof trial>[]) => ({ used: ['any'], trials, mastered: false, taught: 2 })
  const beforeStats = {
    ...beforeTunes,
    birds: level(trial(true), trial(false), trial(true, false), trial(true, false, true), trial(false)),
    intervals: { ...level(trial(true), trial(false, false)), second: [trial(false), trial(true, false, true), trial(true)] },
    ear: level(trial(false)),
    songbook: { twinkle: { phrases: { 0: 'timed' } } }, harmony: { twinkle: { chords: [1], done: true } }, band: { mary: 'notes' },
  }
  const open = (saved: object) => {
    const storage = memory()
    storage.items.set(key, JSON.stringify(saved))
    const visit = () => {
      const store = new Store(() => storage)
      return { store, stats: new Stats(store, () => new Date(2026, 2, 2)) }
    }
    return { visit, read: () => JSON.parse(storage.items.get(key)!) }
  }
  const known = (right: boolean, help = false) => ({ right, help, review: false })

  it('keeps every other part and takes the answers of the 15 counted levels over once, in their order', () => {
    const { visit, read } = open(beforeStats)
    const { store } = visit()
    const { stats, ...rest } = read()
    expect(rest).toEqual(beforeStats)
    for (const [name, value] of Object.entries(beforeStats)) expect(store.get(name as 'birds')).toEqual(value)
    expect(stats['Stage 1']).toEqual({
      alone: { answers: [known(true), known(false), known(false)], older: { right: 0, all: 0 } },
      helped: { answers: [known(true, true)], older: { right: 0, all: 0 } },
    })
    expect(stats.Intervals.alone.answers).toEqual([known(true), known(false), known(true)])
    expect(stats.Intervals.helped.answers).toEqual([known(false, true)])
    // The only walk was guided, and Order the notes and Follow the tune have no answers.
    expect(Object.keys(stats)).toEqual(['Stage 1', 'Stage 3', 'Higher or lower', 'Named notes', 'Intervals', 'Blend or clash', 'Settle the clash',
      'Scales', 'Major or minor', 'Build the chord', 'Chord changes', 'Tune by ear'])

    const next = visit()
    expect(read().stats).toEqual(stats)
    next.stats.add('Stage 1', { right: true, help: false, review: false, asked: ['window'], slips: [] })
    visit()
    expect(read().stats['Stage 1'].alone.answers).toEqual([known(true), known(false), known(false), { day: '2026-03-02', ...known(true), asked: ['window'], slips: [] }])
    expect(read().stats.Intervals).toEqual(stats.Intervals)
  })

  it('saves nothing on a first visit until an answer', () => {
    const { visit, read } = open({ vibration: true })
    const { stats } = visit()
    expect(read()).toEqual({ vibration: true })
    stats.add('Songbook', { right: true, help: false, review: false, asked: ['twinkle'], slips: [] })
    expect(Object.keys(read())).toEqual(['vibration', 'stats'])
  })

  it('counts the old answers in the results but never as the base of a slip', () => {
    const { visit, read } = open({ birds: level(...Array.from({ length: 10 }, (_, i) => trial(i > 0))) })
    const { stats } = visit()
    const wrong = { right: false, help: false, review: false, asked: ['window'], slips: ['window'] }
    for (let i = 0; i < 3; i++) stats.add('Stage 1', wrong)
    expect(said(resultsOf(read().stats).skills[0])).toMatchObject({ text: '9 of 13 right without help.', games: [{ lines: ['9 of the latest 13 right.', 'Latest answer: 2 March 2026.'] }] })
    // 9 of 13 is below 70%, and the three slips have a base of three.
    expect(said(weakAreas(read().stats))).toMatchObject([{ game: 'Stage 1', misses: 4, of: 13, text: '9 of your latest 13 answers in Find the bird were right.' }])
  })
})
