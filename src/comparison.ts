import type { Cue } from './audio'
import type { Hit, scoreTaps } from './scoring'

// One recorded response. Onsets are step numbers from 0. Tap times are corrected
// milliseconds from the first step, never snapped to the beat.
export interface Attempt {
  beat: number
  beats: number
  first: number
  onsets: readonly number[]
  start: number
  taps: readonly Cue[]
  score?: ReturnType<typeof scoreTaps>
}

export const softStep = .4

// Runs with each step of a bar, or with no step in an empty bar.
export type Draw = (step?: number) => void

export function softSteps(count: number, interval: number, at: number, draw: Draw): Cue[] {
  return Array.from({ length: count }, (_, i) => ({ at: at + i * interval, sound: 'step', gain: softStep, draw: () => draw(i) }))
}

function placed(attempt: Attempt, interval: number, at: number): Cue[] {
  return attempt.taps.map(tap => ({ ...tap, at: at + tap.at * interval / attempt.beat }))
}

// The model, an optional empty gap, then the attempt at the same speed.
export function sideBySide(attempt: Attempt, interval: number, gap: number, draw: Draw) {
  const second = (attempt.beats + gap) * interval
  const cues: Cue[] = [
    ...softSteps(attempt.beats, interval, 0, draw),
    ...attempt.onsets.map((step): Cue => ({ at: step * interval, sound: 'knock' })),
    ...Array.from({ length: gap }, (_, i) => ({ at: (attempt.beats + i) * interval, draw: () => draw() })),
    ...softSteps(attempt.beats, interval, second, draw),
    ...placed(attempt, interval, second),
  ]
  return { cues, second, end: second + attempt.beats * interval }
}

// Footsteps and taps together, after one empty beat that leaves room for an early first tap.
export function overlay(attempt: Attempt, interval: number, draw: Draw) {
  const cues = [
    ...softSteps(attempt.beats, interval, interval, draw),
    ...placed(attempt, interval, interval),
  ]
  return { cues, end: (attempt.beats + 1) * interval }
}

// Kept inside the bar. A matched tap belongs to the step it hit.
function nearestStep({ beat, beats, start }: Attempt, hit: Hit) {
  const nearest = Math.round(((hit.onset ?? hit.corrected) - start) / beat)
  return Math.max(0, Math.min(beats - 1, nearest))
}

export type Kind = 'on time' | 'early' | 'late' | 'missed' | 'extra'

// Places and steps are step numbers of the whole exercise. A tap stays at its real place.
export interface Mark {
  kind: Kind
  at: number
  step: number
}

// Every tap and every missed step of a scored attempt, in time order.
export function marks(attempt: Attempt): Mark[] {
  const { score, start, beat, first, onsets } = attempt
  if (!score) return []
  const taps = score.hits.map(hit => ({
    matched: hit.onset !== undefined, at: (hit.corrected - start) / beat, step: nearestStep(attempt, hit),
  }))
  const open = onsets.filter(step => !taps.some(tap => tap.matched && tap.step === step))
  // The closest unmatched tap answers an open step.
  const answers = open.map(step => taps.filter(tap => !tap.matched && tap.step === step)
    .sort((a, b) => Math.abs(a.at - step) - Math.abs(b.at - step))[0])
  return [
    ...taps.map((tap): Mark => ({
      kind: tap.matched ? 'on time' : !answers.includes(tap) ? 'extra' : tap.at < tap.step ? 'early' : 'late',
      at: first + tap.at, step: first + tap.step,
    })),
    ...open.filter((_, i) => !answers[i]).map((step): Mark => ({ kind: 'missed', at: first + step, step: first + step })),
  ].sort((a, b) => a.at - b.at)
}

export interface Slip {
  kind: 'none' | 'extra' | 'double' | 'missing' | 'displaced' | 'drift'
  step: number
  early: boolean
  afterRest: boolean
}

// The earliest error in time. A drift reports the step where it began.
export function firstSlip(attempt: Attempt): Slip | undefined {
  const { score, beat, beats, start, onsets, first } = attempt
  const slip = (kind: Slip['kind'], step: number, early = false): Slip =>
    ({ kind, step: first + step, early, afterRest: step > 0 && !onsets.includes(step - 1) })
  if (!attempt.taps.length && onsets.length) return slip('none', onsets[0]!)
  if (!score) return
  const near = Array.from({ length: beats }, (_, step) => score.hits.filter(hit => nearestStep(attempt, hit) === step))
  const offset = (step: number) => near[step]!
    .map(hit => hit.corrected - start - step * beat)
    .sort((a, b) => Math.abs(a) - Math.abs(b))[0]
  // Drift keeps one direction and grows from step to step.
  const grows = (from: number | undefined, to: number | undefined) =>
    from !== undefined && to !== undefined && from * to > 0 && Math.abs(from) < Math.abs(to)

  for (let step = 0; step < beats; step++) {
    const hits = near[step]!
    const index = onsets.indexOf(step)
    if (index < 0) {
      if (hits.length) return slip('extra', step)
    } else if (!hits.length) {
      return slip('missing', step)
    } else if (hits.every(hit => hit.onset === undefined)) {
      let begin = index
      while (begin > 0) {
        const previous = offset(onsets[begin - 1]!)
        if (!grows(previous, offset(onsets[begin]!)) || Math.abs(previous!) < beat * .05) break
        begin--
      }
      const next = onsets[index + 1]
      const drifting = begin < index || (next !== undefined && grows(offset(step), offset(next)))
      return slip(drifting ? 'drift' : 'displaced', onsets[begin]!, offset(step)! < 0)
    } else if (hits.length > 1) {
      return slip('double', step)
    }
  }
}
