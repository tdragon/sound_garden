import type { Pair, Position } from '../controls'
import type { Choice } from '../garden'
import type { Exercise, PitchStage, ReviewDay } from '../review'
import { staffPitches } from '../keyboard'
import type { TuneNote } from '../scoring'
import { noteOf, pitches, players, singers, type Pitch, type Player, type Singer, type Voice } from '../sounds'
import type { Trial } from './assessment'

export interface BirdExample {
  id: string
  // Sets the note and the length of every pitched call.
  take: number
  target: Voice
  nests: Pair<Voice>
  window?: Position
  // Only asks which window held a brief call.
  windowOnly?: boolean
  easier: boolean
}

function position(random: () => number): Position {
  return random() < .5 ? 0 : 1
}

function shuffled(pair: Pair<Voice>, random: () => number): Pair<Voice> {
  return position(random) === 0 ? pair : [pair[1], pair[0]]
}

// A round starts at least 3 semitones from the take heard before it.
function distinct(take: number, last?: number) {
  return last === undefined || Math.abs(noteOf(take).semitones - noteOf(last).semitones) >= 3
}

// One take of each note, all with the full length.
const openingTakes = [0, 5, 10, 15, 20]

export function visitor(target: 'flute' | 'trumpet', random = Math.random, last?: number): BirdExample {
  const other = target === 'flute' ? 'trumpet' : 'flute'
  const nests = shuffled([target, other], random)
  const takes = openingTakes.filter(take => distinct(take, last))
  return { id: target, take: takes[Math.floor(random() * takes.length)]!, target, nests, easier: false }
}

// 1 is a flute against a trumpet or a violin, 2 a violin against a trumpet, 3 a flute against a clarinet.
export type BirdStep = 1 | 2 | 3

// The take of the latest bird id in a saved list.
export function lastTake(used: readonly string[] = []) {
  const id = used.at(-1)
  return id === undefined ? undefined : Number(id.slice('bird-'.length))
}

// The pair of step 2 and of the reviews on days 3 and 7.
const closePair: Pair<Voice> = ['violin', 'trumpet']

export function freshBird(used: readonly string[], random = Math.random, step: BirdStep = 1, last?: number): BirdExample {
  const seen = new Set(used)
  let take = Math.floor(random() * 60)
  while (seen.has('bird-' + take) || !distinct(take, last)) take++
  const pairs: Record<BirdStep, Pair<Voice>> = {
    1: ['flute', take % 2 ? 'violin' : 'trumpet'], 2: closePair, 3: ['flute', 'clarinet'],
  }
  const [target, other] = shuffled(pairs[step], random)
  return {
    id: 'bird-' + take, take, target, easier: false,
    window: position(random),
    nests: shuffled([target, other], random),
  }
}

export function reviewBird(day: ReviewDay, used: readonly string[], random = Math.random, last?: number): BirdExample {
  const example = freshBird(used, random, 1, last)
  if (day === 1) return { ...example, windowOnly: true }
  const [target, other] = shuffled(closePair, random)
  const pair = { target, nests: shuffled([target, other], random) }
  return day === 3 ? { ...example, ...pair, window: undefined } : { ...example, ...pair }
}

export function easierBird(example: BirdExample, random = Math.random): BirdExample {
  const stage = example.window !== undefined
  return {
    id: example.id, take: example.take, target: example.target, easier: true,
    window: stage ? position(random) : undefined,
    windowOnly: example.windowOnly,
    nests: shuffled([example.target, 'maraca'], random),
  }
}

export interface Walk {
  id?: string
  bpm: number
  beats: 4 | 8
  practice: boolean
  // The last four steps are silent instead of fading.
  silent?: boolean
}

export interface Pattern {
  id?: string
  hits: readonly boolean[]
  practice: boolean
  halves: boolean
  // Echo at 80 bpm only.
  single?: boolean
}

export const nameOf = (id: string) => id.split('/')[0]!

