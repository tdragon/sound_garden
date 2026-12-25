import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GardenAudio } from '../src/audio'
import type { KeyAnswer } from '../src/garden'
import { Interruption } from '../src/interruption'
import { catalogs, textAt, type Language, type Line, type Texts } from '../src/language'
import type { Count } from '../src/lessons/assessment'
import { BlendLesson } from '../src/lessons/blend'
import { MajorMinorLesson } from '../src/lessons/chords'
import { effectOf, leapOf, qualityOf, readPitch } from '../src/lessons/examples'
import { IntervalsLesson } from '../src/lessons/intervals'
import { NotesLesson, type KeyHost, type KeyLesson, type KeyProgress } from '../src/lessons/notes'
import { PitchLesson, solution, type PitchGarden, type PitchProgress } from '../src/lessons/pitch'
import { ScalesLesson } from '../src/lessons/scales'
import { onePhrase, SongbookLesson, tunes, wholeTune, type SongbookProgress } from '../src/lessons/songbook'
import { EarLesson, type EarProgress } from '../src/lessons/tunes'
import { key, Store, type Saved } from '../src/progress'
import type { TuneNote } from '../src/scoring'
import type { Answered } from '../src/stats'
import { en } from '../src/texts/en'
import { plural, ru } from '../src/texts/ru'
import { keysOpen, notesOf, said, seeded, speakIn, tunesOpen } from './lesson'
import { latinIn } from './russian'

afterEach(() => {
  speakIn('en')
  vi.restoreAllMocks()
})

// For each argument of a text the values to try, so that every value a sentence inserts changes at least once.
type Tries<T> = T extends (...values: infer Values) => string ? { [I in keyof Required<Values>]: readonly Values[I & keyof Values][] }
  : T extends string ? never : { [Key in keyof T as T[Key] extends string ? never : Tries<T[Key]> extends Record<string, never> ? never : Key]: Tries<T[Key]> }
type Partly<T> = T extends readonly unknown[] ? T : { [Key in keyof T]?: Partly<T[Key]> }

const names = ['C', 'F♯', 'E♭', 'C♯ D♭'] as const
const few = [1, 2, 3] as const
const numbers = [1, 2, 5, 11, 21, 22] as const
const of = [30, 40] as const
const sung = [60, 62, 64, 67, 69, 72] as const
const sides = [0, 1] as const
const moves = [[1, 1], [1, 0], [0, -1], [-1, 1], [0, 0]] as const
const chosen = [undefined, 0, 1] as const
const qualities = ['major', 'minor'] as const
const triads = [['C', 'E', 'G'], ['A', 'C♯', 'E']] as const
const lengths = [3, 5, 8] as const
const yes = [true, false] as const
const words = ['раз', 'два'] as const
const creatures = ['whistle', 'buzz', 'woodpecker'] as const
const games = ['Stage 1', 'Stage 2', 'Scales', 'Songbook'] as const
const slips = (kinds: readonly ('none' | 'extra' | 'double' | 'missing' | 'displaced' | 'drift')[]) => kinds.flatMap(kind =>
  (kind === 'none' ? [1] : [1, 2, 3, 4]).flatMap(step => (kind === 'displaced' || kind === 'drift' ? yes : [false]).map(early => ({ kind, step, early, afterRest: false }))))
const base = { size: 10, required: 8, right: 3, needed: 5, left: 6, mastered: false }
const counts: Count[] = [base, { ...base, right: 1 }, { ...base, needed: 1 }, { ...base, left: 21, needed: 2 }, { ...base, left: 2 }, { ...base, left: 1 }, { ...base, last: 4 },
  { ...base, size: 6, mastered: true }, { ...base, unit: 'note' as const }, { ...base, unit: 'note' as const, left: 2 }]

