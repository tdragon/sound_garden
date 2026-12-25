import { label } from './map'
import type { Saved, Store } from './progress'
import { blendStages, chordStages, dateAfter, keyStages, pitchStages, tuneStages, type Stage } from './review'
import type { Voice } from './sounds'

export type Game = Stage | 'Songbook' | 'Add the chords' | 'Lead the band'

export interface Answer {
  // The local day, YYYY-MM-DD. An answer from a save without stats has none.
  day?: string
  right: boolean
  help: boolean
  review: boolean
  // What the round asked for, and each kind of slip once. An easier retry and an answer from a save
  // without stats have neither.
  asked?: readonly string[]
  slips?: readonly string[]
}
export type Answered = Omit<Answer, 'day'>

// The latest answers in full, oldest first, and the number of the ones before them.
interface Group { answers: Answer[], older: { right: number, all: number } }
export type SavedStats = Partial<Record<Game, { alone: Group, helped: Group }>>

export const kept = { alone: 100, helped: 50 } as const
// The latest answers without help that decide what is weak.
export const latest = 20
// A slip is weak when it was possible in `enough` of them and happened in `often` and in this share of those.
export const enough = 8
export const often = 3
export const slipShare = .3
// Without such a slip a game is weak when fewer of its answers are right.
export const rightShare = .7
export const mostWeak = 3
export const notEnough = 'Not enough rounds yet'

const skills: readonly (readonly [string, readonly Game[]])[] = [
  ['Voices', ['Stage 1']], ['Beat and rhythm', ['Stage 2', 'Stage 3']], ['Pitch', pitchStages], ['Notes and intervals', keyStages],
  ['Blend', blendStages], ['Scales and chords', chordStages], ['Tunes', [...tuneStages, 'Songbook', 'Add the chords', 'Lead the band']],
]
const games = skills.flatMap(([, games]) => games)

// Where a save without stats keeps the answers of each counted level.
const levels = {
  'Stage 1': 'birds', 'Stage 2': 'pulse', 'Stage 3': 'rhythm', 'Higher or lower': 'higher', 'Order the notes': 'order', 'Follow the tune': 'tune',
  'Named notes': 'notes', Intervals: 'intervals', 'Blend or clash': 'blend', 'Settle the clash': 'settle',
  Scales: 'scales', 'Major or minor': 'chords', 'Build the chord': 'build', 'Chord changes': 'changes', 'Tune by ear': 'ear',
} as const satisfies Record<Stage, keyof Saved>

// The slip of an answer that took one thing for another.
export const mixUp = (asked: string, chosen: string) => `${asked} > ${chosen}`

export type Gap = 'neighbours' | 'third' | 'wider'
// How far apart two notes are, in semitones.
export const gapOf = (a: number, b: number): Gap => Math.abs(a - b) < 3 ? 'neighbours' : Math.abs(a - b) < 5 ? 'third' : 'wider'

// One kind of slip: when it was possible, how it is saved and its sentence.
interface Pattern {
  possible(asked: readonly string[]): boolean
  slips: readonly string[]
  text(misses: number, all: number): string
}
const slip = (kind: string, says: string, rounds: string, needs?: string): Pattern => ({
  possible: asked => needs === undefined || asked.includes(needs), slips: [kind],
  text: (misses, all) => `You often ${says}: in ${misses} of your latest ${all} ${rounds}.`,
})
// Two things mixed up, in either direction. A round of Find the bird holds both voices, and only then could they be mixed up.
const mixed = (a: string, b: string, named: string, both = false): Pattern => ({
  possible: asked => both ? asked.includes(a) && asked.includes(b) : asked.includes(a) || asked.includes(b), slips: [mixUp(a, b), mixUp(b, a)],
  text: (misses, all) => `You mix up ${named}: ${misses} of ${all}.`,
})
const pairs = <T>(all: readonly T[]) => all.flatMap((a, i) => all.slice(i + 1).map(b => [a, b] as const))