// The least heard name comes next, never one from the last half of the list.
// A repeated name gets a new id: 'walk-72', then 'walk-72/2'.
function unheard(names: readonly string[], used: readonly string[], random: () => number,
  varied: (name: string, last?: string) => boolean = () => true) {
  const counts = new Map(names.map(name => [name, 0]))
  const heard = used.map(nameOf).filter(name => counts.has(name))
  for (const name of heard) counts.set(name, counts.get(name)! + 1)
  const times = (name: string) => counts.get(name)!
  const recent = new Set(heard.slice(Math.max(0, heard.length - Math.floor(names.length / 2))))
  const rested = names.filter(name => !recent.has(name))
  const least = Math.min(...rested.map(times))
  const left = rested.filter(name => times(name) === least)
  const last = heard.at(-1)
  const preferred = left.filter(name => varied(name, last))
  const choices = preferred.length ? preferred : left
  const name = choices[Math.floor(random() * choices.length)]!
  return { name, id: least ? `${name}/${least + 1}` : name }
}

export const openingWalk: Walk = { bpm: 80, beats: 4, practice: true }
// The first walk of Keep the beat. Its steps keep their sound.
export const practiceWalk: Walk = { id: 'walk-80', bpm: 80, beats: 8, practice: true }
const tempo = (name: string) => Number(name.slice(5))
const walks = Array.from({ length: 25 }, (_, i) => 'walk-' + (72 + i)).filter(name => tempo(name) !== 80)

export function freshWalk(used: readonly string[], random = Math.random): Walk {
  const { name, id } = unheard(walks, used, random, (a, b) => !b || Math.abs(tempo(a) - tempo(b)) >= 6)
  return { id, bpm: tempo(name), beats: 8, practice: false }
}

const contrasts = [walks.filter(name => tempo(name) <= 78), walks.filter(name => tempo(name) >= 90)]

export function reviewWalk({ day, step }: Exercise, used: readonly string[], random = Math.random): Walk {
  if (day !== 7) return { ...freshWalk(used, random), silent: day === 3 }
  const { name, id } = unheard(contrasts[step]!, used, random)
  return { id, bpm: tempo(name), beats: 8, practice: false }
}

export function easierWalk(walk: Walk): Walk {
  return { id: walk.id, bpm: 70, beats: 4, practice: true }
}

const hits = (name: string) => [...name.slice(-4)].map(step => step === '1')
export const openingPattern: Pattern = { hits: hits('1101'), practice: true, halves: false }
export const firstPattern: Pattern = { id: 'rhythm-1011', hits: hits('1011'), practice: true, halves: false }

// Every other four-beat bar with one or two rests.
export const patterns = ['0111', '1110', '0011', '0101', '0110', '1001', '1010', '1100'].map(bar => 'rhythm-' + bar)

export function freshPattern(used: readonly string[], random = Math.random): Pattern {
  if (!used.includes(firstPattern.id!)) return firstPattern
  const { name, id } = unheard(patterns, used, random)
  return { id, hits: hits(name), practice: false, halves: false }
}

const bars = (...names: string[]) => names.map(bar => 'rhythm-' + bar)
// The rest moves to a step the first lessons did not use, then two rests sit side by side.
const reviewBars = { 1: bars('0111', '1110'), 3: bars('0011', '1001', '1100'), 7: patterns }

export function reviewPattern(day: ReviewDay, used: readonly string[], random = Math.random): Pattern {
  const { name, id } = unheard(reviewBars[day], used, random)
  return { id, hits: hits(name), practice: false, halves: false, single: day !== 7 }
}

export function halves(pattern: Pattern): Pattern {
  return { ...pattern, practice: true, halves: true }
}

export type Asked = 'higher' | 'lower'

export interface PitchExample {
  // Names everything that makes the round new: game, voice, notes in order and asked word.
  id: string
  voice: Singer
  notes: readonly Pitch[]
  asked?: Asked
  easier: boolean
}

export function readPitch(id: string): PitchExample {
  const [game, voice, ...rest] = nameOf(id).split('-')
  const asked = game === 'higher' ? rest.pop() as Asked : undefined
  return { id, voice: voice as Singer, notes: rest.map(Number) as Pitch[], asked, easier: false }
}

const sung = (game: string, rows: readonly (readonly Pitch[])[]) =>
  singers.flatMap(voice => rows.map(notes => [game, voice, ...notes].join('-')))
const orders = (notes: readonly Pitch[]): Pitch[][] => notes.length < 2 ? [[...notes]] :
  notes.flatMap(first => orders(notes.filter(note => note !== first)).map(rest => [first, ...rest]))
