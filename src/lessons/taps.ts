import type { Cue } from '../audio'
import { beat } from '../calibration'
import { marks, overlay, softSteps, type Attempt, type Draw } from '../comparison'
import type { Graph, mountGarden, Place, Row } from '../garden'
import type { Interruption } from '../interruption'
import { label, type Opening } from '../map'
import type { Exercise, Round, Stage } from '../review'
import { Take } from '../scoring'
import type { Answered, Game } from '../stats'
import { Assessment, reviewNote, type Progress } from './assessment'

export type TapGarden = Pick<ReturnType<typeof mountGarden>,
  'showStump' | 'beat' | 'sign' | 'verdict' | 'caption' | 'result' | 'slow' | 'steps' | 'step' | 'taps' | 'graph'>

export interface Host {
  // Replaces the current phrase and returns its start on the audio clock in ms.
  play(cues: Cue[], record?: (time: number) => void): number
  stop(): void
  readonly now: number
  readonly correction: number | undefined
  enterSteps(done: (hits: boolean[]) => void): void
  practice(cues: Cue[]): void
  go(place: Place): void
  // An opening activity was answered with taps or finished by the guide.
  played(activity: Opening): void
  // The first completion of a stage starts its reviews.
  completed(stage: Stage): void
  // Saves the first response to a review exercise. Returns whether another one follows.
  recalled(stage: Stage, success: boolean): boolean
  // Saves an answer of the player for Your results. It changes nothing in a game.
  answered(game: Game, answer: Answered): void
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

const list = (steps: number[]) => steps.map(step => step + 1).join(', ').replace(/, (\d+)$/, ' and $1')

// What the graph draws of one attempt, also in words. Taps without a score keep one neutral shape.
export function graphOf(attempt: Attempt, scored: boolean, heading?: string): Graph {
  const { first, beats, beat, score } = attempt
  const onsets = attempt.onsets.map(step => first + step)
  const drawn = scored ? marks(attempt) : attempt.taps.map(tap => {
    const at = tap.at / beat
    return { kind: 'tap' as const, at: first + at, step: first + Math.max(0, Math.min(beats - 1, Math.round(at))) }
  })
  const words = drawn.map(({ kind, step }) => kind === 'tap' ? `Your tap near step ${step + 1}.` :
    kind === 'extra' ? `Extra tap near step ${step + 1}.` : `Step ${step + 1} ${kind}.`)
  // Half of a bar can be all rests.
  const wanted = onsets.length ? `Expected ${onsets.length > 1 ? 'taps on steps' : 'tap on step'} ${list(onsets)}.` : 'No expected taps.'
  const text = [wanted, ...words.length ? words : ['No taps.']].join(' ')
  return { first, beats, onsets, marks: drawn, heading, text,
    // Entered steps have a score of their own, so no device shifted them.
    note: scored || score ? undefined : 'Your device may shift these places.' }
}

// The count-in, as the sign shows it.
export const numbers = [4, 3, 2, 1] as const

export abstract class TapLesson<Item extends { id?: string, practice: boolean }> {
  protected assessment: Assessment
  protected item: Item
  protected attempts: Attempt[] = []
  protected outcome?: Outcome
  protected guided = false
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
  protected abstract readonly openingName: Opening
  protected abstract fresh(): Item
  protected abstract reviewed(exercise: Exercise): Item
  protected abstract phrase(): Phrase
  protected abstract passes(attempts: Attempt[]): boolean
  protected abstract review(): { cues: Cue[], end: number }
  protected abstract show(): void
  // The boxes of the step row. Its onsets show before the answer.
  protected abstract row(): Row
  // The attempt that the sentence, the replay and the graph are about.
  protected abstract get compared(): Attempt
  protected get heading(): string | undefined { return undefined }
  // What the round asks for. An easier retry saves only right or not.
  protected abstract get asked(): string | undefined
  abstract next(): void

  get count() { return this.assessment.count }

