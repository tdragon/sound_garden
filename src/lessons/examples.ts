import type { Pair, Position } from '../controls'
import type { Exercise, ReviewDay } from '../review'
import { noteOf, type Voice } from '../sounds'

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

// The least heard name comes next, never one from the last half of the list.
// A repeated name gets a new id: 'walk-72', then 'walk-72/2'.
function unheard(names: readonly string[], used: readonly string[], random: () => number,
  varied: (name: string, last: string) => boolean = () => true) {
  const heard = used.map(id => id.split('/')[0]!).filter(name => names.includes(name))
  const times = (name: string) => heard.filter(other => other === name).length
  const recent = heard.slice(-Math.floor(names.length / 2))
  const rested = names.filter(name => !recent.includes(name))
  const least = Math.min(...rested.map(times))
  const left = rested.filter(name => times(name) === least)
  const last = heard.at(-1)
  const preferred = last === undefined ? left : left.filter(name => varied(name, last))
  const choices = preferred.length ? preferred : left
  const name = choices[Math.floor(random() * choices.length)]!
  return { name, id: least ? `${name}/${least + 1}` : name }
}

export const openingWalk: Walk = { bpm: 80, beats: 4, practice: true }
const tempo = (name: string) => Number(name.slice(5))
const walks = Array.from({ length: 25 }, (_, i) => 'walk-' + (72 + i)).filter(name => tempo(name) !== 80)

export function freshWalk(used: readonly string[], random = Math.random): Walk {
  const { name, id } = unheard(walks, used, random, (a, b) => Math.abs(tempo(a) - tempo(b)) >= 6)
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
