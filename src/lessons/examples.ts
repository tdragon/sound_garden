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
