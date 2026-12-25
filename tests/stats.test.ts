import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Cue, GardenAudio } from '../src/audio'
import type { KeyAnswer, mountGarden } from '../src/garden'
import { Interruption } from '../src/interruption'
import { BandLesson, HarmonyLesson, type HarmonyProgress } from '../src/lessons/band'
import { BirdLesson } from '../src/lessons/birds'
import { BlendLesson } from '../src/lessons/blend'
import { BuildLesson, ChangesLesson, MajorMinorLesson } from '../src/lessons/chords'
import { effectOf, leapOf, leaps, qualityOf, readPhrase, readPitch, scaleOf, settling, type Leap } from '../src/lessons/examples'
import { IntervalsLesson, type LeapProgress } from '../src/lessons/intervals'
import { NotesLesson, type KeyHost, type KeyLesson, type KeyProgress } from '../src/lessons/notes'
import { PitchLesson, solution, type PitchGarden, type PitchProgress } from '../src/lessons/pitch'
import { PulseLesson } from '../src/lessons/pulse'
import { RhythmLesson } from '../src/lessons/rhythm'
import { ScalesLesson } from '../src/lessons/scales'
import { SettleLesson } from '../src/lessons/settle'
import { boxesOf, onePhrase, SongbookLesson, tunes, wholeTune, type SongbookProgress } from '../src/lessons/songbook'
import { EarLesson, type EarProgress } from '../src/lessons/tunes'
import { key, Store, type Saved } from '../src/progress'
import { pitchStages, Reviews, type Exercise, type PitchStage, type Stage } from '../src/review'
import type { TuneNote } from '../src/scoring'
import type { Voice } from '../src/sounds'
import {
  enough, kept, latest, mostWeak, notEnough, patterns, resultsOf, Stats, weakAreas, type Answer, type Answered, type Game, type SavedStats,
} from '../src/stats'
import { keysOpen, setup, tunesOpen } from './lesson'

afterEach(() => { vi.restoreAllMocks() })

const day = '2026-03-02'
const now = () => new Date(2026, 2, 2, 23, 59)
const later: Exercise = { day: 1, step: 0 }

function memory(saved: Saved = {}) {
  const items = new Map([[key, JSON.stringify(saved)]])
  const storage = { getItem: (name: string) => items.get(name) ?? null, setItem: (name: string, value: string) => { items.set(name, value) } }
  return { items, storage, store: new Store(() => storage), read: () => JSON.parse(items.get(key)!) as Saved }
}

// Collects through the real Stats and Store, and reads what lies in the storage.
function book() {
  const { store, read } = memory()
  const stats = new Stats(store, now)
  let last: { game: Game, help: boolean } | undefined
  return {
    answered(game: Game, answer: Answered) {
      last = { game, help: answer.help }
      stats.add(game, answer)
    },
    all: () => Object.entries(read().stats ?? {}).flatMap(([game, { alone, helped }]) =>
      [...alone.answers, ...helped.answers].map(answer => ({ game, ...answer }))),
    // The latest answer.
    one: () => last && { game: last.game, ...read().stats![last.game]![last.help ? 'helped' : 'alone'].answers.at(-1)! },
  }
}
type Book = ReturnType<typeof book>
const without = (game: Game, right: boolean, asked: string[], slips: string[]) => ({ game, day, right, help: false, review: false, asked, slips })
const helped = (answer: ReturnType<typeof without>) => ({ ...answer, help: true })

// Find the bird, answered in both parts.
function birds(b: Book) {
  let cues: Cue[] = []
  let nests: readonly Voice[] = []
  const state = { slow: false }
  const garden = {
    showPair(_phase: string, pair: readonly Voice[]) { nests = pair },
    ask() {}, reveal() {}, caption() {}, verdict() {}, result() {}, get slow() { return state.slow },
  } as unknown as ReturnType<typeof mountGarden>
  const lesson = new BirdLesson(garden, next => { cues = next }, new Interruption({ pause() {} } as GardenAudio), () => {},
    { go() {}, completed() {}, recalled: () => false, played() {}, answered: b.answered })
  const play = () => {
    const [target] = cues.filter(cue => cue.sound)
    for (const cue of cues) cue.draw?.()
    return target!
  }
  // Without a window when the round has none.
  const answer = (voice = true, window: boolean | null = true) => {
    const { sound, at } = play()
    const call = (typeof sound === 'object' ? sound.voice : sound) as Voice
    const [nest, place] = [nests[0] === call ? 0 : 1, at ? 1 : 0]
    const other = nests[1 - nest]!
    lesson.choose((voice ? nest : 1 - nest) as 0 | 1, window === null ? undefined : (window ? place : 1 - place) as 0 | 1)
    play()
    return { call, other }
  }
  return { lesson, state, play, answer }
}

function walks(b: Book, used = ['walk-80'], correction: number | null = 0) {
  const run = setup(0)
  run.state.correction = correction ?? undefined
  const lesson = new PulseLesson(run.garden, Object.assign(run.host, { answered: b.answered }), run.interruption, run.save, { used, trials: [] })
  const beat = () => 60_000 / Number((run.state.progress?.used.at(-1) ?? 'walk-80').split('/')[0]!.slice(5)) * (run.state.slow ? 2 : 1)
  const steps = (change: (at: number, step: number) => number[] = at => [at]) =>
    Array.from({ length: 8 }, (_, step) => change((4 + step) * beat(), step)).flat()
  return { run, lesson, beat, steps }
}

function echoes(b: Book, used = ['rhythm-1011']) {
  const run = setup(0)
  const lesson = new RhythmLesson(run.garden, Object.assign(run.host, { answered: b.answered }), run.interruption, run.save, { used, trials: [] })
  const bits = () => run.state.progress!.used.at(-1)!.split('/')[0]!.slice(7)
  // Both takes. `late` moves the taps of the second one.
  const taps = (late = 0) => {
    const steps = [...bits()].flatMap((bit, i) => bit === '1' ? [i] : [])
    return [...steps.map(step => 6000 + step * 750), ...steps.map(step => 11_400 + step * 600 + late)]
  }
  return { run, lesson, bits, taps }
}

function pitch(b: Book, stage: PitchStage) {
  const state = { cues: [] as Cue[], slow: false, saved: undefined as PitchProgress | undefined }
  const none = () => {}
  const garden = { showPair: none, showBoard: none, ask: none, caption: none, verdict: none, picture: none, result: none, get slow() { return state.slow } } as unknown as PitchGarden
  const lesson = new PitchLesson(stage, garden, cues => { state.cues = cues }, new Interruption({ pause() {} } as GardenAudio), saved => { state.saved = saved },
    { go: none, completed: none, recalled: () => false, answered: b.answered })
  const listen = () => { for (const cue of state.cues) cue.draw?.() }
  const example = () => readPitch(state.saved!.used.at(-1)!)
  const answer = (change: (right: number[]) => number[] = right => right) => {
    listen()
    const { notes } = example()
    lesson.confirm(change([...solution(stage, example())]))
    listen()
    return notes
  }
  return { lesson, state, listen, answer, example }
}