const voices = [['flute', 'trumpet'], ['flute', 'violin'], ['violin', 'trumpet'], ['flute', 'clarinet']] as const satisfies readonly (readonly [Voice, Voice])[]
const taps = (rounds: string, step: string) => [
  slip('early', 'tap early', rounds), slip('late', 'tap late', rounds), slip('missed', `miss a ${step}`, rounds), slip('extra', 'add an extra tap', rounds),
]
const gaps: Record<Gap, string> = { neighbours: 'neighbouring notes', third: 'notes a third apart', wider: 'notes that are far apart' }
const distant = (says: string, game: Game) => Object.entries(gaps).map(([gap, notes]) => slip(gap, `${says} two ${notes}`, `rounds of ${game} with this distance`, gap))
const leap = (a: string, b: string) => {
  const [[one, size], [two, other]] = [a.split(' '), b.split(' ')] as [[string, string], [string, string]]
  return mixed(a, b, size === other ? `a ${one} and a ${two} ${size}` : `a ${a} and a ${b}`)
}
const chordName = (step: string) => step === '1' ? 'Home' : step
const played = (game: Game) => [
  slip('wrong', 'play a wrong note', `takes of ${game}`), slip('missed', 'leave out a note', `takes of ${game}`), slip('extra', 'add an extra note', `takes of ${game}`),
  slip('early', 'start a note too early', `takes of ${game} with timing`, 'timed'), slip('late', 'start a note too late', `takes of ${game} with timing`, 'timed'),
]

export const patterns: Record<Game, readonly Pattern[]> = {
  'Stage 1': [slip('window', 'pick the wrong window', 'rounds of Find the bird with two windows', 'window'),
    ...voices.map(([a, b]) => mixed(a, b, `a ${a} and a ${b}`, true))],
  'Stage 2': taps('rounds of Keep the beat', 'step'),
  'Stage 3': taps('rounds of Echo the rhythm', 'knock'),
  'Higher or lower': distant('mix up', 'Higher or lower'),
  'Order the notes': distant('swap', 'Order the notes'),
  'Follow the tune': [mixed('up', 'down', 'a move up and a move down'), mixed('up', 'same', 'a move up and a repeated note'), mixed('down', 'same', 'a move down and a repeated note')],
  'Named notes': [['key', 'key'], ['name', 'name'], ['place', 'staff place']].map(([kind, name]) => slip(kind!, `pick a wrong ${name}`, 'notes of Named notes', kind)),
  Intervals: [...pairs(['major second', 'major third', 'minor third', 'perfect fifth']).map(([a, b]) => leap(a, b)),
    slip('key', 'pick a wrong second key', 'rounds of Intervals')],
  'Blend or clash': [mixed('blend', 'clash', 'a blend and a clash')],
  'Settle the clash': ['minor second', 'major second', 'tritone', 'major seventh'].map(size =>
    slip(size, `leave a clash of a ${size}`, 'rounds of Settle the clash', size)),
  Scales: [mixed('major', 'minor', 'a major and a minor scale'),
    ...[2, 3, 4, 5, 6, 7, 8].map(step => slip(`step ${step}`, `play a wrong step ${step}`, 'rounds of Scales with this step', `step ${step}`))],
  'Major or minor': [mixed('major', 'minor', 'a major and a minor chord')],
  'Build the chord': ['middle note', 'top note'].map(note => slip(note, `miss the ${note}`, 'rounds of Build the chord', note)),
  'Chord changes': pairs(['1', '4', '5']).map(([a, b]) => mixed(a, b, `the chords ${chordName(a)} and ${chordName(b)}`)),
  'Tune by ear': [...played('Tune by ear'), ...['early', 'late'].map(when =>
    slip(`end ${when}`, `let go of the last note too ${when}`, 'takes of Tune by ear with timing', 'timed'))],
  Songbook: played('Songbook'),
  'Add the chords': ['1', '4', '5'].map(step => slip(step, `choose the chord ${chordName(step)} where it does not fit`, 'rounds of Add the chords', step)),
  'Lead the band': played('Lead the band'),
}

export interface Weak { game: Game, misses: number, of: number, text: string }

const alone = (saved: SavedStats, game: Game) => saved[game]?.alone.answers ?? []
const rightIn = (answers: readonly Answer[]) => answers.filter(({ right }) => right).length
const worst = (a: Weak, b: Weak) => b.misses / b.of - a.misses / a.of || b.of - a.of

