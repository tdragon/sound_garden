import type { Cue } from '../audio'
import { beat } from '../calibration'
import { overlay, softSteps, type Attempt } from '../comparison'
import type { mountGarden, Place } from '../garden'
import type { Interruption } from '../interruption'
import type { Exercise, Round, Stage } from '../review'
import { Take } from '../scoring'
import { Assessment, type Progress } from './assessment'

export type TapGarden = Pick<ReturnType<typeof mountGarden>,
  'showStump' | 'beat' | 'caption' | 'result' | 'slow' | 'phase'>

export interface Host {
  // Replaces the current phrase and returns its start on the audio clock in ms.
  play(cues: Cue[], record?: (time: number) => void, start?: number): number
  stop(): void
  readonly now: number
  readonly correction: number | undefined
  enterSteps(done: (hits: boolean[]) => void): void
  practice(cues: Cue[]): void
  go(place: Place, start?: number): void
  // The first completion of a stage starts its reviews.
  completed(stage: Stage): void
  // Saves the first response to a review exercise. Returns whether another one follows.
  recalled(stage: Stage, success: boolean): boolean
}

// Times are relative to the phrase. Onsets are step numbers within the bar.
export type Bar = Pick<Attempt, 'beat' | 'beats' | 'first' | 'onsets' | 'start'>

export interface Phrase {
  cues: Cue[]
  bars: Bar[]
  end: number
}

export interface TapProgress extends Progress {
  mastered: boolean
}

type Outcome = 'passed' | 'missed' | 'guided' | 'unscored'

export abstract class TapLesson<Item extends { id?: string, practice: boolean }> {
  protected assessment: Assessment
  protected item: Item
  protected attempts: Attempt[] = []
  protected outcome?: Outcome
  protected guided = false
  protected began = 0
  protected round?: Round

  constructor(
    protected garden: TapGarden, protected host: Host, protected interruption: Interruption,
    private save: (progress: TapProgress) => void, protected opening: Item,
    size: number, required: number, progress?: Progress,
  ) {
    this.item = opening
    this.assessment = new Assessment(size, required, progress)
  }

  protected abstract readonly stageName: Stage
  protected abstract fresh(): Item
  protected abstract reviewed(exercise: Exercise): Item
  protected abstract phrase(): Phrase
  protected abstract passes(attempts: Attempt[]): boolean
  protected abstract review(): { cues: Cue[], end: number }
  protected abstract show(): void
  abstract next(): void

  // Slow playback doubles the beat, so its tolerance doubles as well.
  protected get scale() { return this.garden.slow ? 2 : 1 }
  protected get interval() { return beat * this.scale }
  protected readonly light = () => this.garden.beat(false)

  protected countIn(interval: number, at = 0): Cue[] {
    return softSteps(4, interval, at, () => this.garden.beat(true))
  }

  open(start?: number, count = false) {
    this.round = undefined
    this.start(this.opening, count, start)
  }

  stage(count = false) {
    this.round = undefined
    this.start(this.fresh(), count)
  }

  recall(exercise: Exercise, count = false) {
    this.round = { exercise, answered: false, more: false }
    this.start(this.reviewed(exercise), count)
  }

  protected start(item: Item, count = false, at?: number) {
    this.item = item
    this.begin()
    this.present({ count, at })
  }

  private publish() {
    this.save({ ...this.assessment.snapshot(), mastered: this.assessment.mastered })
  }

  private begin() {
    this.outcome = undefined
    this.guided = false
    if (!this.item.id) return
    if (this.round) this.assessment.use(this.item.id)
    else {
      this.assessment.begin(this.item.id)
      if (this.garden.slow || this.item.practice) this.assessment.help()
    }
    this.publish()
  }

  // Any second hearing of an example is practice.
  protected retry(options: { guided?: boolean, footsteps?: boolean } = {}) {
    if (this.outcome) this.begin()
    this.assessment.help()
    this.guided = options.guided ?? false
    this.present({ footsteps: options.footsteps })
  }

  again(changedSpeed = false) {
    if (this.outcome && !(changedSpeed && this.garden.phase === 'confirmed')) this.feedback()
    else this.retry({ guided: this.guided && !this.outcome })
  }

  assist() { this.retry({ guided: true }) }

  footsteps() { this.retry({ footsteps: true }) }