type Make = (...args: Parameters<Parameters<typeof keysOpen<KeyProgress>>[0]>) => KeyLesson
const done = { used: [], trials: [], mastered: false, taught: 5 }
const keyGames = {
  'Named notes': (...[garden, play, interruption, save, host]) => new NotesLesson(garden, play, interruption, save, host, done),
  Intervals: (...[garden, play, interruption, save, host]) => new IntervalsLesson(garden, play, interruption, save, host, { ...done, second: [] }),
  'Blend or clash': (...[garden, play, interruption, save, host]) => new BlendLesson(garden, play, interruption, save, host),
  'Settle the clash': (...[garden, play, interruption, save, host]) => new SettleLesson(garden, play, interruption, save, host),
  Scales: (...[garden, play, interruption, save, host]) => new ScalesLesson(garden, play, interruption, save, host, done),
  'Major or minor': (...[garden, play, interruption, save, host]) => new MajorMinorLesson(garden, play, interruption, save, host),
  'Build the chord': (...[garden, play, interruption, save, host]) => new BuildLesson(garden, play, interruption, save, host),
  'Chord changes': (...[garden, play, interruption, save, host]) => new ChangesLesson(garden, play, interruption, save, host),
} satisfies Record<string, Make>
type KeyGame = keyof typeof keyGames
// The notes of the open round. Some ids name the instrument too.
const notesIn = ({ used }: KeyProgress) => used.at(-1)!.split('/')[0]!.split('-').map(Number).filter(note => !Number.isNaN(note))

function keys(b: Book, name: KeyGame, make: Make = keyGames[name]) {
  const game = keysOpen<KeyProgress>((garden, play, interruption, save, host) => make(garden, play, interruption, save, Object.assign(host, { answered: b.answered }) as KeyHost))
  const notes = () => notesIn(game.state.saved!)
  return { ...game, notes }
}
const title = (text: string) => text[0]!.toUpperCase() + text.slice(1)
const other = (quality: string) => quality === 'major' ? 'minor' : 'major'
// The right answers to a round without help.
const solved: Record<KeyGame, (notes: readonly number[]) => KeyAnswer[]> = {
  'Named notes': notes => notes.map(pitch => ({ key: pitch, name: 'CDEFG'[[60, 62, 64, 65, 67].indexOf(pitch)]!, place: pitch })),
  Intervals: notes => [{ key: notes[1], name: leapOf(notes) }],
  'Blend or clash': ([a, b]) => [{ name: title(effectOf(a!, b!)) }],
  'Settle the clash': ([stays]) => [{ key: settling(stays!)[0] }],
  Scales: notes => [{ name: title(qualityOf(notes)) }, { keys: [...notes] }],
  'Major or minor': notes => [{ name: title(qualityOf(notes)) }],
  'Build the chord': notes => [{ keys: [...notes] }],
  'Chord changes': ([, ...steps]) => [{ keys: steps }],
}
const allSteps = ['step 2', 'step 3', 'step 4', 'step 5', 'step 6', 'step 7', 'step 8']

describe('the answer that each game saves', () => {
  it('Find the bird: the wrong window and the two voices', () => {
    for (const [voice, window] of [[true, true], [false, true], [true, false], [false, false]] as const) {
      const b = book()
      const game = birds(b)
      game.lesson.stage()
      const { call, other } = game.answer(voice, window)
      expect(b.all()).toEqual([without('Stage 1', voice && window, [call, other, 'window'], [...voice ? [] : [`${call} > ${other}`], ...window ? [] : ['window']])])
    }
  })

  it('Keep the beat: early, late, missed and extra, also in a right round with one slip', () => {
    for (const [change, right, slips] of [
      [undefined, true, []],
      [(at: number, step: number) => [step === 2 ? at + 250 : at], true, ['late']],
      [(at: number, step: number) => step === 2 ? [] : [at], true, ['missed']],
      [(at: number, step: number) => [step === 2 || step === 4 ? at - 250 : at], false, ['early']],
      [(at: number, step: number) => step === 2 ? [at, at + 300] : [at], false, ['extra']],
    ] as const) {
      const b = book()
      const { run, lesson, beat, steps } = walks(b)
      lesson.stage()
      const bpm = Math.round(60_000 / beat())
      run.play(steps(change && ((at, step) => [...change(at, step)])))
      expect(b.all()).toEqual([without('Stage 2', right, [`${bpm} bpm`], [...slips])])
    }
  })

  it('Echo the rhythm: the slips of both takes', () => {
    for (const late of [0, 200]) {
      const b = book()
      const { run, lesson, bits, taps } = echoes(b)
      lesson.stage()
      run.play(taps(late))
      expect(b.all()).toEqual([without('Stage 3', !late, [bits()], late ? ['late'] : [])])
    }
  })

  const group = (a: number, b: number) => Math.abs(a - b) <= 2 ? 'neighbours' : Math.abs(a - b) <= 4 ? 'third' : 'wider'

  it('Higher or lower: the distance of the two notes', () => {
    const seen = new Set<string>()
    for (const right of [true, false]) {
      const b = book()
      const game = pitch(b, 'Higher or lower')
      // Right answers lead up to the thirds and the neighbours.
      for (let round = 0; round < 6; round++) {
        game.lesson.stage()
        const last = right || round < 4 || undefined
        const [one, two] = game.answer(([bird]) => [last ? bird! : 1 - bird!]) as [number, number]
        const gap = group(one, two)
        seen.add(gap)
        expect(b.one()).toEqual(without('Higher or lower', !!last, [game.example().asked!, gap], last ? [] : [gap]))
      }
    }
    expect([...seen].sort()).toEqual(['neighbours', 'third', 'wider'])
  })

  it('Order the notes: the distance of the first swapped pair', () => {
    for (const right of [true, false]) {
      const b = book()
      const game = pitch(b, 'Order the notes')
      game.lesson.stage()
      const notes = game.answer(([a, b, c]) => right ? [a!, b!, c!] : [a!, c!, b!])
      const [low, middle, high] = [...notes].sort((a, b) => a - b) as [number, number, number]
      const { asked, ...rest } = b.all()[0]!
      const { asked: _, ...wanted } = without('Order the notes', right, [], right ? [] : [group(middle, high)])
      expect(rest).toEqual(wanted)
      expect(new Set(asked)).toEqual(new Set([group(low, middle), group(middle, high), group(low, high)]))
    }
  })

  it('Follow the tune: the asked and the chosen move, each mix-up once', () => {
    const words: Record<number, string> = { 1: 'up', 0: 'same', [-1]: 'down' }
    for (const right of [true, false]) {
      const b = book()
      const game = pitch(b, 'Follow the tune')
      game.lesson.stage()
      const turned = (move: number) => move ? -move : 1
      const notes = game.answer(moves => right ? moves : moves.map(turned))
      const moves = notes.slice(1).map((note, i) => Math.sign(note - notes[i]!))
      expect(b.all()).toEqual([without('Follow the tune', right, moves.map(move => words[move]!),
        right ? [] : [...new Set(moves.map(move => `${words[move]} > ${words[turned(move)]}`))])])
    }
  })

  const letter = (pitch: number) => 'CDEFG'[[60, 62, 64, 65, 67].indexOf(pitch)]!
  it('Named notes: one answer for each note with its key, name and staff place', () => {
    const b = book()
    const { lesson, listen, confirm, notes } = keys(b, 'Named notes')
    lesson.stage()
    listen()
    const [one, two] = solved['Named notes'](notes()) as [KeyAnswer, KeyAnswer]
    const another = (pitch: number) => pitch === 60 ? 62 : 60
    confirm(one, { key: another(two.key!), name: letter(another(two.key!)), place: another(two.key!) })
    const asked = ['key', 'name', 'place']
    expect(b.all()).toEqual([without('Named notes', true, [one.name!, ...asked], []), without('Named notes', false, [two.name!, ...asked], asked)])
    for (const part of ['key', 'name', 'place'] as const) {
      lesson.stage()
      listen()
      const [first, second] = solved['Named notes'](notes()) as [KeyAnswer, KeyAnswer]
      const wrong = another(second.key!)
      confirm(first, { ...second, [part]: part === 'name' ? letter(wrong) : wrong })
      expect(b.one()).toEqual(without('Named notes', false, [second.name!, ...asked], [part]))
    }
  })

  it('Intervals: the asked and the chosen leap, and the wrong key', () => {
    for (const [key, name] of [[true, true], [false, true], [true, false], [false, false]] as const) {
      const b = book()
      const { lesson, listen, confirm, notes } = keys(b, 'Intervals')
      lesson.stage()
      listen()
      const [first, second] = notes() as [number, number]
      const leap = leapOf([first, second])
      const chosen: Leap = leap === 'major second' ? 'perfect fifth' : 'major second'
      confirm({ key: key ? second : first + leaps['minor third'], name: name ? leap : chosen })
      expect(b.all()).toEqual([without('Intervals', key && name, [leap], [...name ? [] : [`${leap} > ${chosen}`], ...key ? [] : ['key']])])
    }
  })

  it('Blend or clash: the asked and the chosen effect', () => {
    for (const right of [true, false]) {
      const b = book()
      const { lesson, listen, confirm, notes } = keys(b, 'Blend or clash')
      lesson.stage()
      listen()
      const effect = effectOf(...notes() as [number, number])
      const wrong = effect === 'blend' ? 'clash' : 'blend'
      confirm({ name: title(right ? effect : wrong) })
      expect(b.all()).toEqual([without('Blend or clash', right, [effect], right ? [] : [`${effect} > ${wrong}`])])
    }
  })

  it('Settle the clash: the distance that was left clashing', () => {
    const sizes: Record<number, string> = { 1: 'minor second', 2: 'major second', 6: 'tritone', 11: 'major seventh' }
    for (const left of [undefined, 1, 2, 6]) {
      const b = book()
      const { lesson, listen, confirm, notes } = keys(b, 'Settle the clash')
      lesson.stage()
      listen()
      const [stays, moves] = notes() as [number, number]
      const possible = Array.from({ length: 13 }, (_, i) => sizes[Math.abs(60 + i - stays)]).filter(size => size !== undefined)
      confirm({ key: left ? stays + left <= 72 ? stays + left : stays - left : settling(stays)[0] })
      const { asked, ...rest } = b.all()[0]!
      const { asked: _, ...wanted } = without('Settle the clash', !left, [], left ? [sizes[left]!] : [])
      expect(rest).toEqual(wanted)
      expect(asked![0]).toBe(sizes[Math.abs(stays - moves)])
      expect(new Set(asked)).toEqual(new Set(possible))
    }
  })

  it('Scales: major and minor mixed up, and every wrong step', () => {
    for (const [name, wrong] of [[true, []], [false, []], [true, [2, 6]], [false, [7]]] as const) {
      const b = book()
      const { lesson, listen, confirm, notes } = keys(b, 'Scales')
      lesson.stage()
      listen()
      const quality = qualityOf(notes())
      confirm({ name: title(name ? quality : other(quality)) }, { keys: notes().map((note, i) => (wrong as readonly number[]).includes(i) ? note + 1 : note) })
      expect(b.all()).toEqual([without('Scales', name && !wrong.length, [quality, ...allSteps],
        [...name ? [] : [`${quality} > ${other(quality)}`], ...wrong.map(i => `step ${i + 1}`)])])
    }
  })

  it('Major or minor: the asked and the chosen kind', () => {
    for (const right of [true, false]) {
      const b = book()
      const { lesson, listen, confirm, notes } = keys(b, 'Major or minor')
      lesson.stage()
      listen()
      const quality = qualityOf(notes())
      confirm({ name: title(right ? quality : other(quality)) })
      expect(b.all()).toEqual([without('Major or minor', right, [quality], right ? [] : [`${quality} > ${other(quality)}`])])
    }
  })

  it('Build the chord: the middle and the top note, in any order', () => {
    for (const [middle, top] of [[0, 0], [1, 0], [0, 1], [2, 2]] as const) {
      const b = book()
      const { lesson, listen, confirm, notes } = keys(b, 'Build the chord')
      lesson.stage()
      listen()
      const [low, one, two] = notes() as [number, number, number]
      confirm({ keys: [low, two + top, one - middle] })
      expect(b.all()).toEqual([without('Build the chord', !middle && !top, ['middle note', 'top note'], [...middle ? ['middle note'] : [], ...top ? ['top note'] : []])])
    }
  })

  it('Chord changes: the asked and the chosen chord', () => {
    for (const right of [true, false]) {
      const b = book()
      const { lesson, listen, confirm, notes } = keys(b, 'Chord changes')
      lesson.stage()
      listen()
      const steps = notes().slice(1)
      const wrong = [1, 4, 5].find(step => !steps.includes(step))!
      confirm({ keys: right ? steps : [steps[0]!, wrong] })
      expect(b.all()).toEqual([without('Chord changes', right, steps.map(String), right ? [] : [`${steps[1]} > ${wrong}`])])
    }
  })
})

