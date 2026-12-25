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