const tries: Partly<Tries<Texts>> = {
  note: { said: [names], label: [names], drawn: [names], high: [['C', 'G'], [4, 5]], highLabel: [['C', 'G'], [4, 5]] },
  garden: {
    steps: [[4, 8], [[], [1], [1, 3]]], mutePart: [creatures], unmutePart: [creatures], birdPlace: [['Leaf', 'Star', 'Berry', 'Shell'], few, [3, 4]],
    whiteKey: [few], blackKey: [few], staffPlace: [few], staffNote: [[60, 62, 64, 65, 67]], box: [few], boxChord: [[1, 4, 5]], boxMisses: [[[1], [4, 5]]], boxSteps: [[[1], [4, 5]]],
    notesSoFar: [[0, 1, 2], [3, 5]], chordsSoFar: [[[], [1], [1, 4]], [3, 4]],
  },
  common: { stepUp: [few, words], stepDown: [few, words] },
  next: { phrase: [few] },
  count: { text: [counts], card: [counts.map(({ last: _, ...count }) => count)] },
  map: { review: [['Stage 1', 'Scales']], start: [games] },
  timing: { step: [few] },
  birds: {
    window: [sides], sang: [names], difference: [['D', 'E'], ['flute', 'clarinet', 'violin', 'trumpet'], ['maraca', 'flute', 'trumpet']],
    bothWrong: [sides], windowWrong: [sides], onlyWindowWrong: [sides], silence: [sides],
  },
  pitch: {
    pair: [['higher', 'lower'], sides, sung, sung, chosen], row: [[[60, 62, 64], [67, 69, 72]]], rowWrong: [sung, sung], tune: [moves], bothWrong: [moves],
    moveWrong: [sides, [1, 0, -1], [60, 62], [60, 62]], pairDrawn: [sung, sung, chosen],
    rowDrawn: [[[['Leaf', 60], ['Star', 62]], [['Star', 62], ['Leaf', 64]]], [undefined, [['Berry', 60], ['Shell', 62]]]],
    tuneDrawn: [[[60, 62, 64], [72, 69, 67]], moves, [undefined, ...moves]], which: [['higher', 'lower']],
  },
  taps: { graph: [[[], [1], [1, 3, 4]], [[], ...(['on time', 'early', 'late', 'missed', 'extra', 'tap'] as const).map(kind => [{ kind, step: 2 }]), [{ kind: 'late', step: 3 }]]] },
  pulse: { slip: [slips(['none', 'extra', 'missing', 'displaced', 'drift'])] },
  rhythm: { slip: [[...slips(['none', 'extra', 'double', 'missing', 'displaced', 'drift']), { kind: 'missing', step: 3, early: false, afterRest: true }]] },
  named: {
    mysteryMissed: [yes],
    explain: [[
      [{ note: 'C', slips: [] }], [{ note: 'D', slips: [['key', 'E']] }], [{ note: 'C', slips: [] }, { note: 'D', slips: [] }],
      [{ note: 'C', slips: [['key', 'D'], ['name', 'E'], ['place', 'F']] }, { note: 'G', slips: [['name', 'A']] }], [{ note: 'C', slips: [] }, { note: 'D', slips: [['place', 'G']] }],
    ], yes],
    staff: [[[{ note: 'C', pitch: 60 }], [{ note: 'D', pitch: 62, place: 64 }], [{ note: 'C', pitch: 60 }, { note: 'G', pitch: 67, place: 65 }]]],
  },
  intervals: {
    part: [[1, 2]], second: [[5, 7], [6, 8]], which: [['major second', 'perfect fifth', 'major third', 'minor third']],
    easier: [sides, ['major second', 'perfect fifth']], easierWrong: [sides, sides, ['major second', 'minor third']], firstMissed: [yes],
    explain: [['C', 'F'], ['D', 'G'], ['major second', 'perfect fifth'], [undefined, { key: 'C♯ D♭' }, { name: 'minor third' }, { key: 'E', name: 'major third' }]],
  },
  blend: {
    pairClashes: [sides, ['C', 'D'], ['C♯', 'G']], differs: [['C', 'D'], ['F', 'G'], ['perfect fourth', 'minor seventh']],
    explain: [['C', 'D'], ['G', 'E♭'], ['blend', 'clash'], ['octave', 'perfect fifth', 'tritone', 'minor second']],
  },
  settle: { solution: [names, ['D', 'G'], ['E', 'A'], yes], right: [names, ['D', 'G'], ['E', 'A'], yes], wrong: [['C', 'F'], ['D', 'G'], ['E', 'A'], ['B', 'C♯ D♭'], yes] },
  scales: {
    warm: [lengths], start: [lengths], play: [lengths], nowPlay: [lengths], opened: [[5, 8]], opens: [[5, 8]], step: [few, qualities], solution: [['C', 'F♯'], qualities, triads],
    explain: [yes.flatMap(naming => yes.flatMap(building => !naming && !building ? [] : qualities.flatMap(quality => (['C', 'A'] as const).flatMap(root =>
      [undefined, quality === 'major' ? 'minor' as const : 'major' as const].filter(called => naming || !called).flatMap(called =>
        [undefined, { steps: [3], mine: 'E', right: 'F' }, { steps: [2, 7], mine: 'C♯ D♭', right: 'D' }].filter(slip => building || !slip).map(slip =>
          ({ root, quality, notes: ['C', 'D', 'E'], naming, building, called, slip })))))))],
  },
  chords: {
    written: [qualities, triads], was: [['C', 'A'], qualities, triads], chose: [['C', 'A'], qualities, triads, qualities, ['E♭', 'E']],
    played: [['C', 'A'], qualities, triads, [['F'], ['F', 'C♯ D♭']], [['E'], ['E', 'G']]], turned: [qualities, ['E', 'E♭'], ['D', 'F'], [['C', 'G'], ['A', 'B']], [undefined, ['D♯', 'G♯'], ['A♭', 'B♭']]],
    order: [[2, 3, 4]], nth: [few, ['F', 'G']], yourNth: [few, ['F', 'G']], ordered: [[['C', 'F'], ['C', 'G', 'C']], [[1, 4], [1, 5, 1]]],
    disordered: [[['C', 'F'], ['D', 'G', 'A']], few, [['F', 4], ['G', 5]], [['F', 4], ['G', 5]]],
  },
  takes: {
    count: [few], letGo: [['early', 'late']], expected: [[['C', 'D'], ['E', 'F', 'G']]],
    slip: [(['wrong', 'missed', 'early', 'late', 'extra'] as const).flatMap(kind => [undefined, 2].flatMap(phrase => (kind === 'extra' ? [0, 3] : [1, 3]).flatMap(note =>
      (['D', 'G'] as const).map(other => ({ kind, phrase, note, name: kind === 'wrong' ? 'C' : other, mine: other })))))],
  },
  songbook: {
    learned: [numbers, of], phrases: [numbers, of], pickPhrase: [words], listenWhole: [words], listenPhrase: [few], listenHalf: [few], count: [numbers, of, [0, 1], [5, 6]],
  },
  harmony: { done: [numbers, of], choose: [words], wrong: [numbers] },
  band: { done: [numbers, of], listen: [words], listenPhrase: [few] },
  concert: { wrong: [[['whistle'], ['buzz'], ['whistle', 'buzz']], yes] },
  mixer: { trying: [creatures], fresh: [[['whistle'], ['buzz', 'woodpecker']]], willTry: [creatures], willChange: [creatures], keeps: [creatures] },
  slide: { hertz: [[3, 440]], apart: [[3, 21]] },
  hidden: {
    found: [[[{ n: 1, letter: 'C', octave: 4 }], [{ n: 2, letter: 'C', octave: 5 }, { n: 4, letter: 'E', octave: 5 }]]], notes: [words, ['три', 'четыре']],
    touch: [['match', 'rub'], few, words, few, ['три', 'четыре']], drawing: [words, ['три', 'четыре'], [['а'], ['а', 'б']]],
  },
  results: {
    often: [words, [3, 4], of, ['три', 'четыре']], mixUp: [words, [3, 4], of], fewRight: [numbers, of, games], latest: [numbers, of], before: [numbers, of],
    day: [[2025, 2026], [1, 3, 5, 12], [2, 25]], helped: [numbers, of], skill: [numbers, of], wrongStep: [few], leftClash: [['minor second', 'tritone', 'major seventh']],
    misplaced: [['1', '4', '5']], rounds: [games], distance: [games], takes: [games], timedTakes: [games],
    voices: [['flute', 'clarinet', 'violin'], ['trumpet', 'maraca']], leaps: [['major second', 'major third'], ['minor third', 'perfect fifth']], chords: [['1', '4'], ['4', '5']],
  },
}