const every = pitches.flatMap(a => pitches.flatMap(b => pitches.map(c => [a, b, c] as const)))

const apart = (...gaps: number[]) =>
  sung('higher', pitches.flatMap(a => pitches.filter(b => gaps.includes(Math.abs(a - b))).map(b => [a, b])))
    .flatMap(name => [`${name}-higher`, `${name}-lower`])
const wide = every.filter(([a, b, c]) => b - a >= 4 && c - b >= 4)
const neighbours = (size: number) => pitches.slice(size - 1).map((_, i) => pitches.slice(i, i + size))

// Every round of a game, by step.
export const pitchRounds: Record<PitchStage, readonly (readonly string[])[]> = {
  'Higher or lower': [apart(7, 12), apart(3, 4), apart(1, 2)],
  'Order the notes': [wide, neighbours(3), neighbours(4)].map(rows => sung('order', rows.flatMap(orders))),
  'Follow the tune': [sung('tune', every)],
}
// What the easier retry of step 1 plays.
const octaves = { 'Higher or lower': apart(12), 'Order the notes': sung('order', orders([60, 72])) }

export const movesOf = (notes: readonly number[]) => notes.slice(1).map((note, i) => Math.sign(note - notes[i]!))
const tunes = pitchRounds['Follow the tune'][0]!
const tunesWith = (fits: (first: number, second: number) => boolean) => new Set(tunes.filter(name => {
  const [first, second] = movesOf(readPitch(name).notes)
  return fits(first!, second!)
}))
const rises = tunesWith((first, second) => first > 0 || second > 0)
const repeats = tunesWith((first, second) => !first || !second)
const turns = tunesWith((first, second) => first * second < 0)

function draw(names: readonly string[], used: readonly string[], random: () => number) {
  const before = used.length ? readPitch(used.at(-1)!) : undefined
  return readPitch(unheard(names, used, random, name => {
    const { voice, notes } = readPitch(name)
    return voice !== before?.voice && notes[0] !== before?.notes[0]
  }).id)
}

export function freshPitch(stage: Exclude<PitchStage, 'Follow the tune'>, used: readonly string[], step: BirdStep, random = Math.random) {
  return draw(pitchRounds[stage][step - 1]!, used, random)
}

// Every five answered tunes in a row hold a repeated note and a turn. That is one tune fewer than
// the six of the rule, so six in a row still hold both when one of them was heard and replaced.
export function freshTune(used: readonly string[], answered: readonly string[], random = Math.random) {
  const times = new Map(tunes.map(name => [name, 0]))
  for (const id of used) times.set(nameOf(id), (times.get(nameOf(id)) ?? 0) + 1)
  const least = Math.min(...times.values())
  const left = tunes.filter(name => times.get(name) === least)
  const kinds = [repeats, turns]
  const latest = answered.map(nameOf).reverse()
  const without = kinds.map(kind => {
    const rounds = latest.findIndex(name => kind.has(name))
    return rounds < 0 ? answered.length : rounds
  })
  const late = kinds.filter((_, i) => without[i]! >= 4)
  const needed = late.length ? late : without.every(rounds => rounds >= 3) ? kinds : []
  const fits = (name: string) => needed.some(kind => kind.has(name))
  // A kind that runs short waits until it is needed, so the last unused tunes still hold enough of both.
  const spared = kinds.filter(kind => left.filter(name => kind.has(name)).length * 4 <= left.length)
  const free = left.filter(needed.length ? fits : name => !spared.some(kind => kind.has(name)))
  return draw(free.length ? free : needed.length ? tunes.filter(fits) : left, used, random)
}

const recalled: Record<ReviewDay, ReadonlySet<string>> = { 1: rises, 3: repeats, 7: turns }

export function reviewPitch(stage: PitchStage, day: ReviewDay, used: readonly string[], random = Math.random) {
  if (stage !== 'Follow the tune') return freshPitch(stage, used, day === 1 ? 1 : day === 3 ? 2 : 3, random)
  return draw([...recalled[day]], used, random)
}

export function easierPitch(stage: PitchStage, { id, asked }: PitchExample, used: readonly string[], random = Math.random): PitchExample {
  const rounds = pitchRounds[stage]
  const names = stage === 'Follow the tune' ?
    tunes.filter(name => readPitch(name).notes.every((note, i, all) => !i || note === all[i - 1] || Math.abs(note - all[i - 1]!) >= 5)) :
    rounds[rounds.findIndex(names => names.includes(nameOf(id))) - 1] ?? octaves[stage]
  return { ...draw(names.filter(name => !asked || name.endsWith(asked)), used, random), easier: true }
}