  restart(fresh: boolean) {
    if (this.outcome) this.feedback(true)
    else if (fresh && this.item.id && !this.item.practice && !this.round?.answered) {
      if (this.round) this.recall(this.round.exercise, true)
      else this.stage(true)
    } else this.present({ count: true })
  }

  protected present({ count = false, footsteps = false, at }: { count?: boolean, footsteps?: boolean, at?: number }) {
    const { host, garden } = this
    this.attempts = []
    this.interruption.phrase(fresh => this.restart(fresh))
    garden.showStump(this.guided ? 'Listen with me.' : footsteps ? 'Just the footsteps.' : 'Listen…')
    const { interval } = this
    const lead = footsteps ? [...softSteps(8, interval, 0, this.light)] : count ? this.countIn(interval) : []
    const { cues, bars, end } = this.phrase()
    const offset = lead.length * interval
    const delay = host.correction
    const heard = { at: 0, draw: () => this.interruption.heardTarget() }
    const phrase = [heard, ...cues].map(cue => ({ ...cue, at: cue.at + offset }))
    const takes: { bar: Bar, take: Take }[] = []
    this.began = host.play([...lead, ...phrase, {
      at: offset + end + Math.max(0, delay ?? 0),
      draw: () => {
        if (this.guided) return this.answer([])
        const now = host.now
        this.answer(takes.flatMap(({ bar, take }) => {
          const result = take.finish(now)
          return result ? [{ ...bar, taps: result.comparison, score: result.score }] : []
        }))
      },
    }], this.guided ? undefined : time => {
      for (const { bar, take } of takes) {
        // Tapping along with the count-in is not part of the response.
        if (time - (delay ?? 0) >= bar.start - bar.beat / 2) take.tap(time)
      }
    }, at) + offset
    for (const relative of bars) {
      const bar = { ...relative, start: this.began + relative.start }
      const onsets = bar.onsets.map(step => bar.start + step * bar.beat)
      // Half a beat more catches an extra tap after the last step.
      const last = bar.start + (bar.beats - .5) * bar.beat
      takes.push({ bar, take: new Take(onsets, bar.beat, delay, last, bar.start) })
    }
  }

  protected answer(attempts: Attempt[]) {
    this.attempts = attempts
    if (this.guided) this.outcome = 'guided'
    else if (attempts.every(attempt => attempt.score)) this.outcome = this.passes(attempts) ? 'passed' : 'missed'
    else this.outcome = 'unscored'
    this.record()
    if (this.outcome === 'passed' || this.outcome === 'guided') this.finish()
    else this.feedback()
  }

  protected record() {
    const { outcome, round } = this
    if (outcome === 'unscored') {
      // Without trusted timing, keep the practice but record neither a pass nor a miss.
      this.savePractice()
      if (!this.attempts.some(attempt => attempt.taps.length)) return
    } else if (this.item.id && !round) {
      this.assessment.finish(outcome !== 'missed', this.guided)
      this.publish()
    }
    if (!this.item.id) return
    if (!round) {
      if (outcome !== 'missed') this.host.completed(this.stageName)
    } else if (!round.answered) {
      round.answered = true
      round.more = this.host.recalled(this.stageName, outcome === 'passed' || outcome === 'unscored')
    }
  }

  // The label of the button that follows a result.
  protected following(easier: string, next: string, again: string) {
    const { outcome, round } = this
    if (outcome === 'missed') return easier
    if (round) return !round.answered ? 'Try again' : round.more ? next : this.stageName
    return this.assessment.mastered ? `Mastered · ${again}` : next
  }

  protected proceed() {
    const { round } = this
    if (!round) this.stage()
    else if (!round.answered) this.recall(round.exercise)
    else this.host.go(round.more ? 'Review' : this.stageName)
  }

  private savePractice() {
    const attempt = this.attempts.at(-1)!
    this.host.practice(overlay(attempt, beat, this.light).cues.map(cue => ({ ...cue, at: cue.at - beat })))
  }

  protected feedback(count = false) {
    const { interval } = this
    const lead = count ? this.countIn(interval) : []
    const { cues, end } = this.outcome === 'guided' ? this.phrase() : this.review()
    const offset = lead.length * interval
    this.interruption.phrase(fresh => this.restart(fresh))
    this.garden.showStump('Listen again.', 'feedback')
    this.host.play([...lead, ...cues.map(cue => ({ ...cue, at: cue.at + offset })),
      { at: offset + end, draw: () => this.finish() }])
  }

  protected finish() {
    this.host.stop()
    this.interruption.complete()
    this.show()
  }
}
