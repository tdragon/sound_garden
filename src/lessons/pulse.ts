import type { Cue } from '../audio'
import { beat } from '../calibration'
import { firstSlip, overlay, type Attempt } from '../comparison'
import type { Interruption } from '../interruption'
import type { Exercise } from '../review'
import { beatMs } from '../timing'
import type { Progress } from './assessment'
import { easierWalk, freshWalk, openingWalk, reviewWalk, type Walk } from './examples'
import { TapLesson, type Host, type Phrase, type TapGarden, type TapProgress } from './taps'

export const fading = [.6, .35, .15, 0]
const silence = [0, 0, 0, 0]

// Four lead-in steps, then the response. Only fading steps go without the pulse light.
export function walkCues(walk: Walk, interval: number, light: (countingIn: boolean) => void, guided = false): Cue[] {
  return Array.from({ length: 4 + walk.beats }, (_, i) => {
    const gain = walk.beats === 8 && !guided ? (walk.silent ? silence : fading)[i - 8] : undefined
    const at = i * interval
    if (gain !== undefined) return gain ? { at, sound: 'step', gain } : { at }
    return { at, sound: 'step', draw: () => light(i < 4) }
  })
}

export function walkPasses({ score }: Attempt) {
  return !!score && score.misses.length <= 1 && !score.extras.length
}

export function walkText(attempt: Attempt) {
  const slip = firstSlip(attempt)
  if (!slip) return
  const step = `step ${slip.step + 1}`
  switch (slip.kind) {
    case 'none': return 'Tap the stump with each step.'
    case 'drift': return `Your taps began to ${slip.early ? 'run ahead' : 'fall behind'} at ${step}.`
    case 'displaced': return `Your tap at ${step} came ${slip.early ? 'early' : 'late'}.`
    case 'missing': return `There was no tap at ${step}. Keep walking.`
    default: return `There was an extra tap near ${step}.`
  }
}

export class PulseLesson extends TapLesson<Walk> {
  protected readonly stageName = 'Stage 2'
  private named = false

  constructor(garden: TapGarden, host: Host, interruption: Interruption,
    save: (progress: TapProgress) => void, progress?: Progress) {
    super(garden, host, interruption, save, openingWalk, 4, 3, progress)
  }

  protected fresh() { return freshWalk(this.assessment.snapshot().used) }

  protected reviewed(exercise: Exercise) { return reviewWalk(exercise, this.assessment.snapshot().used) }

  protected passes([attempt]: Attempt[]) { return walkPasses(attempt!) }

  protected override get interval() { return beatMs(this.item.bpm) * this.scale }

  protected phrase(): Phrase {
    const { item, garden, guided, interval } = this
    const cues = walkCues(item, interval, garden.beat, guided)
    const onsets = Array.from({ length: item.beats }, (_, i) => i)
    if (guided) cues.push(...onsets.map((i): Cue => ({ at: (4 + i) * interval, sound: 'click' })))
    cues.push(
      { at: 0, draw: () => garden.caption(guided ? 'Listen with me.' : 'Can you walk with the beetle?') },
      { at: 3 * interval, draw: () => garden.caption(guided ? 'I tap with each step.' :
        item.silent ? 'Tap along. Keep going when the steps stop.' :
        item.beats === 8 ? 'Tap along. Keep going as the steps fade.' : 'Tap the next four steps.') },
    )
    const end = (4 + item.beats) * interval
    if (item === this.opening) {
      // The soft footsteps carry on into the woodpecker's pattern.
      cues.push(
        ...Array.from({ length: 4 }, (_, i): Cue => ({ at: end + i * interval, sound: 'step', gain: .4, draw: this.light })),
        { at: end + 2 * interval, draw: () => garden.caption('Now listen to the woodpecker.') },
        { at: end + 3.5 * interval, draw: () => this.host.go('Woodpecker', this.began + end + 4 * interval) },
      )
    }
    return { cues, end, bars: [{ start: 4 * interval, beat: interval, beats: item.beats, first: 0, onsets }] }
  }

  // The four lead-in steps are the count-in.
  protected override present(options: { footsteps?: boolean, at?: number }) {
    super.present({ footsteps: options.footsteps, at: options.at })
  }

  protected override answer(attempts: Attempt[]) {
    if (this.item !== this.opening) return super.answer(attempts)
    if (this.guided || attempts[0]?.taps.length) {
      this.garden.caption('That steady step is the pulse.')
    } else {
      this.outcome = 'unscored'
      this.attempts = attempts
      this.finish()
    }
  }

  protected review() {
    const attempt = this.attempts[0]!
    const { interval } = this
    const { cues, end } = overlay(attempt, interval, this.light)
    const slip = this.outcome === 'missed' ? firstSlip(attempt) : undefined
    if (slip) cues.push({ at: (slip.step + 1) * interval, draw: () => this.garden.caption(walkText(attempt)!) })
    return { cues, end }
  }

  protected show() {
    const { garden, outcome, item } = this
    if (item === this.opening) {
      return garden.result('Tap the stump with the beetle.', 'Try again', 'Woodpecker')
    }
    const text = outcome === 'passed' ? 'You walked with the beetle.' :
      outcome === 'guided' ? 'We kept the same space between steps.' :
      walkText(this.attempts[0]!) ??
      'Did your taps stay with the steps? Check Timing to score a walk.'
    const responded = outcome === 'guided' || this.attempts[0]!.taps.length > 0
    const name = this.named || !responded ? '' : ' That steady spacing is the pulse.'
    this.named ||= responded
    garden.result(text + name, this.following('Easier walk', 'Next walk', 'Walk again'), 'Stage 3')
  }

  next() {
    if (this.item === this.opening) this.retry()
    else if (this.outcome === 'missed') this.start(easierWalk(this.item))
    else this.proceed()
  }
}