// The phrases of Tune by ear: steps of a major scale, then how many beats each one lasts. All fill
// two bars and end with a held note.
const shapes: Record<string, readonly [readonly number[], readonly number[]]> = {
  climb: [[1, 2, 3, 4, 5, 3, 1], [1, 1, 1, 1, 1, 1, 2]],
  arch: [[1, 3, 5, 5, 4, 2, 1], [1, 1, 1, 1, 1, 1, 2]],
  wave: [[1, 2, 3, 1, 3, 4, 5], [1, 1, 1, 1, 1, 1, 2]],
  skip: [[1, 1, 3, 5, 3, 1], [1, 1, 2, 1, 1, 2]],
  peak: [[1, 5, 6, 5, 3, 2], [1, 1, 2, 1, 1, 2]],
  calm: [[1, 2, 3, 2, 1], [1, 1, 1, 1, 4]],
  reach: [[1, 3, 4, 6, 5], [1, 1, 1, 1, 4]],
  home: [[1, 4, 3, 2, 2, 3, 1], [1, 1, 1, 1, 1, 1, 2]],
  // The opening of the tune of the first visit, and the same opening with other endings.
  known: [[1, 1, 5, 5, 6, 6, 5], [1, 1, 1, 1, 1, 1, 2]],
  down: [[1, 1, 5, 5, 4, 2, 1], [1, 1, 1, 1, 1, 1, 2]],
  back: [[1, 1, 5, 5, 6, 5, 3], [1, 1, 1, 1, 1, 1, 2]],
  open: [[1, 1, 5, 5, 3, 4, 2], [1, 1, 1, 1, 1, 1, 2]],
}
const phraseIds = (names: readonly string[], homes: readonly number[]) => names.flatMap(name => homes.map(home => `${name}-${home}`))
const endings = ['down', 'back', 'open']
// The highest step, 6, is 9 keys above the first one, so all stay within C4 to D5.
export const phraseRounds = phraseIds(Object.keys(shapes).filter(name => name !== 'known' && !endings.includes(name)), [60, 62, 64, 65])

export interface PhraseExample {
  id: string
  voice: Player
  // The first note of the scale.
  home: number
  notes: readonly TuneNote[]
}
export function readPhrase(id: string, voice: Player): PhraseExample {
  const [name, first] = nameOf(id).split('-') as [string, string]
  const [steps, beats] = shapes[name]!
  const home = Number(first)
  return { id, voice, home, notes: steps.map((step, i) =>
    ({ pitch: home + scales.major[step - 1]!, at: beats.slice(0, i).reduce((sum, length) => sum + length, 0), length: beats[i]! })) }
}
const drawPhrase = (names: readonly string[], used: readonly string[], random: () => number) =>
  readPhrase(unheard(names, used, random, (name, last) => name.split('-')[1] !== last?.split('-')[1]).id, players[used.length % players.length]!)
export const firstPhrase = (used: readonly string[]) => drawPhrase(['known-60'], used, () => 0)
export const freshPhrase = (used: readonly string[], random = Math.random) => drawPhrase(phraseRounds, used, random)
export const reviewPhrase = (day: ReviewDay, used: readonly string[], random = Math.random) =>
  drawPhrase(day === 1 ? ['known-60'] : day === 3 ? ['known-65'] : phraseIds(endings, [60, 62, 64, 65]), used, random)

export interface KeyExample {
  // Names everything that makes the round new: game, instrument and notes in order.
  id: string
  voice: Player
  // In Named notes what follows middle C. In Intervals a leap, or two leaps in an easier retry.
  // In Chord changes the first note of the key, then the steps of the chords.
  notes: readonly number[]
}

export function readKeys(id: string): KeyExample {
  const [, voice, ...notes] = nameOf(id).split('-')
  return { id, voice: voice as Player, notes: notes.map(Number) }
}

const keyRounds = (game: 'notes' | 'leap' | 'leaps', rows: readonly (readonly number[])[]) =>
  players.flatMap(voice => rows.map(notes => [game, voice, ...notes].join('-')))