// The three tune games with takes, each open at a piece that counts.
const learned: SongbookProgress = Object.fromEntries(tunes.map(({ id, phrases }) => [id, { phrases: Object.fromEntries(phrases.map((_, i) => [i, 'timed'])), whole: 'timed' }]))
const twinkle = tunes[0]!
const takes = {
  'Tune by ear': (b: Book, correction: number | null = 0) => {
    const game = tunesOpen<EarProgress, EarLesson>((garden, host, interruption, save) =>
      new EarLesson(garden, Object.assign(host, { answered: b.answered }), interruption, save, { used: ['known-60', 'known-60/2'], trials: [], mastered: false, taught: 2 }, now), correction)
    game.lesson.stage()
    return game
  },
  Songbook: (b: Book, correction: number | null = 0) => {
    const game = tunesOpen<SongbookProgress, SongbookLesson>((garden, host, interruption, save) =>
      new SongbookLesson(garden, Object.assign(host, { answered: b.answered }), interruption, save), correction)
    game.lesson.stage()
    game.lesson.pick(0)
    game.lesson.pick(0)
    return game
  },
  'Lead the band': (b: Book, correction: number | null = 0) => {
    const game = tunesOpen<object, BandLesson>((garden, host, interruption, save) =>
      new BandLesson(garden, Object.assign(host, { answered: b.answered }), interruption, save), correction)
    game.lesson.stage()
    game.lesson.pick(0)
    return game
  },
}
type TakeGame = keyof typeof takes
const takeGames = Object.keys(takes) as TakeGame[]
type Open = ReturnType<typeof takes[TakeGame]>
// The melody of the open piece, in beats.
function melody(name: TakeGame, { state }: Open): TuneNote[] {
  if (name === 'Songbook') return [...onePhrase(twinkle, 0).notes]
  if (name === 'Lead the band') return [...wholeTune(twinkle).notes]
  return [...readPhrase((state.saved as EarProgress).used.at(-1)!, 'flute').notes]
}
const askedFor = (name: TakeGame, { state }: Open) => name === 'Songbook' ? ['twinkle', 'phrase 1'] : name === 'Lead the band' ? ['twinkle'] :
  [(state.saved as EarProgress).used.at(-1)!.split('/')[0]!]
const at = (notes: readonly TuneNote[], place: number, change: Partial<TuneNote>) => notes.map((note, i) => i === place ? { ...note, ...change } : note)