  // Slow playback doubles the beat, so its tolerance doubles as well.
  protected get scale() { return this.garden.slow ? 2 : 1 }
  protected get interval() { return beat * this.scale }
  protected readonly light = () => this.garden.beat(false)

  // Lights the pulse and moves the marker. Steps count from the first one of this bar.
  protected track(first = 0): Draw {
    return step => {
      this.light()
      this.garden.step(step === undefined ? undefined : first + step)
    }
  }

  protected countIn(interval: number, at = 0): Cue[] {
    return softSteps(4, interval, at, () => this.garden.beat(true)).map((cue, i) => ({
      ...cue, draw: () => {
        cue.draw!()
        this.garden.step()
        this.garden.sign(numbers[i]!)
      },
    }))
  }

  // Half a beat before the first step taps begin to count. The guide taps by itself.
  protected turn(at: number, interval: number): Cue {
    return { at: at - interval / 2, draw: () => this.garden.sign(this.guided ? 'guide' : 'turn') }
  }

  open(count = false) {
    this.round = undefined
    this.start(this.opening, count)
  }

  stage(count = false) {
    this.round = undefined
    this.start(this.fresh(), count)
  }

  recall(exercise: Exercise, count = false) {
    this.round = { exercise, answered: false, more: false, helped: this.garden.slow }
    this.start(this.reviewed(exercise), count)
  }

  protected start(item: Item, count = false) {
    this.item = item
    this.begin()
    this.present({ count })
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
      if (this.item.practice) this.assessment.practise(this.item.id)
      else this.assessment.begin(this.item.id)
      if (this.garden.slow || this.item.practice) this.assessment.help()
    }
    this.publish()
  }

  // Any second hearing of an example is practice.
  protected retry(options: { guided?: boolean, footsteps?: boolean } = {}) {
    if (this.outcome) {
      // A new attempt can cut the replay of the answer.
      this.markPlayed()
      this.begin()
    }
    this.assessment.help()
    if (this.round) this.round.helped = true
    this.guided = options.guided ?? false
    this.present({ footsteps: options.footsteps })
  }

  again(changedSpeed = false) {
    if (this.outcome && !changedSpeed) this.feedback()
    else this.retry({ guided: this.guided && !this.outcome })
  }

  tryAgain() { this.retry() }

  assist() { this.retry({ guided: true }) }

  footsteps() { this.retry({ footsteps: true }) }

  restart(fresh: boolean) {
    if (this.outcome) this.feedback(true)
    else if (fresh && this.item.id && !this.item.practice && !this.round?.answered) {
      if (this.round) this.recall(this.round.exercise, true)
      else this.stage(true)
    } else this.present({ count: true })
  }