// The instrument changes from round to round, and so does the first note, while an unused round
// allows it. The least used instrument comes first, so none runs out before the others.
function drawKeys(names: readonly string[], used: readonly string[], random: () => number) {
  const before = used.length ? readKeys(used.at(-1)!) : undefined
  const times = new Map<Player, number>(players.map(voice => [voice, 0]))
  const known = new Set(names)
  for (const id of used) {
    const { voice } = readKeys(id)
    if (known.has(nameOf(id))) times.set(voice, times.get(voice)! + 1)
  }
  times.delete(before?.voice as Player)
  const least = Math.min(...times.values())
  const varied = (name: string) => times.get(readKeys(name).voice) === least
  const { name, id } = unheard(names, used, random, name => varied(name) && readKeys(name).notes[0] !== before?.notes[0])
  return readKeys(varied(name) ? id : unheard(names, used, random, varied).id)
}

// Every counted round of Named notes: two different notes after middle C.
export const noteRounds = keyRounds('notes', staffPitches.flatMap(a => staffPitches.filter(b => b !== a).map(b => [a, b])))
const singles = (...notes: number[]) => keyRounds('notes', notes.map(note => [note]))

export const freshNotes = (used: readonly string[], random = Math.random) => drawKeys(noteRounds, used, random)
// On the first visit a mystery note, then E.
export const firstNotes = (step: number, used: readonly string[], random = Math.random) =>
  drawKeys(step ? singles(64) : singles(62, 65, 67), used, random)
export const easierNotes = (used: readonly string[], random = Math.random) => drawKeys(singles(60, 62), used, random)
export const reviewNotes = (day: ReviewDay, used: readonly string[], random = Math.random) =>
  drawKeys(day === 1 ? singles(62) : day === 3 ? keyRounds('notes', [[65, 67], [67, 65]]) : noteRounds, used, random)

// The size of each leap in semitones.
export const leaps = { 'major second': 2, 'minor third': 3, 'major third': 4, 'perfect fifth': 7 } as const
export type Leap = keyof typeof leaps
export const leapNames = Object.keys(leaps) as Leap[]
export const leapOf = ([first, second]: readonly number[]) => leapNames.find(name => leaps[name] === second! - first!)!
// The leaps of parts 1 and 2 and the rounds in a set.
export const leapParts = [
  { leaps: ['major second', 'perfect fifth'], size: 6, required: 5 },
  { leaps: leapNames, size: 8, required: 7 },
] as const satisfies readonly { leaps: readonly Leap[], size: number, required: number }[]

// Every round of a leap whose two notes lie in the octave from `low`.
export const leapRounds = (leap: Leap, low: 60 | 72 = 60) =>
  keyRounds('leap', Array.from({ length: 13 - leaps[leap] }, (_, i) => [low + i, low + i + leaps[leap]]))

const pick = <T>(all: readonly T[], random: () => number) => all[Math.floor(random() * all.length)]!

// `counted` are the counted rounds of the open set. Every full set holds each leap at least twice.
export function freshLeap(part: 0 | 1, counted: readonly Trial[], used: readonly string[], random = Math.random) {
  const { leaps, size } = leapParts[part]
  const heard = counted.map(({ id }) => leapOf(readKeys(id).notes))
  const missing = (leap: Leap) => Math.max(0, 2 - heard.filter(other => other === leap).length)
  const short = leaps.filter(missing)
  const needed = short.reduce((sum, leap) => sum + missing(leap), 0)
  return drawKeys(leapRounds(pick(needed >= size - counted.length ? short : leaps, random)), used, random)
}

// Three practice leaps open part 1, two open part 2.
const firstLeaps = [[[60, 62]], [[60, 67]], [[65, 67], [65, 72]], [[60, 64]], [[60, 63]]]
export const firstLeap = (step: number, used: readonly string[], random = Math.random) =>
  drawKeys(keyRounds('leap', firstLeaps[step]!), used, random)

// Day 7 asks for two leaps of different size, one after the other, from the leaps the player has met.
export function reviewLeap({ day }: Exercise, used: readonly string[], met: readonly Leap[], other?: Leap, random = Math.random) {
  if (day === 1) return drawKeys(leapRounds('major second'), used, random)
  if (day === 3) return drawKeys(leapRounds('perfect fifth').filter(name => readKeys(name).notes[0] !== 60), used, random)
  return drawKeys(leapRounds(pick(met.filter(leap => leap !== other), random), 72), used, random)
}