describe('the answer that each tune game saves', () => {
  const changes: [string, (notes: TuneNote[]) => TuneNote[]][] = [
    ['', notes => notes],
    ['wrong', notes => at(notes, 1, { pitch: 61 })],
    ['missed', notes => notes.filter((_, i) => i !== 1)],
    ['extra', notes => [...notes.slice(0, 2), { pitch: 73, at: notes[1]!.at + .5, length: .2 }, ...notes.slice(2)]],
    ['early', notes => at(notes, 1, { at: notes[1]!.at - .3 })],
    ['late', notes => at(notes, 1, { at: notes[1]!.at + .3 })],
  ]
  it.each(takeGames)('%s: wrong, missed and extra notes, early and late with timing', name => {
    for (const [slip, change] of changes) {
      const b = book()
      const game = takes[name](b)
      game.play()
      game.perform(change(melody(name, game)))
      // A whole tune may have one slip in ten notes.
      const right = !slip || name === 'Lead the band'
      expect(b.all(), slip).toEqual([without(name, right, [...askedFor(name, game), 'timed'], slip ? [slip] : [])])
    }
  })

  it.each(takeGames)('%s: no early and late without timing', name => {
    for (const [slip, change] of changes.slice(0, 2)) {
      const b = book()
      const game = takes[name](b, null)
      game.play()
      const notes = change(melody(name, game))
      const free = name !== 'Lead the band'
      game.perform(at(notes, 2, { at: notes[2]!.at + .3 }), free ? { lead: 1 } : {})
      if (free) (game.lesson as EarLesson | SongbookLesson).take()
      expect(b.all(), slip).toEqual([without(name, !slip || !free, askedFor(name, game), slip ? [slip] : [])])
    }
  })

  it('Tune by ear: the last note let go early or late', () => {
    for (const [when, by] of [['early', -.5], ['late', .5]] as const) {
      const b = book()
      const game = takes['Tune by ear'](b)
      game.play()
      const notes = melody('Tune by ear', game)
      game.perform(at(notes, notes.length - 1, { length: notes.at(-1)!.length + by }))
      expect(b.all()).toEqual([without('Tune by ear', false, [...askedFor('Tune by ear', game), 'timed'], [`end ${when}`])])
    }
  })

  const harmony = (b: Book) => {
    const game = tunesOpen<HarmonyProgress, HarmonyLesson>((garden, host, interruption, save) =>
      new HarmonyLesson(garden, Object.assign(host, { answered: b.answered }), interruption, save, {}, () => learned))
    game.lesson.stage()
    game.lesson.pick(0)
    return game
  }
  const fill = ({ lesson }: ReturnType<typeof harmony>, right: boolean) => {
    for (const [i, { accepted }] of boxesOf(twinkle).entries()) lesson.fill(i, !right && !accepted.includes(5) ? 5 : accepted[0]!)
    lesson.check()
  }
  it('Add the chords: the chosen chord that did not fit, help and the easier retry', () => {
    for (const right of [true, false]) {
      const b = book()
      const game = harmony(b)
      fill(game, right)
      const answer = without('Add the chords', right, ['twinkle', '1', '4', '5'], right ? [] : ['5'])
      expect(b.all()).toEqual([answer])
      if (right) continue
      game.lesson.next()
      fill(game, true)
      expect(b.one()).toEqual({ game: 'Add the chords', day, right: true, help: true, review: false })
      game.lesson.tryAgain()
      game.lesson.assist()
      fill(game, true)
      expect(b.one()).toEqual(helped({ ...answer, right: true, slips: [] }))
      game.lesson.tryAgain()
      fill(game, true)
      expect(b.all().filter(({ help }) => !help)).toHaveLength(2)
    }
  })

  it.each(['Songbook', 'Lead the band'] as const)('%s: a new attempt has no help, Slower, Play with me and the easier retry do', name => {
    const b = book()
    const game = takes[name](b)
    game.play()
    const notes = melody(name, game)
    const wrong = notes.map(note => ({ ...note, pitch: 61 }))
    game.perform(wrong)
    game.lesson.tryAgain()
    game.perform(notes)
    expect(b.all().map(({ right, help }) => [right, help])).toEqual([[false, false], [true, false]])
    game.lesson.tryAgain()
    game.lesson.assist()
    game.play()
    expect(b.all()).toHaveLength(2)
    game.perform(notes)
    expect(b.one()).toMatchObject({ right: true, help: true, asked: [...askedFor(name, game), 'timed'], slips: [] })
    game.lesson.tryAgain()
    game.state.slow = true
    game.perform(wrong)
    expect(b.one()).toMatchObject({ right: false, help: true })
    game.state.slow = false
    game.lesson.next()
    game.play()
    game.perform([])
    expect(b.one()).toEqual({ game: name, day, right: false, help: true, review: false })
  })

  it('Tune by ear: first rounds, Again and the easier retry are help', () => {
    const b = book()
    const game = tunesOpen<EarProgress, EarLesson>((garden, host, interruption, save) =>
      new EarLesson(garden, Object.assign(host, { answered: b.answered }), interruption, save, undefined, now))
    game.lesson.stage()
    const round = (notes = melody('Tune by ear', game)) => {
      game.play()
      game.perform(notes)
      game.play()
    }
    round()
    expect(b.one()).toEqual(helped(without('Tune by ear', true, ['known-60', 'timed'], [])))
    game.lesson.next()
    round()
    game.lesson.next()
    game.lesson.again()
    round()
    expect(b.all().map(({ help }) => help)).toEqual([true, true, true])
    game.lesson.next()
    round([{ pitch: 61, at: 0, length: 1 }])
    expect(b.one()).toMatchObject({ right: false, help: false })
    game.lesson.next()
    round([{ pitch: 61, at: 0, length: 1 }])
    expect(b.one()).toEqual({ game: 'Tune by ear', day, right: false, help: true, review: false })
  })

  it('Tune by ear: only the first take of a review without help is without help', () => {
    for (const again of [false, true]) {
      const b = book()
      const game = takes['Tune by ear'](b)
      game.lesson.recall(later)
      game.play()
      if (again) {
        game.lesson.again()
        game.play()
      }
      game.perform([{ pitch: 61, at: 0, length: 1 }])
      expect(b.one()).toMatchObject({ right: false, help: again, review: true })
      game.play()
      game.lesson.next()
      game.play()
      game.perform([{ pitch: 61, at: 0, length: 1 }])
      expect(b.all().filter(({ help }) => help).at(-1)).toEqual({ game: 'Tune by ear', day, right: false, help: true, review: true })
    }
  })
})