  protected present({ count = false, footsteps = false }: { count?: boolean, footsteps?: boolean }) {
    const { host, garden } = this
    this.attempts = []
    this.interruption.phrase(fresh => this.restart(fresh))
    garden.showStump(this.guided ? 'Listen with me.' : footsteps ? 'Just the footsteps.' : 'Listen…')
    garden.steps(this.row())
    const { interval } = this
    const lead = footsteps ? [...softSteps(8, interval, 0, this.light)] : count ? this.countIn(interval) : []
    const { cues, bars, end } = this.phrase()
    const offset = lead.length * interval
    const delay = host.correction
    const heard = { at: 0, draw: () => this.interruption.heardTarget() }
    const phrase = [heard, ...cues].map(cue => ({ ...cue, at: cue.at + offset }))
    const takes: { bar: Bar, take: Take }[] = []
    // The row holds the taps of one take. A tap can come before the cue that opens its take.
    let shown = 0
    let places: number[] = []
    const openTake = (index: number) => {
      if (index === shown) return
      shown = index
      garden.taps(places = [])
    }
    phrase.push(...bars.map((bar, i) => ({ at: offset + bar.start - bar.beat / 2, draw: () => openTake(i) })))
    const began = host.play([...lead, ...phrase, {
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
      for (const [i, { bar, take }] of takes.entries()) {
        const at = time - (delay ?? 0)
        // Tapping along with the count-in is not part of the response.
        if (at < bar.start - bar.beat / 2) continue
        take.tap(time)
        if (time > take.end) continue
        openTake(i)
        places.push(bar.first + (at - bar.start) / bar.beat)
        garden.taps(places)
      }
    }) + offset
    for (const relative of bars) {
      const bar = { ...relative, start: began + relative.start }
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
    const { outcome, round, asked } = this
    let alone = !!round && !round.answered && !round.helped
    if (outcome === 'unscored') {
      // Without trusted timing, keep the practice but record neither a pass nor a miss.
      this.savePractice()
      if (this.item.id) {
        this.assessment.use(this.item.id)
        this.publish()
      }
      if (!this.attempts.some(attempt => attempt.taps.length)) return
    } else if (this.item.id && !round) {
      alone = this.assessment.finish(outcome !== 'missed', this.guided).independent
      this.publish()
    }
    if (outcome === 'passed' || outcome === 'missed') {
      const slips = this.attempts.flatMap(attempt => marks(attempt)).flatMap(({ kind }) => kind === 'on time' ? [] : [kind])
      this.host.answered(this.stageName, {
        right: outcome === 'passed', help: !alone, review: !!round, ...asked !== undefined && { asked: [asked], slips: [...new Set(slips)] },
      })
    }
    if (!this.item.id) return
    if (!round) {
      if (outcome !== 'missed') this.host.completed(this.stageName)
    } else if (!round.answered) {
      round.answered = true
      round.more = this.host.recalled(this.stageName, outcome === 'unscored' || (outcome === 'passed' && !round.helped))
    }
  }

  // These answers offer Try again.
  protected get retriable() { return this.outcome === 'missed' || this.outcome === 'unscored' }

  // The label of the button that leads on from a result. A missed easier retry leads on to a new example.
  protected following(easier: string | undefined, next: string, again: string) {
    const { outcome, round } = this
    if (outcome === 'missed' && easier) return easier
    if (round?.answered) return round.more ? next : label(this.stageName)
    return this.assessment.mastered && !this.retriable ? `Mastered · ${again}` : next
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
    this.judge()
    const listen = { at: offset, draw: () => this.garden.sign('listen') }
    this.host.play([...lead, listen, ...cues.map(cue => ({ ...cue, at: cue.at + offset })),
      { at: offset + end, draw: () => this.finish() }])
  }

  protected finish() {
    this.host.stop()
    this.interruption.complete()
    this.judge()
    this.markPlayed()
    this.show()
  }

  private markPlayed() {
    if (this.item === this.opening && (this.outcome === 'guided' || this.attempts.some(({ taps }) => taps.length))) {
      this.host.played(this.openingName)
    }
  }

  // Without trusted timing there is no answer to judge, and the guide has none either.
  private judge() {
    this.garden.verdict(({ passed: 'Right', missed: 'Not quite', unscored: 'Not scored', guided: '' } as const)[this.outcome!])
    this.garden.graph(this.outcome === 'guided' ? undefined :
      graphOf(this.compared, this.outcome !== 'unscored', this.heading))
  }

  // What every result adds: the count of its level and the way to timing scores.
  protected get extras() {
    const { item, round, assessment, outcome, host } = this
    const timing = outcome === 'unscored' && host.correction === undefined
    // Entered steps always have a score. Timing can be set up after the answer, so it does not tell them apart.
    const unscored = outcome === 'unscored' && (this.attempts.every(attempt => attempt.score) ?
      'Steps entered one by one are not scored.' : 'Timing was not set up, so your taps were not scored.')
    const count = item.id && (round ? reviewNote : assessment.summary)
    return { count: [unscored, count].filter(Boolean).join(' '), timing }
  }
}
