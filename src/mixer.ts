import type { Cue } from './audio'
import { beat } from './calibration'
import type { mountGarden } from './garden'
import type { Interruption } from './interruption'
import { callLength } from './sounds'

export const parts = ['whistle', 'buzz', 'woodpecker'] as const
export type Part = typeof parts[number]
// Saved mixes keep the old names of the parts. The player reads these.
export const shown: Record<Part, string> = { whistle: 'flute', buzz: 'cello', woodpecker: 'woodpecker' }

// Steps from 0 within the bar. The original pattern, then its alternate.
export const patterns: Record<Part, readonly [readonly number[], readonly number[]]> = {
  whistle: [[0, 3], [1, 2]],
  buzz: [[1, 3], [0, 2]],
  woodpecker: [[0, 1, 3], [0, 2]],
}

// The loudest step has all three parts. This keeps their peaks under the 0.9 mix ceiling.
export const partGain = .6
export const bar = 4 * beat

export type PartAction =
  | { type: 'part-mute' | 'part-solo' | 'part-select', part: Part }
  | { type: 'try' | 'swap' | 'restore' }

export interface MixChoices {
  muted: Part[]
  solo?: Part
  selected: Part
  swapped: Part[]
}

export class Mix {
  readonly muted: Set<Part>
  solo?: Part
  selected: Part
  private swapped: Set<Part>
  private trying?: Part
  private next: { swaps: Set<Part>, trying?: Part, restore: boolean } = { swaps: new Set(), restore: false }

  constructor(choices?: MixChoices) {
    this.muted = new Set(choices?.muted)
    this.solo = choices?.solo
    this.selected = choices?.selected ?? 'whistle'
    this.swapped = new Set(choices?.swapped)
  }

  // Changes still waiting for a downbeat are left out.
  snapshot(): MixChoices {
    return { muted: [...this.muted], solo: this.solo, selected: this.selected, swapped: [...this.swapped] }
  }

  get open() {
    return Object.fromEntries(parts.map(part => [part,
      part === this.trying || (this.solo ? part === this.solo : !this.muted.has(part)),
    ])) as Record<Part, boolean>
  }

  toggleMute(part: Part) {
    if (!this.muted.delete(part)) this.muted.add(part)
  }

  toggleSolo(part: Part) {
    this.solo = this.solo === part ? undefined : part
  }

  audition() {
    this.next.trying = this.selected
    this.next.swaps.delete(this.selected)
  }

  // A second press before the downbeat takes the swap back.
  swap() {
    const { swaps } = this.next
    if (this.next.trying === this.selected) this.next.trying = undefined
    if (!swaps.delete(this.selected)) swaps.add(this.selected)
    return swaps.has(this.selected)
  }

  restore() { this.next = { swaps: new Set(), restore: true } }

  // Commits every waiting change for the bar that is about to start.
  advance() {
    const { swaps, trying, restore } = this.next
    this.next = { swaps: new Set(), restore: false }
    this.trying = trying
    if (restore) {
      this.swapped.clear()
      this.muted.clear()
      this.solo = undefined
    }
    for (const part of swaps) {
      if (!this.swapped.delete(part)) this.swapped.add(part)
    }
    return { swaps, trying, restore }
  }

  // Muted parts are included. Their gain is closed instead.
  cues(): Cue[] {
    return parts.flatMap(part => {
      // An audition plays the pattern that is not in use.
      const alternate = this.swapped.has(part) !== (part === this.trying)
      return patterns[part][alternate ? 1 : 0].map((step): Cue => ({
        at: step * beat, part, gain: partGain,
        ...part === 'woodpecker' ? { sound: 'knock' } :
          { sound: part === 'buzz' ? 'concert cello' : 'concert flute', sustain: callLength() },
      }))
    })
  }
}

export interface Conductor {
  play(cues: Cue[]): void
  open(parts: Record<Part, boolean>, at?: number): void
}

export type ConcertGarden = Pick<ReturnType<typeof mountGarden>,
  'showConcert' | 'parts' | 'beat' | 'caption' | 'result'>

export function countIn(garden: Pick<ConcertGarden, 'beat'>): Cue[] {
  return Array.from({ length: 4 }, (_, i) => ({ at: i * beat, sound: 'step', draw: () => garden.beat(true) }))
}

export function lights(garden: Pick<ConcertGarden, 'beat'>): Cue[] {
  return Array.from({ length: 4 }, (_, i) => ({ at: i * beat, draw: () => garden.beat(false) }))
}

const prompt = 'Pick a creature to conduct.'

export class Mixer {
  private mix: Mix

  constructor(private garden: ConcertGarden, private conductor: Conductor, private interruption: Interruption,
    private save: (choices: MixChoices) => void, choices?: MixChoices) {
    this.mix = new Mix(choices)
  }

  // Starts the current mix from beat one. Its choices survive interruptions and other lessons.
  again() {
    const { garden, conductor, mix } = this
    this.interruption.phrase(() => this.again())
    garden.showConcert(prompt, 'playing', 'mix')
    garden.parts(mix)
    conductor.open(mix.open)
    conductor.play([...countIn(garden), { at: bar, plan: at => this.bar(at) }])
  }

  private bar(at: number): Cue[] {
    const { garden, conductor, mix } = this
    const { swaps, trying, restore } = mix.advance()
    if (swaps.size || restore) this.save(mix.snapshot())
    conductor.open(mix.open, at)
    const text = trying ? `Hear the ${shown[trying]} try its next pattern. Swap keeps it.` :
      swaps.size ? `New pattern for the ${[...swaps].map(part => shown[part]).join(' and ')}.` :
      restore ? 'Everyone is back as they began.' : prompt
    return [
      { at: 0, draw() {
        garden.parts(mix)
        garden.caption(text)
      } },
      ...mix.cues(), ...lights(garden),
      { at: bar, plan: next => this.bar(next) },
    ]
  }

  conduct(action: PartAction) {
    const { garden, conductor, mix } = this
    switch (action.type) {
      case 'part-select': mix.selected = action.part; break
      case 'part-mute': mix.toggleMute(action.part); break
      case 'part-solo': mix.toggleSolo(action.part); break
      case 'try':
        mix.audition()
        garden.caption(`The ${shown[mix.selected]} tries its next pattern on the next bar.`)
        break
      case 'swap':
        garden.caption(mix.swap() ? `The ${shown[mix.selected]} changes on the next bar.` : `The ${shown[mix.selected]} keeps its pattern.`)
        break
      case 'restore':
        mix.restore()
        garden.caption('Everyone returns on the next bar.')
        break
    }
    if (action.type === 'part-mute' || action.type === 'part-solo') conductor.open(mix.open)
    if (action.type.startsWith('part-')) this.save(mix.snapshot())
    garden.parts(mix)
  }
}