describe('help, reviews and rounds that are not saved', () => {
  it('Meet the birds, Walk with the beetle and Echo the woodpecker are answers with help', () => {
    const b = book()
    const game = birds(b)
    game.lesson.wake(false)
    expect(game.answer(false, null)).toEqual({ call: 'flute', other: 'trumpet' })
    expect(b.one()).toEqual(helped(without('Stage 1', false, ['flute', 'trumpet'], ['flute > trumpet'])))
    game.lesson.next()
    game.answer(true, null)
    expect(b.one()).toEqual({ game: 'Stage 1', day, right: true, help: true, review: false })

    const second = book()
    const walk = walks(second)
    walk.lesson.open()
    walk.run.play([3000, 3750, 4500, 5250])
    expect(second.all()).toEqual([helped(without('Stage 2', true, ['80 bpm'], []))])

    const third = book()
    const echo = echoes(third)
    echo.lesson.open()
    echo.run.play([6000, 6750])
    expect(third.all()).toEqual([helped(without('Stage 3', false, ['1101'], ['missed']))])
  })

  it('birds: Again, Slower and the easier retry are help, the guide saves nothing', () => {
    const b = book()
    const game = birds(b)
    game.lesson.stage()
    game.lesson.again()
    game.answer(false)
    expect(b.one()).toMatchObject({ right: false, help: true, asked: expect.any(Array) })
    game.lesson.next()
    game.answer()
    expect(b.one()).toEqual({ game: 'Stage 1', day, right: true, help: true, review: false })
    game.state.slow = true
    game.lesson.stage()
    game.answer()
    game.state.slow = false
    expect(b.all().map(({ help }) => help)).toEqual([true, true, true])
    game.lesson.stage()
    game.lesson.assist()
    game.play()
    expect(b.all()).toHaveLength(3)
  })

  it('birds: a review saves what it asked for, and only its first answer is without help', () => {
    for (const [on, asks] of [[1, 'window'], [3, 'voices'], [7, 'both']] as const) {
      const b = book()
      const game = birds(b)
      game.lesson.recall({ day: on, step: 0 })
      const { call, other } = on === 1 ? (game.answer(true, false), { call: '', other: '' }) : game.answer(false, on === 3 ? null : true)
      expect(b.one(), asks).toEqual({ ...without('Stage 1', false, on === 1 ? ['window'] : on === 3 ? [call, other] : [call, other, 'window'], [on === 1 ? 'window' : `${call} > ${other}`]), review: true })
      game.lesson.next()
      game.answer(true, on === 3 ? null : true)
      expect(b.one()).toEqual({ game: 'Stage 1', day, right: true, help: true, review: true })
      game.lesson.recall({ day: on, step: 0 })
      game.lesson.again()
      game.answer()
      expect(b.one()).toMatchObject({ help: true, review: true })
    }
  })

  it('walks: the practice walk, Try again, Slower, Footsteps and the easier walk are help', () => {
    const b = book()
    const { run, lesson, steps } = walks(b, [])
    lesson.stage()
    run.play(steps())
    expect(b.one()).toEqual(helped(without('Stage 2', true, ['80 bpm'], [])))
    lesson.next()
    run.play([])
    expect(b.one()).toMatchObject({ right: false, help: false, slips: ['missed'] })
    const help = () => b.all().filter(({ help }) => help)
    const missed = () => run.play([])
    lesson.tryAgain()
    missed()
    lesson.footsteps()
    missed()
    run.state.slow = true
    lesson.again(true)
    missed()
    run.state.slow = false
    expect(help()).toHaveLength(4)
    lesson.next()
    missed()
    expect(help().at(-1)).toEqual({ game: 'Stage 2', day, right: false, help: true, review: false })
    lesson.stage()
    lesson.assist()
    run.play()
    expect(b.all()).toHaveLength(6)
  })

  it('walks: only the first scored answer of a review is without help', () => {
    const b = book()
    const { run, lesson, steps } = walks(b)
    lesson.recall(later)
    run.play(steps((at, step) => step ? [at] : []))
    expect(b.one()).toMatchObject({ right: true, help: false, review: true, slips: ['missed'] })
    lesson.tryAgain()
    run.play([])
    expect(b.one()).toMatchObject({ right: false, help: true, review: true })
    lesson.recall(later)
    lesson.footsteps()
    run.play([])
    expect(b.all().map(({ help }) => help)).toEqual([false, true, true])
  })

  it('taps without a timing setup and steps entered one by one save nothing', () => {
    const b = book()
    const walk = walks(b, ['walk-80'], null)
    walk.lesson.stage()
    walk.run.play(walk.steps())
    walk.lesson.open()
    walk.run.play([3000, 3750])
    const echo = echoes(b)
    echo.lesson.stage()
    echo.lesson.stepwise()
    echo.run.play()
    echo.run.state.enter!([true, false, true, true])
    echo.run.play()
    expect(b.all()).toEqual([])
  })

  it('echoes: the first pattern and Two steps at a time are help', () => {
    const b = book()
    const { run, lesson } = echoes(b, [])
    lesson.stage()
    run.play([])
    expect(b.one()).toEqual(helped(without('Stage 3', false, ['1011'], ['missed'])))
    lesson.next()
    run.play([])
    expect(b.one()).toEqual({ game: 'Stage 3', day, right: false, help: true, review: false })
  })

  it.each(pitchStages)('%s: Again, Slower, Try again and the easier retry are help, the guide saves nothing', stage => {
    const b = book()
    const game = pitch(b, stage)
    const wrong = (right: number[]) => stage === 'Follow the tune' ? right.map(move => move ? -move : 1) : stage === 'Order the notes' ? right.reverse() : [1 - right[0]!]
    const full = { asked: expect.any(Array), slips: expect.any(Array) }
    game.lesson.stage()
    game.lesson.again()
    game.answer(wrong)
    expect(b.one()).toMatchObject({ right: false, help: true, ...full })
    game.lesson.tryAgain()
    game.answer(wrong)
    expect(b.all()).toHaveLength(2)
    expect(b.one()).toMatchObject({ right: false, help: true, ...full })
    game.lesson.next()
    game.answer()
    expect(b.one()).toEqual({ game: stage, day, right: true, help: true, review: false })
    game.state.slow = true
    game.lesson.stage()
    game.answer()
    game.state.slow = false
    expect(b.all().every(({ help }) => help)).toBe(true)
    game.lesson.stage()
    game.lesson.assist()
    game.listen()
    expect(b.all()).toHaveLength(4)

    game.lesson.recall(later)
    game.answer(wrong)
    expect(b.all().find(({ help }) => !help)).toMatchObject({ right: false, review: true, ...full })
    game.lesson.tryAgain()
    game.answer()
    expect(b.one()).toMatchObject({ right: true, help: true, review: true })
  })

  it.each(Object.keys(keyGames) as KeyGame[])('%s: Again, Slower and later answers of a review are help, the guide saves nothing', name => {
    const b = book()
    const { lesson, state, listen, confirm, notes } = keys(b, name)
    const answer = () => {
      listen()
      confirm(...solved[name](notes()))
    }
    const size = name === 'Named notes' ? 2 : 1
    lesson.stage()
    lesson.again()
    answer()
    state.slow = true
    lesson.stage()
    answer()
    state.slow = false
    expect(b.all()).toHaveLength(2 * size)
    expect(b.all().every(({ help, right, slips }) => help && right && !slips!.length)).toBe(true)
    lesson.stage()
    lesson.assist()
    listen()
    expect(b.all()).toHaveLength(2 * size)
  })

  // Day 3 of Scales and day 1 of the others ask for less than a round.
  const parts: Record<KeyGame, [Exercise['day'], (notes: readonly number[]) => KeyAnswer[], (notes: readonly number[]) => { asked: string[], slips: string[] }[]]> = {
    'Named notes': [7, ([one]) => [{ key: one, place: one === 60 ? 62 : 60 }, { key: 60 }], notes => notes.map((note, i) =>
      ({ asked: [letterOf(note), 'key', ...i ? [] : ['place']], slips: i ? note === 60 ? [] : ['key'] : ['place'] }))],
    Intervals: [1, ([, two]) => [{ key: two! + 1, name: 'major second' }], () => [{ asked: ['major second'], slips: ['key'] }]],
    'Blend or clash': [1, ([a, b]) => [{ name: effectOf(a!, b!) === 'blend' ? 'Clash' : 'Blend' }], ([a, b]) =>
      [effectOf(a!, b!) === 'blend' ? { asked: ['blend'], slips: ['blend > clash'] } : { asked: ['clash'], slips: ['clash > blend'] }]],
    'Settle the clash': [1, ([, moves]) => [{ key: moves }], () => [{ asked: expect.any(Array), slips: ['minor second'] }]],
    Scales: [3, notes => [{ keys: notes.map((note, i) => i === 5 ? note + 1 : note) }], () => [{ asked: ['step 6', 'step 7'], slips: ['step 6'] }]],
    'Major or minor': [1, notes => [{ name: title(other(qualityOf(notes))) }], notes =>
      [{ asked: [qualityOf(notes)], slips: [`${qualityOf(notes)} > ${other(qualityOf(notes))}`] }]],
    'Build the chord': [1, ([low, middle, top]) => [{ keys: [low!, middle! - 2, top!] }], () => [{ asked: ['middle note'], slips: ['middle note'] }]],
    'Chord changes': [1, ([, one, two]) => [{ keys: [two!, one!] }], ([, one, two]) => [{ asked: [`${one}`, `${two}`], slips: [`${one} > ${two}`, `${two} > ${one}`] }]],
  }
  const letterOf = (pitch: number) => 'CDEFG'[[60, 62, 64, 65, 67].indexOf(pitch)]!
  it.each(Object.keys(parts) as KeyGame[])('%s: a review saves what it asked for, and nothing for the guide', name => {
    const b = book()
    const { lesson, listen, confirm, notes } = keys(b, name)
    const [on, answers, wanted] = parts[name]
    lesson.recall({ day: on, step: 0 })
    listen()
    const heard = notes()
    confirm(...answers(heard))
    expect(b.all()).toEqual(wanted(heard).map(part => ({ game: name, day, right: !part.slips.length, help: false, review: true, ...part })))
    lesson.next()
    listen()
    lesson.assist()
    listen()
    expect(b.all().every(({ help }) => !help)).toBe(true)
  })

  it('Named notes, Intervals and Scales: first rounds and warm-ups are help with what went wrong', () => {
    const b = book()
    const make = { 'Named notes': NotesLesson, Intervals: IntervalsLesson, Scales: ScalesLesson }
    for (const name of ['Named notes', 'Intervals', 'Scales'] as const) {
      const { lesson, listen, confirm, notes } = keys(b, name, (garden, play, interruption, save, host) =>
        name === 'Intervals' ? new IntervalsLesson(garden, play, interruption, save as (saved: LeapProgress) => void, host) : new make[name as 'Scales'](garden, play, interruption, save, host))
      lesson.stage()
      listen()
      const heard = notes()
      if (name === 'Scales') {
        confirm({ name: title(qualityOf(heard)) }, { keys: scaleOf(heard[0]!, other(qualityOf(heard)) as 'major', 3) })
        expect(b.one()).toEqual(helped(without('Scales', false, [qualityOf(heard), 'step 2', 'step 3'], ['step 3'])))
      } else {
        confirm({ key: heard.at(-1)! - 1 })
        expect(b.one()).toEqual(helped(without(name, false, name === 'Intervals' ? ['major second'] : [letterOf(heard[0]!), 'key'], ['key'])))
      }
    }
  })

  it('the easier retries of the piano games save only right or not', () => {
    const b = book()
    const { lesson, listen, confirm, notes } = keys(b, 'Major or minor')
    for (const review of [false, true]) {
      if (review) lesson.recall(later)
      else lesson.stage()
      listen()
      confirm({ name: title(other(qualityOf(notes()))) })
      lesson.next()
      listen()
      confirm({ name: title(qualityOf(notes())) })
      expect(b.one()).toEqual({ game: 'Major or minor', day, right: true, help: true, review })
    }
  })

  it('the listening round of Blend or clash saves nothing', () => {
    const b = book()
    const trials = Array.from({ length: 6 }, (_, i) => ({ id: `blend-60-${i % 2 ? 61 : 67}/${i + 1}`, correct: true, independent: true, guided: false }))
    const { lesson, state, listen, confirm } = keys(b, 'Blend or clash', (garden, play, interruption, save, host) =>
      new BlendLesson(garden, play, interruption, save, host, { used: trials.map(({ id }) => id), trials, mastered: true, taught: 0, listened: 0 }))
    lesson.stage()
    listen()
    expect(state.caption).toContain('No score here')
    confirm({ name: 'Blend' })
    expect(b.all()).toEqual([])
  })
})

