import { sentences, type Line, type Texts } from './language'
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

const skills: readonly (readonly [keyof Texts['results']['skills'], readonly Game[]])[] = [
  ['voices', ['Stage 1']], ['beat', ['Stage 2', 'Stage 3']], ['pitch', pitchStages], ['notes', keyStages],
  ['blend', blendStages], ['chords', chordStages], ['tunes', [...tuneStages, 'Songbook', 'Add the chords', 'Lead the band']],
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

// One kind of slip: when it was possible, how it is saved and its sentence. The saved words are ids and are never shown.
interface Pattern {
  possible(asked: readonly string[]): boolean
  slips: readonly string[]
  text(misses: number, all: number): Line
}
type Said = (t: Texts['results']) => string
const slip = (kind: string, says: Said, rounds: Said, needs?: string): Pattern => ({
  possible: asked => needs === undefined || asked.includes(needs), slips: [kind],
  text: (misses, all) => ({ results: t }) => t.often(says(t), misses, all, rounds(t)),
})
// Two things mixed up, in either direction. A round of Find the bird holds both voices, and only then could they be mixed up.
const mixed = (a: string, b: string, named: Said, both = false): Pattern => ({
  possible: asked => both ? asked.includes(a) && asked.includes(b) : asked.includes(a) || asked.includes(b), slips: [mixUp(a, b), mixUp(b, a)],
  text: (misses, all) => ({ results: t }) => t.mixUp(named(t), misses, all),
})
const pairs = <T>(all: readonly T[]) => all.flatMap((a, i) => all.slice(i + 1).map(b => [a, b] as const))

const voices = [['flute', 'trumpet'], ['flute', 'violin'], ['violin', 'trumpet'], ['flute', 'clarinet']] as const satisfies readonly (readonly [Voice, Voice])[]
const taps = (game: Game, step: 'missedStep' | 'missedKnock') => [
  slip('early', t => t.slips.early, t => t.rounds(game)), slip('late', t => t.slips.late, t => t.rounds(game)),
  slip('missed', t => t.slips[step], t => t.rounds(game)), slip('extra', t => t.slips.extraTap, t => t.rounds(game)),
]
const distant = (says: 'mixGap' | 'swapGap', game: Game) => (['neighbours', 'third', 'wider'] as const).map(gap => slip(gap, t => t[says][gap], t => t.distance(game), gap))
const played = (game: Game) => [
  slip('wrong', t => t.slips.wrongNote, t => t.takes(game)), slip('missed', t => t.slips.leftOut, t => t.takes(game)), slip('extra', t => t.slips.extraNote, t => t.takes(game)),
  slip('early', t => t.slips.earlyNote, t => t.timedTakes(game), 'timed'), slip('late', t => t.slips.lateNote, t => t.timedTakes(game), 'timed'),
]

export const patterns: Record<Game, readonly Pattern[]> = {
  'Stage 1': [slip('window', t => t.slips.window, t => t.windows, 'window'),
    ...voices.map(([a, b]) => mixed(a, b, t => t.voices(a, b), true))],
  'Stage 2': taps('Stage 2', 'missedStep'),
  'Stage 3': taps('Stage 3', 'missedKnock'),
  'Higher or lower': distant('mixGap', 'Higher or lower'),
  'Order the notes': distant('swapGap', 'Order the notes'),
  'Follow the tune': [mixed('up', 'down', t => t.upDown), mixed('up', 'same', t => t.upSame), mixed('down', 'same', t => t.downSame)],
  'Named notes': (['key', 'name', 'place'] as const).map(kind => slip(kind, t => t.slips[kind], t => t.noteRounds, kind)),
  Intervals: [...pairs(['major second', 'major third', 'minor third', 'perfect fifth'] as const).map(([a, b]) => mixed(a, b, t => t.leaps(a, b))),
    slip('key', t => t.slips.secondKey, t => t.rounds('Intervals'))],
  'Blend or clash': [mixed('blend', 'clash', t => t.effects)],
  'Settle the clash': (['minor second', 'major second', 'tritone', 'major seventh'] as const).map(size =>
    slip(size, t => t.leftClash(size), t => t.rounds('Settle the clash'), size)),
  Scales: [mixed('major', 'minor', t => t.scales),
    ...[2, 3, 4, 5, 6, 7, 8].map(step => slip(`step ${step}`, t => t.wrongStep(step), t => t.scaleStep, `step ${step}`))],
  'Major or minor': [mixed('major', 'minor', t => t.triads)],
  'Build the chord': (['middle', 'top'] as const).map(note => slip(`${note} note`, t => t.slips[note], t => t.rounds('Build the chord'), `${note} note`)),
  'Chord changes': pairs(['1', '4', '5']).map(([a, b]) => mixed(a, b, t => t.chords(a, b))),
  'Tune by ear': [...played('Tune by ear'), slip('end early', t => t.slips.endEarly, t => t.timedTakes('Tune by ear'), 'timed'),
    slip('end late', t => t.slips.endLate, t => t.timedTakes('Tune by ear'), 'timed')],
  Songbook: played('Songbook'),
  'Add the chords': ['1', '4', '5'].map(step => slip(step, t => t.misplaced(step), t => t.rounds('Add the chords'), step)),
  'Lead the band': played('Lead the band'),
}

export interface Weak { game: Game, misses: number, of: number, text: Line }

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
    return of >= enough && right / of < rightShare ? [{ game, misses: of - right, of, text: t => t.results.fewRight(right, of, game) }] : []
  }).sort(worst).slice(0, mostWeak)
}

// Numbers that are too small to say something are marked.
const counted = (answers: number, text: Line) => sentences(answers ? text : t => t.results.none, answers < enough && notEnough)
const notEnough: Line = t => `${t.results.notEnough}.`

function gameLines(saved: SavedStats, game: Game): Line[] {
  const answers = alone(saved, game)
  const [now, before] = [answers.slice(-latest), answers.slice(-2 * latest, -latest)]
  const helped = saved[game]?.helped
  // One of the two groups holds the latest answer. Days sort as text.
  const day = [answers, helped?.answers ?? []].flatMap(group => group.at(-1)?.day ?? []).sort().at(-1)
  const all = helped ? helped.older.all + helped.answers.length : 0
  return [
    counted(now.length, sentences(t => t.results.latest(rightIn(now), now.length), before.length >= enough && (t => t.results.before(rightIn(before), before.length)))),
    ...day ? [(t => t.results.day(...day.split('-').map(Number) as [number, number, number])) as Line] : [],
    ...all ? [(t => t.results.helped(helped!.older.right + rightIn(helped!.answers), all)) as Line] : [],
  ]
}

// Everything that the page Your results shows.
export function resultsOf(saved: SavedStats) {
  const weak = weakAreas(saved)
  return {
    weak,
    note: weak.length ? undefined : games.some(game => alone(saved, game).length >= enough) ? ((t: Texts) => t.results.noWeak) : notEnough,
    skills: skills.map(([name, games]) => {
      const answers = games.flatMap(game => alone(saved, game).slice(-latest))
      return {
        name: (t: Texts) => t.results.skills[name], text: counted(answers.length, t => t.results.skill(rightIn(answers), answers.length)),
        games: games.map(game => ({ game, lines: gameLines(saved, game) })),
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