export function weakAreas(saved: SavedStats): Weak[] {
  return games.flatMap((game): Weak[] => {
    const answers = alone(saved, game).slice(-latest)
    const slips = patterns[game].flatMap(({ possible, slips, text }): Weak[] => {
      const base = answers.filter(({ asked, slips }) => asked && slips && possible(asked))
      const [misses, of] = [base.filter(answer => slips.some(slip => answer.slips!.includes(slip))).length, base.length]
      return of >= enough && misses >= often && misses / of >= slipShare ? [{ game, misses, of, text: text(misses, of) }] : []
    }).sort(worst)
    if (slips.length) return [slips[0]!]
    const [right, of] = [rightIn(answers), answers.length]
    return of >= enough && right / of < rightShare ? [{ game, misses: of - right, of, text: `${right} of your latest ${of} answers in ${label(game)} ${right === 1 ? 'was' : 'were'} right.` }] : []
  }).sort(worst).slice(0, mostWeak)
}

const date = (day: string) => {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number]
  return new Date(year, month - 1, date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}
// Numbers that are too small to say something are marked.
const counted = (answers: number, text: string) => `${answers ? text : '0 answers without help.'}${answers < enough ? ` ${notEnough}.` : ''}`

function gameLines(saved: SavedStats, game: Game) {
  const answers = alone(saved, game)
  const [now, before] = [answers.slice(-latest), answers.slice(-2 * latest, -latest)]
  const helped = saved[game]?.helped
  // One of the two groups holds the latest answer. Days sort as text.
  const day = [answers, helped?.answers ?? []].flatMap(group => group.at(-1)?.day ?? []).sort().at(-1)
  const all = helped ? helped.older.all + helped.answers.length : 0
  return [
    counted(now.length, `${rightIn(now)} of the latest ${now.length} right.${before.length >= enough ? ` ${rightIn(before)} of the ${before.length} before them.` : ''}`),
    ...day ? [`Latest answer: ${date(day)}.`] : [],
    ...all ? [`With help: ${helped!.older.right + rightIn(helped!.answers)} of ${all} right.`] : [],
  ]
}

// Everything that the page Your results shows.
export function resultsOf(saved: SavedStats) {
  const weak = weakAreas(saved)
  return {
    weak,
    note: weak.length ? undefined : games.some(game => alone(saved, game).length >= enough) ? 'No weak area stands out.' : `${notEnough}.`,
    skills: skills.map(([name, games]) => {
      const answers = games.flatMap(game => alone(saved, game).slice(-latest))
      return {
        name, text: counted(answers.length, `${rightIn(answers)} of ${answers.length} right without help.`),
        games: games.map(game => ({ name: label(game), lines: gameLines(saved, game) })),
      }
    }),
  }
}
export type Results = ReturnType<typeof resultsOf>

// Keeps the answers of all games. Nothing in a game reads them.
export class Stats {
  private saved: SavedStats

  constructor(private store: Pick<Store, 'get' | 'set'>, private now = () => new Date()) {
    const saved = store.get('stats')
    this.saved = structuredClone(saved ?? {})
    if (!saved) this.takeOver()
  }

  // A save from before this part has only the answers of the counted levels, without a day and without slips.
  private takeOver() {
    for (const [game, part] of Object.entries(levels) as [Stage, typeof levels[Stage]][]) {
      const progress = this.store.get(part)
      const trials = [...progress?.trials ?? [], ...progress && 'second' in progress ? progress.second : []]
      for (const { correct, independent, guided } of trials) {
        if (!guided) this.keep(game, { right: correct, help: !independent, review: false })
      }
    }
    if (Object.keys(this.saved).length) this.store.set('stats', this.saved)
  }

  private keep(game: Game, answer: Answer) {
    const empty = (): Group => ({ answers: [], older: { right: 0, all: 0 } })
    const name = answer.help ? 'helped' : 'alone'
    const { answers, older } = (this.saved[game] ??= { alone: empty(), helped: empty() })[name]
    answers.push(answer)
    if (answers.length <= kept[name]) return
    older.right += Number(answers.shift()!.right)
    older.all++
  }

  add(game: Game, answer: Answered) {
    this.keep(game, { day: dateAfter(this.now()), ...answer })
    this.store.set('stats', this.saved)
  }

  get results() { return resultsOf(this.saved) }
}