const answers = (n: number, change: (i: number) => Partial<Answer> = () => ({})): Answer[] =>
  Array.from({ length: n }, (_, i) => ({ day, right: true, help: false, review: false, asked: [], slips: [], ...change(i) }))
const alone = (all: Answer[], other: Answer[] = [], older = { right: 0, all: 0 }) =>
  ({ alone: { answers: all, older: { right: 0, all: 0 } }, helped: { answers: other, older } })
const allGames = Object.keys(patterns) as Game[]

it('keeps the latest answers in full, the others as totals, and stays under 500 KB', () => {
  expect(allGames).toHaveLength(18)
  expect(kept).toEqual({ alone: 100, helped: 50 })
  let saved: Saved['stats']
  const stats = new Stats({ get: () => undefined, set: (_name, value) => { saved = value as Saved['stats'] } }, now)
  const [tapped, performed] = [['missed', 'early', 'late', 'extra'], ['wrong', 'missed', 'extra', 'early', 'late']] as const
  // The longest answer of each game: what it asks for, then its slips.
  const longest: Record<Game, readonly [readonly string[], readonly string[]]> = {
    'Stage 1': [['clarinet', 'flute', 'window'], ['clarinet > flute', 'window']], 'Stage 2': [['80 bpm'], tapped], 'Stage 3': [['1011'], tapped],
    'Higher or lower': [['higher', 'neighbours'], ['neighbours']], 'Order the notes': [['neighbours', 'third', 'wider'], ['neighbours']],
    'Follow the tune': [['down', 'same'], ['down > same', 'same > down']], 'Named notes': [['C', 'key', 'name', 'place'], ['key', 'name', 'place']],
    Intervals: [['perfect fifth'], ['perfect fifth > major second', 'key']], 'Blend or clash': [['blend'], ['blend > clash']],
    'Settle the clash': [['major seventh', 'major second', 'minor second', 'tritone'], ['major seventh']], Scales: [['major', ...allSteps], ['major > minor', ...allSteps]],
    'Major or minor': [['major'], ['major > minor']], 'Build the chord': [['middle note', 'top note'], ['middle note', 'top note']],
    'Chord changes': [['1', '4', '5', '1'], ['1 > 4', '4 > 5', '5 > 1', '1 > 5']], 'Tune by ear': [['climb-60', 'timed'], [...performed, 'end early']],
    Songbook: [['twinkle', 'whole tune', 'timed'], performed], 'Add the chords': [['twinkle', '1', '4', '5'], ['1', '4', '5']], 'Lead the band': [['twinkle', 'timed'], performed],
  }
  for (const game of allGames) {
    const [asked, slips] = longest[game]
    for (let i = 0; i < 3000; i++) stats.add(game, { right: i % 3 === 0, help: i % 2 === 1, review: i >= 2800, asked, slips })
  }
  for (const game of allGames) {
    const { alone, helped } = saved![game]!
    expect([alone.answers.length, helped.answers.length]).toEqual([100, 50])
    // 2800 is the first of the latest 100 even numbers, 2901 of the latest 50 odd ones.
    expect(alone.answers.every(({ review, help }) => review && !help)).toBe(true)
    expect(alone.older).toEqual({ all: 1400, right: Array.from({ length: 1400 }, (_, i) => 2 * i).filter(i => i % 3 === 0).length })
    expect(helped.older).toEqual({ all: 1450, right: Array.from({ length: 1450 }, (_, i) => 2 * i + 1).filter(i => i % 3 === 0).length })
  }
  expect(JSON.stringify(saved).length).toBeLessThan(500_000)
})

it('writes nothing back after the site data is cleared', () => {
  const { items, store } = memory({ vibration: true })
  const stats = new Stats(store, now)
  stats.add('Songbook', { right: true, help: false, review: false })
  expect(items.size).toBe(1)
  items.clear()
  stats.add('Songbook', { right: true, help: false, review: false })
  expect(items.size).toBe(0)
})