type Leaf = string | ((...values: unknown[]) => string)
function leaves(part: object, path = ''): [string, Leaf][] {
  return Object.entries(part).flatMap(([name, value]): [string, Leaf][] =>
    typeof value === 'object' ? leaves(value, `${path}${name}.`) : [[path + name, value as Leaf]])
}
const product = (lists: readonly (readonly unknown[])[]) => lists.reduce<unknown[][]>((all, list) => all.flatMap(values => list.map(value => [...values, value])), [[]])

describe('the two catalogs', () => {
  const [english, russian] = [leaves(en), new Map(leaves(ru))]

  it('have the same keys, and no text is empty', () => {
    expect([...russian.keys()].sort()).toEqual(english.map(([path]) => path).sort())
    for (const [path, text] of english) {
      const other = russian.get(path)!
      expect(typeof other, path).toBe(typeof text)
      for (const one of [text, other]) if (typeof one === 'string') expect(one.trim(), path).not.toBe('')
      if (typeof other === 'string') expect(latinIn(other), path).toEqual([])
    }
  })

  it('insert the same values', () => {
    let checked = 0
    for (const [path, text] of english) {
      if (typeof text === 'string') continue
      const lists = path.split('.').reduce<unknown>((part, name) => (part as Record<string, unknown> | undefined)?.[name], tries) as readonly (readonly unknown[])[] | undefined
      expect(lists, `${path} has values to try`).toBeDefined()
      const all = product(lists!)
      const [one, two] = [text, russian.get(path) as typeof text].map(say => all.map(values => say(...values))) as [string[], string[]]
      for (const [i, value] of one.entries()) {
        const where = `${path}(${JSON.stringify(all[i])}): ${value} / ${two[i]}`
        expect(two[i]!.trim(), where).not.toBe('')
        expect(latinIn(two[i]!), where).toEqual([])
        expect(two[i], where).not.toMatch(/undefined|NaN|\[object/)
        // A pair of values that English tells apart is told apart in Russian too, and the other way round.
        expect(two.indexOf(two[i]!), where).toBe(one.indexOf(value))
        if (!octaves.includes(path)) expect(numbersIn(two[i]!), where).toEqual(numbersIn(value))
      }
      checked++
    }
    expect(checked).toBeGreaterThan(100)
  })

  // Russian names an octave with words.
  const octaves = ['note.high', 'note.highLabel', 'hidden.found']
  // Month names, the word for 1 and an octave number are written differently.
  const numbersIn = (text: string) => [...new Set(text.match(/\d+/g))].filter(digits => digits !== '1').sort()

  it('have Russian forms for 1, 2, 5, 11, 21 and 22', () => {
    const forms = ['ответ', 'ответа', 'ответов'] as const
    expect([1, 2, 5, 11, 21, 22, 0, 12, 14, 25, 101, 111].map(n => `${n} ${plural(n, forms)}`)).toEqual(
      ['1 ответ', '2 ответа', '5 ответов', '11 ответов', '21 ответ', '22 ответа', '0 ответов', '12 ответов', '14 ответов', '25 ответов', '101 ответ', '111 ответов'])
    expect(ru.results.day(2026, 3, 2)).toContain('2 марта 2026 г.')
  })

  it('hold every text that index.html names', () => {
    const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
    const paths = [...page.matchAll(/data-(?:text|label)="([^"]+)"/g)].map(match => match[1]!)
    expect(paths.length).toBeGreaterThan(50)
    for (const path of paths) for (const t of [en, ru]) expect(typeof textAt(t, path), path).toBe('string')
    expect(page).toContain('<html lang="ru">')
    expect(page).toContain(`<title>${ru.title}</title>`)
  })
})

it('no game compares a text that is shown', () => {
  const folder = new URL('../src/', import.meta.url)
  const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter(file => file.endsWith('.ts') && !file.startsWith('texts'))
  expect(files.length).toBeGreaterThan(30)
  // Shown words start with a capital letter. So do the ids of activities, verdicts and birds.
  const ids = new Set<string>([en.names, en.garden.verdicts, en.marks].flatMap(part => Object.keys(part)))
  const shown = new Set(leaves(en).flatMap(([path, text]) => typeof text === 'string' && /^[A-Z]/.test(text) && !path.startsWith('shortcuts.') && !ids.has(text) ? [text] : []))
  expect(['All tunes', 'Blend', 'Clash', 'First', 'Second', 'Major', 'Minor', 'C to G'].filter(word => !shown.has(word))).toEqual([])
  for (const file of files) {
    const text = readFileSync(new URL(file, folder), 'utf8')
    expect(text, file).not.toMatch(/(?:===|!==|==|!=)\s*(?:t\.|texts\(\)|say\()|\.textContent\s*(?:===|!==)\s*['"`]/)
    for (const [, single, back] of text.matchAll(/(?:===|!==|case)\s*(?:'([^'\n]+)'|`([^`\n]+)`)/g)) {
      const word = single ?? back!
      expect(shown.has(word), `${file} compares “${word}”`).toBe(false)
    }
  }
})

// Plays the same rounds in both languages with the same chance. The answers are picked by the words on the buttons.
function inBoth<Result>(play: (t: Texts) => Result) {
  const [english, russian] = (['en', 'ru'] as Language[]).map(language => {
    speakIn(language)
    vi.spyOn(Math, 'random').mockImplementation(seeded(11))
    return play(catalogs[language])
  }) as [Result, Result]
  return { english, russian }
}

interface Round { verdict: string, saved: unknown, marks: unknown, text: string }
function same(play: (t: Texts) => { rounds: Round[], answers: Answered[] }) {
  const { english, russian } = inBoth(play)
  const facts = ({ rounds, answers }: typeof english) => ({ answers, rounds: rounds.map(({ text: _, ...round }) => round) })
  expect(facts(russian)).toEqual(facts(english))
  expect(new Set(english.rounds.map(({ verdict }) => verdict))).toEqual(new Set(['Right', 'Not quite']))
  expect(english.answers.length).toBeGreaterThan(0)
  english.rounds.forEach(({ text }, i) => {
    expect(text).toMatch(/[a-z]/i)
    expect(russian.rounds[i]!.text).toMatch(/[а-яё]/i)
    expect(russian.rounds[i]!.text).not.toMatch(/[a-z]/i)
  })
}

const notesIn = ({ used }: KeyProgress) => used.at(-1)!.split('/')[0]!.split('-').map(Number).filter(note => !Number.isNaN(note))
type Make = (...args: Parameters<Parameters<typeof keysOpen<KeyProgress>>[0]>) => KeyLesson
const done: KeyProgress = { used: [], trials: [], mastered: false, taught: 5 }

function piano(make: Make, answer: (notes: readonly number[], right: boolean, t: Texts) => (Omit<KeyAnswer, 'name'> & { word?: string })[]) {
  return (t: Texts) => {
    const answers: Answered[] = []
    const game = keysOpen<KeyProgress>((garden, play, interruption, save, host) =>
      make(garden, play, interruption, save, Object.assign(host, { answered: (_: unknown, answer: Answered) => { answers.push(answer) } }) as KeyHost))
    const rounds = [true, false, true, true, false].map((right): Round => {
      game.lesson.stage()
      game.listen()
      for (const { word, ...keys } of answer(notesIn(game.state.saved!), right, t)) {
        const name = word === undefined ? undefined : game.state.view!.names!.choices.find(({ text }) => text === word)!.id
        game.confirm({ ...keys, ...name === undefined ? {} : { name } })
      }
      const marks = game.state.view?.marks
      return { verdict: game.state.verdict, saved: game.state.saved, marks: marks?.keys, text: game.state.result.text }
    })
    return { rounds, answers }
  }
}
const letters: Record<number, string> = { 60: 'C', 62: 'D', 64: 'E', 65: 'F', 67: 'G' }
const other = <T>(id: T, one: T, two: T) => id === one ? two : one

describe('the same answers in Russian and in English get the same verdict and the same save in', () => {
  it('Named notes', () => same(piano((...args) => new NotesLesson(...args, done), (notes, right, t) => notes.map((pitch, i) => {
    const given = right || i ? pitch : pitch === 60 ? 62 : 60
    return { key: pitch, word: t.note.said(letters[given]!), place: pitch }
  }))))

  it('Intervals', () => same(piano((...args) => new IntervalsLesson(...args, { ...done, second: [] }), (notes, right, t) =>
    [{ key: notes[1]!, word: t.distances[right ? leapOf(notes) : other(leapOf(notes), 'major second', 'perfect fifth')] }])))

  it('Blend or clash', () => same(piano((...args) => new BlendLesson(...args, { ...done, listened: 0 }), ([a, b], right, t) =>
    [{ word: t.answers[(effectOf(a!, b!) === 'blend') === right ? 'blend' : 'clash'] }])))

  it('Scales', () => same(piano((...args) => new ScalesLesson(...args, done), (notes, right, t) =>
    [{ word: t.quality[right ? qualityOf(notes) as 'major' : other(qualityOf(notes), 'major', 'minor') as 'major'] }, { keys: [...notes] }])))

  it('Major or minor', () => same(piano((...args) => new MajorMinorLesson(...args, done), (notes, right, t) =>
    [{ word: t.quality[right ? qualityOf(notes) as 'major' : other(qualityOf(notes), 'major', 'minor') as 'major'] }])))

  it('Follow the tune', () => same(() => {
    const [answers, rounds]: [Answered[], Round[]] = [[], []]
    const state = { cues: [] as { draw?: () => void }[], verdict: '', text: '', saved: undefined as PitchProgress | undefined }
    const none = () => {}
    const garden: PitchGarden = {
      showPair: none, showBoard: none, ask: none, caption: none, picture: none, slow: false,
      verdict(verdict) { state.verdict = verdict }, result(text) { state.text = said(text) ?? '' },
    }
    const lesson = new PitchLesson('Follow the tune', garden, cues => { state.cues = cues }, new Interruption({ pause: none } as GardenAudio), saved => { state.saved = structuredClone(saved) },
      { go: none, completed: none, recalled: () => false, answered: (_, answer) => { answers.push(answer) } })
    for (const right of [true, false, true, true, false]) {
      lesson.stage()
      for (const cue of state.cues) cue.draw?.()
      const moves = solution('Follow the tune', readPitch(state.saved!.used.at(-1)!))
      lesson.confirm(right ? moves : moves.map(move => move ? -move : 1))
      for (const cue of state.cues) cue.draw?.()
      rounds.push({ verdict: state.verdict, saved: state.saved, marks: undefined, text: state.text })
    }
    // An up or a down that was mixed up keeps the ids of older saves.
    expect(answers.flatMap(({ slips }) => slips).every(slip => /^(up|same|down) > (up|same|down)$/.test(slip ?? ''))).toBe(true)
    return { rounds, answers }
  }))

  it('Songbook', () => same(t => {
    const answers: Answered[] = []
    const game = tunesOpen<SongbookProgress, SongbookLesson>((garden, host, interruption, save) => new SongbookLesson(garden, Object.assign(host, { answered: (_: unknown, answer: Answered) => { answers.push(answer) } }), interruption, save, {}))
    // Picks a line of the list by its words.
    const pick = (title: string) => game.lesson.pick(game.state.view!.songs!.findIndex(song => song.title === title))
    const [, mary] = tunes as [typeof tunes[number], typeof tunes[number]]
    const wrong = (notes: readonly TuneNote[]) => notes.map((note, i) => i === 1 ? { ...note, pitch: note.pitch + 1 } : note)
    const rounds = [true, false].flatMap(right => ([[t.next.phrase(1), onePhrase(mary, 0)], [t.next.wholeTune, wholeTune(mary)]] as const).map(([line, { notes }]): Round => {
      game.lesson.stage()
      pick(t.tunes.mary)
      pick(line)
      game.play()
      game.perform(right ? notes : wrong(wrong(notes)).map((note, i) => i > 1 && i < 9 ? { ...note, pitch: note.pitch + 1 } : note))
      return { verdict: game.state.verdict, saved: game.state.saved, marks: game.state.graph!.rows.map(({ marks }) => marks), text: game.state.result.text }
    }))
    return { rounds, answers }
  }))
})

it('the question about the big leap takes the same answer in both languages', () => {
  const { english, russian } = inBoth(t => {
    const { lesson, state, play } = tunesOpen<EarProgress, EarLesson>((garden, host, interruption, save) => new EarLesson(garden, host, interruption, save, { used: [], trials: [], mastered: false, taught: 0 }))
    lesson.stage()
    const heard = notesOf(play())
    lesson.take()
    play([], 9000)
    play()
    play()
    const { choices } = state.graph!.question!
    return [t.ear.leaps['G A'], t.ear.leaps['C G']].map(word => {
      const { id } = choices.find(({ text }) => text === word)!
      lesson.confirm(id)
      return { id, chosen: state.graph!.question!.chosen, saved: state.saved, notes: heard.length, caption: state.caption }
    })
  })
  const facts = (answers: typeof english) => answers.map(({ caption: _, ...rest }) => rest)
  expect(facts(russian)).toEqual(facts(english))
  expect(english.map(({ chosen }) => chosen)).toEqual(['G A', 'C G'])
  expect(english[0]!.caption).toBe('The big leap was from C to G. That is a perfect fifth.')
  expect(russian[0]!.caption).toMatch(/до.*соль.*квинта/)
})

it('the list button stands beside a result only while the main button does not lead to the list', () => {
  const { english, russian } = inBoth(t => {
    const run = (progress: SongbookProgress) => {
      const game = tunesOpen<SongbookProgress, SongbookLesson>((garden, host, interruption, save) => new SongbookLesson(garden, host, interruption, save, progress))
      game.lesson.stage()
      game.lesson.pick(0)
      game.lesson.pick(3)
      game.play()
      game.perform(wholeTune(tunes[0]!).notes)
      return { toList: game.state.result.next === t.page.allTunes, list: !!game.state.view!.tune!.list }
    }
    return [run({}), run({ twinkle: { phrases: { 0: 'timed', 1: 'timed', 2: 'timed' } } })]
  })
  expect(russian).toEqual(english)
  expect(english).toEqual([{ toList: false, list: true }, { toList: true, list: false }])
})

it('the language is one more field of the save, and an old save opens without it', () => {
  const old = { place: 'Stage 3', played: ['Birds'], pulse: { used: ['walk-72'], trials: [], mastered: false } } as Saved
  const items = new Map([[key, JSON.stringify(old)]])
  const store = new Store(() => ({ getItem: name => items.get(name) ?? null, setItem: (name, value) => { items.set(name, value) } }))
  expect(store.get('language')).toBeUndefined()
  store.set('language', 'en')
  expect(JSON.parse(items.get(key)!)).toEqual({ ...old, language: 'en' })
  store.set('language', 'ru')
  expect(JSON.parse(items.get(key)!)).toEqual({ ...old, language: 'ru' })
})

it('a line says its text again in the language of the moment', () => {
  const line: Line = t => t.results.latest(5, 8)
  expect([en, ru].map(line)).toEqual([en.results.latest(5, 8), ru.results.latest(5, 8)])
})