// The missed leap and one at least 3 semitones wider or narrower, both from C4, in random order.
export function easierLeap(leap: Leap, used: readonly string[], random = Math.random) {
  const [size, other] = [leaps[leap], leap === 'perfect fifth' ? leaps['major second'] : leaps['perfect fifth']]
  return drawKeys(keyRounds('leaps', [[60, 60 + size, 60, 60 + other], [60, 60 + other, 60, 60 + size]]), used, random)
}

// The distance between two notes in semitones.
export const distances = {
  'minor second': 1, 'major second': 2, 'minor third': 3, 'major third': 4, 'perfect fourth': 5, tritone: 6,
  'perfect fifth': 7, 'minor sixth': 8, 'major sixth': 9, 'minor seventh': 10, 'major seventh': 11, octave: 12,
} as const
export type Distance = keyof typeof distances
const apartBy = (a: number, b: number) => Math.abs(a - b)
export const distanceOf = (a: number, b: number) =>
  (Object.keys(distances) as Distance[]).find(name => distances[name] === apartBy(a, b))!

export type Effect = 'blend' | 'clash' | 'open'
// People and styles differ on the fourth and the minor seventh, so no game judges them.
export const effectOf = (a: number, b: number): Effect =>
  [1, 2, 6, 11].includes(apartBy(a, b)) ? 'clash' : [5, 10].includes(apartBy(a, b)) ? 'open' : 'blend'

const notesIn = (id: string) => nameOf(id).split('-').slice(1).map(Number)

// The instrument changes with every used round, and it is no part of what makes a round new.
// Easier retries of Settle the clash keep the instrument of their round, so they do not count here.
// The lowest note changes while an unused round allows it.
function drawPair(names: readonly string[], used: readonly string[], random: () => number,
  lowest = (id: string) => Math.min(...notesIn(id).slice(0, 2))): KeyExample {
  const before = used.length ? lowest(used.at(-1)!) : undefined
  const { id } = unheard(names, used, random, name => lowest(name) !== before)
  const rounds = used.filter(id => !id.startsWith('settles-')).length
  return { id, voice: players[rounds % players.length]!, notes: notesIn(id) }
}

// The lowest note is one of the first six keys of an octave for every distance that fits, so it
// tells nothing about the answer, and a fifth above it is still on screen.
const lowestNotes = (size: number) =>
  [60, 72].flatMap(low => Array.from({ length: Math.min(5, 12 - size) + 1 }, (_, i) => low + i))
const pairsOf = (...sizes: number[]) => sizes.flatMap(size => lowestNotes(size).map(low => `blend-${low}-${low + size}`))
export const blendRounds: Record<BirdStep, Record<'blend' | 'clash', readonly string[]>> = {
  1: { blend: pairsOf(12, 7), clash: pairsOf(1) },
  2: { blend: pairsOf(4, 9), clash: pairsOf(2, 11) },
  3: { blend: pairsOf(3, 8), clash: pairsOf(2, 6) },
}

// `counted` are the counted rounds of the open set. Every full set holds three blends and three clashes.
export function freshBlend(step: BirdStep, counted: readonly Trial[], used: readonly string[], random = Math.random) {
  const heard = counted.map(({ id }) => effectOf(...notesIn(id) as [number, number]))
  const left = (effect: Effect) => 3 - heard.filter(other => other === effect).length
  const blends = random() * (left('blend') + left('clash')) < left('blend')
  return drawPair(blendRounds[step][blends ? 'blend' : 'clash'], used, random)
}

export const reviewBlend = (day: ReviewDay, used: readonly string[], random = Math.random) => {
  const { blend, clash } = blendRounds[day === 1 ? 1 : day === 3 ? 2 : 3]
  return drawPair(random() < .5 ? blend : clash, used, random)
}
// A round without a score.
export const openBlend = (used: readonly string[], random = Math.random) => drawPair(pairsOf(5, 10), used, random)
// A fifth and a minor second from one lowest note, in random order.
export const easierBlend = (used: readonly string[], random = Math.random) =>
  drawPair(lowestNotes(7).flatMap(low => [[7, 1], [1, 7]].map(([a, b]) => `blends-${low}-${low + a!}-${low}-${low + b!}`)), used, random)