describe('weak areas', () => {
  // `misses` of `n` answers in Keep the beat came late.
  const late = (n: number, misses: number) => answers(n, i => ({ slips: i < misses ? ['late'] : [] }))
  const texts = (saved: SavedStats) => weakAreas(saved).map(({ text }) => text)

  it('need 8 answers, 3 slips and a share of 30%, from both sides', () => {
    expect([latest, enough, mostWeak]).toEqual([20, 8, 3])
    for (const [n, misses, weak] of [[7, 7, false], [8, 3, true], [8, 2, false], [10, 3, true], [11, 3, false], [20, 6, true], [20, 5, false], [20, 7, true]] as const) {
      expect(texts({ 'Stage 2': alone(late(n, misses)) }), `${misses} of ${n}`).toEqual(
        weak ? [`You often tap late: in ${misses} of your latest ${n} rounds of Keep the beat.`] : [])
    }
  })

  it('look only at the latest 20 answers without help', () => {
    expect(texts({ 'Stage 2': alone([...late(10, 10), ...late(20, 0)]) })).toEqual([])
    expect(texts({ 'Stage 2': alone([...late(20, 0), ...late(20, 7)]) })).toEqual(['You often tap late: in 7 of your latest 20 rounds of Keep the beat.'])
    expect(texts({ 'Stage 2': alone([], late(20, 20)) })).toEqual([])
  })

  it('name a game without such a slip when fewer than 70% of 8 answers are right', () => {
    const plain = (n: number, right: number) => answers(n, i => ({ right: i < right, asked: undefined, slips: undefined }))
    for (const [n, right, weak] of [[7, 0, false], [8, 5, true], [8, 6, false], [10, 6, true], [10, 7, false], [20, 13, true], [20, 14, false]] as const) {
      expect(texts({ Intervals: alone(plain(n, right)) }), `${right} of ${n}`).toEqual(weak ? [`${right} of your latest ${n} answers in Intervals were right.`] : [])
    }
  })

  it('leave answers without a record of slips out of the base of a slip, but not out of a game', () => {
    const old = answers(12, () => ({ asked: undefined, slips: undefined }))
    expect(texts({ 'Stage 2': alone([...old, ...late(7, 7)]) })).toEqual([])
    expect(texts({ 'Stage 2': alone([...old, ...late(8, 3)]) })).toEqual(['You often tap late: in 3 of your latest 8 rounds of Keep the beat.'])
    const wrong = old.map(answer => ({ ...answer, right: false }))
    expect(weakAreas({ 'Stage 2': alone([...wrong, ...late(8, 0)]) })).toMatchObject([{ misses: 12, of: 20 }])
  })

  it('count a mix-up in both directions among the answers that asked for one of the two', () => {
    const asked = ['major third', 'minor third', 'major second', 'perfect fifth']
    const mixed = answers(20, i => ({ asked: [asked[i % 4]!], slips: i < 4 && i % 4 === 0 ? ['major third > minor third'] : i % 4 === 1 && i < 16 ? ['minor third > major third'] : [] }))
    expect(texts({ Intervals: alone(mixed) })).toEqual(['You mix up a major and a minor third: 5 of 10.'])
    // Two voices can only be mixed up in a round that has both.
    const voices = answers(20, i => ({ asked: ['flute', i < 12 ? 'clarinet' : 'trumpet', 'window'], slips: i < 5 ? ['flute > clarinet'] : [] }))
    expect(texts({ 'Stage 1': alone(voices) })).toEqual(['You mix up a flute and a clarinet: 5 of 12.'])
  })

  it('count early and late notes among the takes with timing', () => {
    const played = answers(20, i => ({ asked: ['twinkle', ...i < 10 ? ['timed'] : []], slips: i < 3 ? ['late'] : [] }))
    expect(texts({ Songbook: alone(played) })).toEqual(['You often start a note too late: in 3 of your latest 10 takes of Songbook with timing.'])
  })

  it('come in the order of their share, then of their answers, one for each game and three at most', () => {
    const slips = (n: number, misses: number, ...kinds: string[]) => answers(n, i => ({ asked: ['timed'], slips: i < misses ? kinds : [] }))
    const saved: SavedStats = {
      'Stage 2': alone(slips(10, 5, 'late')), 'Stage 3': alone([...slips(12, 6, 'early'), ...slips(4, 4, 'missed')].slice(0, 12)),
      Songbook: alone(slips(10, 9, 'wrong')), 'Lead the band': alone(slips(20, 10, 'extra')), 'Tune by ear': alone(slips(10, 3, 'wrong')),
    }
    expect(weakAreas(saved).map(({ game, misses, of }) => [game, misses, of])).toEqual([['Songbook', 9, 10], ['Lead the band', 10, 20], ['Stage 3', 6, 12]])
    const both = answers(10, i => ({ slips: [...i < 4 ? ['early'] : [], ...i < 6 ? ['missed'] : []] }))
    expect(texts({ 'Stage 2': alone(both) })).toEqual(['You often miss a step: in 6 of your latest 10 rounds of Keep the beat.'])
  })

  it('have a sentence for every kind of slip', () => {
    const sentence = (game: Game, asked: string[], slip: string) => {
      const found = texts({ [game]: alone(answers(10, i => ({ asked, slips: i < 4 ? [slip] : [] }))) })
      expect(found, `${game}: ${slip}`).toHaveLength(1)
      return found[0]
    }
    const often = (game: Game, asked: string[], slip: string, says: string, rounds: string) =>
      expect(sentence(game, asked, slip)).toBe(`You often ${says}: in 4 of your latest 10 ${rounds}.`)
    const mixed = (game: Game, a: string, b: string, named: string) => {
      for (const [asked, chosen] of [[a, b], [b, a]] as const) expect(sentence(game, game === 'Stage 1' ? [a, b] : [asked], `${asked} > ${chosen}`)).toBe(`You mix up ${named}: 4 of 10.`)
    }
    let read = 0
    const count = (n: number, run: () => void) => { run(); read += n }
    count(5, () => {
      often('Stage 1', ['window'], 'window', 'pick the wrong window', 'rounds of Find the bird with two windows')
      for (const [a, b] of [['flute', 'trumpet'], ['flute', 'violin'], ['violin', 'trumpet'], ['flute', 'clarinet']] as const) mixed('Stage 1', a, b, `a ${a} and a ${b}`)
    })
    count(8, () => {
      for (const [game, rounds, step] of [['Stage 2', 'rounds of Keep the beat', 'step'], ['Stage 3', 'rounds of Echo the rhythm', 'knock']] as const) {
        for (const [slip, says] of [['early', 'tap early'], ['late', 'tap late'], ['missed', `miss a ${step}`], ['extra', 'add an extra tap']] as const) often(game, [], slip, says, rounds)
      }
    })
    count(6, () => {
      for (const [gap, notes] of [['neighbours', 'two neighbouring notes'], ['third', 'two notes a third apart'], ['wider', 'two notes that are far apart']] as const) {
        often('Higher or lower', [gap], gap, `mix up ${notes}`, 'rounds of Higher or lower with this distance')
        often('Order the notes', [gap], gap, `swap ${notes}`, 'rounds of Order the notes with this distance')
      }
    })
    count(3, () => {
      mixed('Follow the tune', 'up', 'down', 'a move up and a move down')
      mixed('Follow the tune', 'up', 'same', 'a move up and a repeated note')
      mixed('Follow the tune', 'down', 'same', 'a move down and a repeated note')
    })
    count(3, () => {
      for (const [slip, name] of [['key', 'key'], ['name', 'name'], ['place', 'staff place']] as const) often('Named notes', [slip], slip, `pick a wrong ${name}`, 'notes of Named notes')
    })
    count(7, () => {
      often('Intervals', ['major second'], 'key', 'pick a wrong second key', 'rounds of Intervals')
      mixed('Intervals', 'major third', 'minor third', 'a major and a minor third')
      mixed('Intervals', 'major second', 'major third', 'a major second and a major third')
      mixed('Intervals', 'major second', 'minor third', 'a major second and a minor third')
      for (const leap of ['major second', 'major third', 'minor third']) mixed('Intervals', leap, 'perfect fifth', `a ${leap} and a perfect fifth`)
    })
    count(1, () => mixed('Blend or clash', 'blend', 'clash', 'a blend and a clash'))
    count(4, () => {
      for (const size of ['minor second', 'major second', 'tritone', 'major seventh']) often('Settle the clash', [size], size, `leave a clash of a ${size}`, 'rounds of Settle the clash')
    })
    count(8, () => {
      mixed('Scales', 'major', 'minor', 'a major and a minor scale')
      for (const step of allSteps) often('Scales', [step], step, `play a wrong ${step}`, 'rounds of Scales with this step')
    })
    count(1, () => mixed('Major or minor', 'major', 'minor', 'a major and a minor chord'))
    count(2, () => { for (const note of ['middle note', 'top note']) often('Build the chord', [note], note, `miss the ${note}`, 'rounds of Build the chord') })
    count(3, () => {
      mixed('Chord changes', '1', '4', 'the chords Home and 4')
      mixed('Chord changes', '1', '5', 'the chords Home and 5')
      mixed('Chord changes', '4', '5', 'the chords 4 and 5')
    })
    count(17, () => {
      for (const game of takeGames) {
        for (const [slip, says] of [['wrong', 'play a wrong note'], ['missed', 'leave out a note'], ['extra', 'add an extra note']] as const) often(game, [], slip, says, `takes of ${game}`)
        for (const when of ['early', 'late']) often(game, ['timed'], when, `start a note too ${when}`, `takes of ${game} with timing`)
      }
      for (const when of ['early', 'late']) often('Tune by ear', ['timed'], `end ${when}`, `let go of the last note too ${when}`, 'takes of Tune by ear with timing')
    })
    count(3, () => {
      for (const [step, name] of [['1', 'Home'], ['4', '4'], ['5', '5']] as const) often('Add the chords', [step], step, `choose the chord ${name} where it does not fit`, 'rounds of Add the chords')
    })
    expect(read).toBe(allGames.reduce((sum, game) => sum + patterns[game].length, 0))
  })
})

