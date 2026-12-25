import type { Pair, Position } from '../controls'
import type { Voice } from '../sounds'

export interface BirdExample {
  id: string
  take?: number
  target: Voice
  nests: Pair<Voice>
  window?: Position
  easier: boolean
}

function position(random: () => number): Position {
  return random() < .5 ? 0 : 1
}

function shuffled(target: Voice, other: Voice, random: () => number): Pair<Voice> {
  return position(random) === 0 ? [target, other] : [other, target]
}

export function visitor(target: 'whistle' | 'buzz', random = Math.random): BirdExample {
  const other = target === 'whistle' ? 'buzz' : 'whistle'
  return { id: target, target, nests: shuffled(target, other, random), easier: false }
}

export function freshBird(used: readonly string[], random = Math.random): BirdExample {
  const seen = new Set(used)
  let take = Math.floor(random() * 60)
  while (seen.has('bird-' + take)) take++
  const clear = take % 2 === 0 ? 'flute' : 'whistle'
  const target = position(random) === 0 ? clear : 'buzz'
  return {
    id: 'bird-' + take, take, target, easier: false,
    window: position(random),
    nests: shuffled(target, target === 'buzz' ? clear : 'buzz', random),
  }
}

export function easierBird(example: BirdExample, random = Math.random): BirdExample {
  const stage = example.window !== undefined
  const target = stage ? 'whistle' : example.target
  return {
    id: example.id, take: example.take, target, easier: true,
    window: stage ? position(random) : undefined,
    nests: shuffled(target, target === 'buzz' ? 'flute' : 'rattle', random),
  }
}

export interface Walk {
  id?: string
  bpm: number
  beats: 4 | 8
  practice: boolean
}

export interface Pattern {
  id?: string
  hits: readonly boolean[]
  practice: boolean
  halves: boolean
}

// Names repeat only after every one was used, never within the last half of the list.
// A repeated name gets a new id: 'walk-72', then 'walk-72/2'.
function unheard(names: readonly string[], used: readonly string[], random: () => number,
  varied: (name: string, last: string) => boolean = () => true) {
  const heard = used.map(id => id.split('/')[0]!).filter(name => names.includes(name))
  const round = Math.floor(heard.length / names.length)
  const avoid = new Set([
    ...heard.slice(round * names.length), ...round ? heard.slice(-names.length / 2) : [],
  ])
  const left = names.filter(name => !avoid.has(name))
  const last = heard.at(-1)
  const preferred = last === undefined ? left : left.filter(name => varied(name, last))
  const choices = preferred.length ? preferred : left
  const name = choices[Math.floor(random() * choices.length)]!
  return { name, id: round ? `${name}/${round + 1}` : name }
}

export const openingWalk: Walk = { bpm: 80, beats: 4, practice: true }
const tempo = (name: string) => Number(name.slice(5))
const walks = Array.from({ length: 25 }, (_, i) => 'walk-' + (72 + i)).filter(name => tempo(name) !== 80)

export function freshWalk(used: readonly string[], random = Math.random): Walk {
  const { name, id } = unheard(walks, used, random, (a, b) => Math.abs(tempo(a) - tempo(b)) >= 6)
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

export function halves(pattern: Pattern): Pattern {
  return { ...pattern, practice: true, halves: true }
}