// The 13 keys of Settle the clash.
const octave = Array.from({ length: 13 }, (_, i) => 60 + i)
const keysWith = (stays: number, effect: Effect) => octave.filter(key => key !== stays && effectOf(stays, key) === effect)
export const settling = (stays: number) => keysWith(stays, 'blend')
export const closest = (keys: readonly number[], to: number) =>
  keys.reduce((best, key) => apartBy(key, to) < apartBy(best, to) ? key : best)

// Every clash as the note that stays, then the one that moves.
export const settleRounds = (...sizes: number[]) => octave.flatMap(stays =>
  keysWith(stays, 'clash').filter(moves => sizes.includes(apartBy(stays, moves))).map(moves => `settle-${stays}-${moves}`))
const clashes = settleRounds(1, 2, 6, 11)
export const freshSettle = (used: readonly string[], random = Math.random) => drawPair(clashes, used, random)
export const reviewSettle = (day: ReviewDay, used: readonly string[], random = Math.random) =>
  drawPair(settleRounds(...day === 1 ? [1] : day === 3 ? [2, 11] : [6]), used, random)

// The same clash and three keys: the first one settles it, the other two clash.
export function easierSettle({ voice, notes: [stays, moves] }: KeyExample, used: readonly string[], random = Math.random): KeyExample {
  const wrong = keysWith(stays!, 'clash').filter(key => key !== moves)
  const names = settling(stays!).flatMap(right => wrong.flatMap((a, i) => wrong.slice(i + 1).map(b => ['settles', stays, moves, right, a, b].join('-'))))
  return { ...drawPair(names, used, random), voice }
}

// A clash and the key that settles it, without the two notes of the question.
export function exampleSettle(question: readonly number[], random = Math.random) {
  const all = clashes.map(notesIn).map(([stays, moves]) => [stays!, moves!, closest(settling(stays!), moves!)] as const)
  return pick(all.filter(notes => !notes.some(note => question.includes(note))), random)
}

export type Quality = 'major' | 'minor'
export const qualities = ['major', 'minor'] as const
// The two answers of Scales and Major or minor.
export const kinds = qualities.map((id): Choice => ({ id, text: t => t.quality[id] }))
// The steps of a scale in semitones above its first note. Minor is natural minor.
export const scales: Record<Quality, readonly number[]> = { major: [0, 2, 4, 5, 7, 9, 11, 12], minor: [0, 2, 3, 5, 7, 8, 10, 12] }
export const scaleOf = (first: number, quality: Quality, length = 8) => scales[quality].slice(0, length).map(step => first + step)
export const triadOf = (lowest: number, quality: Quality) => [0, 2, 4].map(i => lowest + scales[quality][i]!)
// Whether a chord or the start of a scale has the major third.
export const qualityOf = (notes: readonly number[]): Quality => notes.some(note => note - notes[0]! === 4) ? 'major' : 'minor'

const firsts = Array.from({ length: 12 }, (_, i) => 60 + i)
const firstOf = (id: string) => notesIn(id)[0]!
const drawFrom = (names: readonly string[], used: readonly string[], random: () => number) => drawPair(names, used, random, firstOf)
// Easier retries of Scales and the chord games keep the instrument of their round, and their ids look
// like those of rounds. So the next round takes another instrument than the last one heard.
export const revoiced = (example: KeyExample, last?: Player): KeyExample =>
  example.voice === last ? { ...example, voice: players[(players.indexOf(last) + 1) % players.length]! } : example
// The same round once more, under a new id.
export const repeated = (example: KeyExample, used: readonly string[]): KeyExample =>
  ({ ...example, id: unheard([nameOf(example.id)], used, () => 0).id })

export const scaleLengths = [3, 5, 8] as const
export type ScaleLength = typeof scaleLengths[number]
const scaleName = (first: number, quality: Quality, length: number) => ['scale', ...scaleOf(first, quality, length)].join('-')
const scalesIn = (length: ScaleLength) => ({
  major: firsts.map(first => scaleName(first, 'major', length)), minor: firsts.map(first => scaleName(first, 'minor', length)),
})
export const scaleRounds: Record<ScaleLength, Record<Quality, readonly string[]>> = { 3: scalesIn(3), 5: scalesIn(5), 8: scalesIn(8) }

