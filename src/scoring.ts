import { captureEnd, tolerance } from './timing'

export interface Hit {
  raw: number
  corrected: number
  onset?: number
  rawOffset?: number
  offset?: number
}

// All times are milliseconds on the audio timeline, including the comparison source.
export function scoreTaps(onsets: readonly number[], taps: readonly number[], beat: number, delay: number) {
  const remaining = [...onsets]
  const hits: Hit[] = taps.map(raw => {
    const corrected = raw - delay
    let best = -1
    let distance = Infinity
    remaining.forEach((onset, i) => {
      const error = Math.abs(corrected - onset)
      if (error <= tolerance(beat) && error < distance) {
        best = i
        distance = error
      }
    })
    if (best < 0) return { raw, corrected }
    const onset = remaining.splice(best, 1)[0]!
    return { raw, corrected, onset, rawOffset: raw - onset, offset: corrected - onset }
  })
  return { hits, misses: remaining, extras: hits.filter(hit => hit.onset === undefined) }
}

export function comparison(hits: readonly Hit[], start: number) {
  return hits.map(hit => ({ at: hit.corrected - start, sound: 'click' as const }))
}

export interface WalkRecord {
  beat: number
  delay: number | undefined
  onsets: readonly number[]
  score: ReturnType<typeof scoreTaps> | undefined
}

// A note of a melody or of a take. Its place and length are in beats from the first step.
export interface TuneNote { pitch: number, at: number, length: number }
// A key as it went down and up, in raw milliseconds on the audio timeline.
export interface Pressed { pitch: number, at: number, until: number }
export type NoteKind = 'on time' | 'right' | 'wrong' | 'early' | 'late' | 'missed' | 'extra'
// `note` is the number of the expected note. Only an extra note has none.
export interface NoteMark { kind: NoteKind, note?: number, played?: TuneNote }

// The one place where the measured delay is taken off.
export const placeNotes = (pressed: readonly Pressed[], start: number, beat: number, delay: number): TuneNote[] =>
  pressed.map(({ pitch, at, until }) => ({ pitch, at: (at - delay - start) / beat, length: (until - at) / beat }))

// In time in beats. The last digits of a sum in milliseconds do not decide a note.
const inTime = (off: number) => Math.abs(off) <= tolerance(1) + 1e-6
export function releaseOf(expected: TuneNote, played: TuneNote) {
  const off = played.at + played.length - expected.at - expected.length
  return inTime(off) ? undefined : off < 0 ? 'early' as const : 'late' as const
}

// Pairs the notes of a take with the expected ones in their order, with as few slips as possible and
// then as close in time as possible. The right pitch can be up to a beat away, another one half a beat.
// Without timing only the order and the pitches count.
export function matchNotes(expected: readonly TuneNote[], played: readonly TuneNote[], timed: boolean): NoteMark[] {
  function pair(note: TuneNote, mine: TuneNote): { kind: NoteKind, cost: number } | undefined {
    const same = note.pitch === mine.pitch
    if (!timed) return same ? { kind: 'right', cost: 0 } : { kind: 'wrong', cost: 1 }
    const off = mine.at - note.at
    if (Math.abs(off) > (same ? 1 : .5)) return
    const kind = !same ? 'wrong' : inTime(off) ? 'on time' : off < 0 ? 'early' : 'late'
    // All distances of a tune add up to less than one slip.
    return { kind, cost: Number(kind !== 'on time') + Math.abs(off) / (2 * expected.length) }
  }
  // The least cost of the notes from i and j on.
  const least = Array.from({ length: expected.length + 1 }, () => new Array<number>(played.length + 1).fill(0))
  for (let i = expected.length; i >= 0; i--) {
    for (let j = played.length; j >= 0; j--) {
      const both = i < expected.length && j < played.length ? pair(expected[i]!, played[j]!) : undefined
      least[i]![j] = i === expected.length && j === played.length ? 0 : Math.min(
        both ? both.cost + least[i + 1]![j + 1]! : Infinity,
        i < expected.length ? 1 + least[i + 1]![j]! : Infinity, j < played.length ? 1 + least[i]![j + 1]! : Infinity)
    }
  }
  const marks: NoteMark[] = []
  for (let i = 0, j = 0; i < expected.length || j < played.length;) {
    const both = i < expected.length && j < played.length ? pair(expected[i]!, played[j]!) : undefined
    if (both && both.cost + least[i + 1]![j + 1]! === least[i]![j]) marks.push({ kind: both.kind, note: i++, played: played[j++] })
    else if (i < expected.length && 1 + least[i + 1]![j]! === least[i]![j]) marks.push({ kind: 'missed', note: i++ })
    else marks.push({ kind: 'extra', played: played[j++] })
  }
  return marks
}

export class Take {
  private raw: number[] = []
  readonly end: number

  constructor(
    readonly onsets: number[], readonly beat: number, readonly delay: number | undefined,
    last = onsets[onsets.length - 1]!, private origin = onsets[0]!,
  ) {
    this.end = captureEnd(last, beat, delay ?? 0)
  }

  tap(time: number) {
    if (time <= this.end) this.raw.push(time)
  }

  finish(now: number) {
    if (now <= this.end) return
    const result = scoreTaps(this.onsets, this.raw, this.beat, this.delay ?? 0)
    return {
      comparison: comparison(result.hits, this.origin),
      score: this.delay === undefined ? undefined : result,
    }
  }
}
