import type { Pair, Position } from '../controls'
import type { Exercise, PitchStage, ReviewDay } from '../review'
import { noteOf, pitches, singers, type Pitch, type Singer, type Voice } from '../sounds'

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

const nameOf = (id: string) => id.split('/')[0]!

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