// `counted` are the counted rounds of the open set. Every full set holds two major and two minor scales.
// While the set allows both, a kind with unused rounds comes before one that would repeat.
export function freshScale(length: ScaleLength, counted: readonly Trial[], used: readonly string[], random = Math.random) {
  const rounds = scaleRounds[length]
  const heard = counted.map(({ id }) => qualityOf(notesIn(id)))
  const names = used.map(nameOf)
  const left = (quality: Quality) => 2 - heard.filter(other => other === quality).length
  const times = (quality: Quality) => Math.min(...rounds[quality].map(name => names.filter(other => other === name).length))
  const open = qualities.filter(left)
  const least = Math.min(...open.map(times))
  const kinds = open.filter(quality => times(quality) === least)
  const all = kinds.reduce((sum, quality) => sum + left(quality), 0)
  return drawFrom(rounds[random() * all < left(kinds[0]!) ? kinds[0]! : kinds[1]!], used, random)
}

// Day 1 has three notes, day 3 all eight. Day 7 starts from a first note that no round had, while there is one.
export function reviewScale(day: ReviewDay, used: readonly string[], random = Math.random) {
  const { major, minor } = scaleRounds[day === 1 ? 3 : 8]
  const all = [...major, ...minor]
  const known = new Set(used.map(firstOf))
  const other = day === 7 ? all.filter(name => !known.has(firstOf(name))) : []
  return drawFrom(other.length ? other : all, used, random)
}

// The first notes of the same scale, for a retry in parts.
export const partOf = ({ voice, notes }: KeyExample, length: ScaleLength, used: readonly string[]) => {
  const part = notes.slice(0, length)
  return repeated({ id: ['scale', ...part].join('-'), voice, notes: part }, used)
}

// The lowest notes of step 1. Step 2 has the other nine.
const plain = [60, 65, 67]
const triads = (lowest: readonly number[]) => lowest.flatMap(note => qualities.map(quality => ['chord', ...triadOf(note, quality)].join('-')))
export const triadRounds: Record<1 | 2, readonly string[]> = { 1: triads(plain), 2: triads(firsts.filter(note => !plain.includes(note))) }
export const triadStep = ([lowest]: readonly number[]) => plain.includes(lowest!) ? 1 : 2
export const freshTriad = (step: 1 | 2, used: readonly string[], random = Math.random) => drawFrom(triadRounds[step], used, random)
export const reviewTriad = (day: ReviewDay, used: readonly string[], random = Math.random) => freshTriad(day === 7 ? 2 : 1, used, random)
export const triadExample = (lowest: number, quality: Quality, voice: Player): KeyExample => {
  const notes = triadOf(lowest, quality)
  return { id: ['chord', ...notes].join('-'), voice, notes }
}

// The chords of a major key by their step. All three are major.
export const chordSteps = [1, 4, 5] as const
export const chordOn = (home: number, step: number) => triadOf(home + scales.major[step - 1]!, 'major')
const orderings = (length: number): number[][] => length ? orderings(length - 1).flatMap(before =>
  chordSteps.filter(step => step !== before.at(-1)).map(step => [...before, step])) : [[]]
const changesOf = (length: number) => firsts.flatMap(home => orderings(length).map(steps => ['changes', home, ...steps].join('-')))
// Two, three and four chords.
export const changeRounds: Record<BirdStep, readonly string[]> = { 1: changesOf(2), 2: changesOf(3), 3: changesOf(4) }
export const freshChanges = (step: BirdStep, used: readonly string[], random = Math.random) => drawFrom(changeRounds[step], used, random)
export const reviewChanges = (day: ReviewDay, used: readonly string[], random = Math.random) =>
  freshChanges(day === 1 ? 1 : day === 3 ? 2 : 3, used, random)
// One chord fewer in the same key. Two chords come again as they are.
export function easierChanges(example: KeyExample, used: readonly string[], random = Math.random): KeyExample {
  const { voice, notes } = example
  if (notes.length < 4) return repeated(example, used)
  const names = changeRounds[notes.length - 3 as BirdStep].filter(name => firstOf(name) === notes[0])
  return { ...drawFrom(names, used, random), voice }
}