describe('the page', () => {
  const lines = (saved: SavedStats, name: string) => resultsOf(saved).skills.flatMap(({ games }) => games).find(game => game.name === name)!.lines

  it('has the seven skills with the 18 games in their order', () => {
    expect(resultsOf({}).skills.map(({ name, games }) => [name, games.map(({ name }) => name)])).toEqual([
      ['Voices', ['Find the bird']], ['Beat and rhythm', ['Keep the beat', 'Echo the rhythm']],
      ['Pitch', ['Higher or lower', 'Order the notes', 'Follow the tune']], ['Notes and intervals', ['Named notes', 'Intervals']],
      ['Blend', ['Blend or clash', 'Settle the clash']], ['Scales and chords', ['Scales', 'Major or minor', 'Build the chord', 'Chord changes']],
      ['Tunes', ['Tune by ear', 'Songbook', 'Add the chords', 'Lead the band']],
    ])
  })

  it('says when there are not enough rounds and when nothing is weak', () => {
    expect(notEnough).toBe('Not enough rounds yet')
    expect(resultsOf({}).note).toBe('Not enough rounds yet.')
    expect(resultsOf({ Scales: alone(answers(7, () => ({ right: false }))) }).note).toBe('Not enough rounds yet.')
    expect(resultsOf({ Scales: alone(answers(8)) })).toMatchObject({ weak: [], note: 'No weak area stands out.' })
    expect(resultsOf({ Scales: alone(answers(8, () => ({ right: false }))) })).toMatchObject({ weak: [{ game: 'Scales' }], note: undefined })
    expect(lines({}, 'Scales')).toEqual(['0 answers without help. Not enough rounds yet.'])
    expect(lines({ Scales: alone(answers(7)) }, 'Scales')[0]).toBe('7 of the latest 7 right. Not enough rounds yet.')
    expect(lines({ Scales: alone(answers(8)) }, 'Scales')[0]).toBe('8 of the latest 8 right.')
  })

  it('sums the latest 20 of each game of a skill', () => {
    const saved: SavedStats = { 'Stage 2': alone([...answers(5, () => ({ right: false })), ...answers(20)]), 'Stage 3': alone(answers(4, i => ({ right: !i }))) }
    expect(resultsOf(saved).skills.map(({ text }) => text).slice(0, 2)).toEqual(['0 answers without help. Not enough rounds yet.', '21 of 24 right without help.'])
    expect(resultsOf({ 'Stage 2': alone(answers(4)), 'Stage 3': alone(answers(3)) }).skills[1]!.text).toBe('7 of 7 right without help. Not enough rounds yet.')
    expect(resultsOf({ 'Stage 2': alone(answers(4)), 'Stage 3': alone(answers(4)) }).skills[1]!.text).toBe('8 of 8 right without help.')
  })

  it('compares with the 20 answers before only when both groups have 8', () => {
    for (const [n, text] of [[27, '20 of the latest 20 right.'], [28, '20 of the latest 20 right. 8 of the 8 before them.'], [70, '20 of the latest 20 right. 20 of the 20 before them.']] as const) {
      expect(lines({ Scales: alone(answers(n)) }, 'Scales')[0]).toBe(text)
    }
  })

  it('shows the day of the latest answer if it is known, and help on its own line', () => {
    const old = answers(3, () => ({ day: undefined }))
    expect(lines({ Scales: alone(old) }, 'Scales')).toHaveLength(1)
    expect(lines({ Scales: alone(old, answers(2, i => ({ day: '2026-12-25', help: true, right: !i })), { right: 5, all: 9 }) }, 'Scales').slice(1)).toEqual([
      'Latest answer: 25 December 2026.', 'With help: 6 of 11 right.'])
  })
})

it('changes no goal, count, step, example or review date', () => {
  const play = (saving: boolean) => {
    // The same chance in both runs.
    let seed = 7
    vi.spyOn(Math, 'random').mockImplementation(() => (seed = seed * 16807 % 2147483647) / 2147483647)
    const { store, read } = memory()
    const stats = new Stats(store, now)
    const reviews = new Reviews(schedules => store.set('reviews', schedules), undefined, now)
    const answered = saving ? (game: Game, answer: Answered) => stats.add(game, answer) : () => {}
    const host = { go() {}, played() {}, answered, completed: (stage: Stage) => reviews.completed(stage), recalled: (stage: Stage, success: boolean) => reviews.recalled(stage, success) }
    for (const name of Object.keys(keyGames) as KeyGame[]) {
      const game = keysOpen<KeyProgress>((garden, play, interruption, save) => keyGames[name](garden, play, interruption, value => {
        store.set('notes', value)
        save(value)
      }, { ...host, prepare() {} }))
      for (let i = 0; i < 14; i++) {
        game.lesson.stage()
        game.listen()
        if (game.state.caption.includes('No score here')) game.confirm({ name: 'Blend' })
        else game.confirm(...(i % 4 === 3 && name === 'Major or minor' ? [{ name: 'Major' }] : solved[name](notesIn(game.state.saved!))))
      }
      store.set(({ 'Named notes': 'notes', Intervals: 'intervals', 'Blend or clash': 'blend', 'Settle the clash': 'settle', Scales: 'scales',
        'Major or minor': 'chords', 'Build the chord': 'build', 'Chord changes': 'changes' } as const)[name], game.state.saved as LeapProgress & { listened: number })
    }
    const ear = tunesOpen<EarProgress, EarLesson>((garden, tuneHost, interruption, save) =>
      new EarLesson(garden, Object.assign(tuneHost, host), interruption, value => {
        store.set('ear', value)
        save(value)
      }, undefined, now))
    ear.lesson.stage()
    for (let i = 0; i < 6; i++) {
      ear.play()
      ear.perform(i === 3 ? [] : melody('Tune by ear', ear))
      ear.play()
      ear.lesson.stage()
    }
    vi.restoreAllMocks()
    return read()
  }
  const { stats, ...saved } = play(true)
  expect(Object.keys(stats!)).toHaveLength(9)
  const plain = play(false)
  expect(plain.stats).toBeUndefined()
  expect(saved).toEqual(plain)
  expect(Object.keys(saved.reviews!)).toHaveLength(9)
})
