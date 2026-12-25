import type { Cue } from '../audio'
import { beat } from '../calibration'
import { firstSlip, sideBySide, softSteps, type Attempt } from '../comparison'
import type { Interruption } from '../interruption'
import type { Exercise } from '../review'
import { scoreTaps } from '../scoring'
import { beatMs } from '../timing'
import type { Progress } from './assessment'
import { firstPattern, freshPattern, halves, openingPattern, reviewPattern, type Pattern } from './examples'
import { TapLesson, type Bar, type Host, type Phrase, type TapGarden, type TapProgress } from './taps'

export const faster = beatMs(100)

export function onsetsOf(hits: readonly boolean[]) {
  return hits.flatMap((hit, step) => hit ? [step] : [])
}

export function barPasses({ score }: Attempt) {
  return !!score && !score.misses.length && !score.extras.length
}

const naming = 'That arrangement is a rhythm. The silent step is a rest.'
const names = ['first', 'second', 'third', 'fourth']

export function barText(attempt: Attempt) {
  const slip = firstSlip(attempt)
  if (!slip) return
  const step = names[slip.step]
  switch (slip.kind) {
    case 'none': return 'Tap the stump after the count-in.'
    case 'extra': return `I waited on the ${step} step. Try leaving it empty.`
    case 'missing': return slip.afterRest ? 'Hear how I come back after the gap?' :
      `I knocked on the ${step} step. Listen for it.`
    case 'drift': return `You began to ${slip.early ? 'run ahead' : 'fall behind'} on the ${step} step. Try the footsteps alone.`
    case 'displaced': return `Your knock on the ${step} step came ${slip.early ? 'early' : 'late'}.`
    case 'double': return `I knocked once on the ${step} step. You added one.`
  }
}

export class RhythmLesson extends TapLesson<Pattern> {
  protected readonly stageName = 'Stage 3'
  protected readonly openingName = 'Woodpecker'
  private untimed = false

  constructor(garden: TapGarden, host: Host, interruption: Interruption,
    save: (progress: TapProgress) => void, progress?: Progress) {
    super(garden, host, interruption, save, openingPattern, 5, 4, progress)
  }

  protected fresh() { return freshPattern(this.assessment.snapshot().used) }

  protected reviewed({ day }: Exercise) { return reviewPattern(day, this.assessment.snapshot().used) }

  protected passes(attempts: Attempt[]) { return attempts.every(barPasses) }

  override open(count = false) {
    this.untimed = false
    super.open(count)
  }

  protected override start(item: Pattern, count = false) {
    // Keep stepwise entry only while timing is unavailable.
    if (!count) this.untimed &&= this.host.correction === undefined
    super.start(item, count)
  }

  override footsteps() {
    this.untimed = false
    super.footsteps()
  }

  // Choose a knock or a rest for each step at any pace.
  stepwise() {
    this.untimed = true
    this.retry()
  }

  protected phrase(): Phrase {
    const { item, garden, guided } = this
    const interval = beat * this.scale
    const quick = faster * this.scale
    const caption = (at: number, text: string): Cue => ({ at, draw: () => garden.caption(text) })
    const listen = (at: number): Cue => ({ at, draw: () => garden.sign('listen') })
    // Cues at the same time keep their order, so the next bar can move the marker again.
    const rest = (at: number): Cue => ({ at, draw: () => garden.step() })
    const all = onsetsOf(item.hits)
    const knocks = (onsets: number[], at: number, spacing: number) =>
      onsets.map((step): Cue => ({ at: at + step * spacing, sound: 'knock' }))
    const cues: Cue[] = []
    const bars: Bar[] = []
    const model = (at: number, first = 0, count = 4) => {
      const onsets = all.filter(step => step >= first && step < first + count).map(step => step - first)
      cues.push(listen(Math.max(0, at - interval / 2)), ...softSteps(count, interval, at, this.track(first)), ...knocks(onsets, at, interval), rest(at + count * interval))
      return onsets
    }
    const respond = (at: number, spacing: number, onsets = all, first = 0, count = 4) => {
      cues.push(...softSteps(count, spacing, at, this.track(first)), rest(at + count * spacing))
      if (guided) cues.push(...knocks(onsets, at, spacing))
      cues.push(this.turn(at, spacing), caption(at - spacing / 2, guided ? 'Echo with me.' : 'Your turn.'))
      bars.push({ start: at, beat: spacing, beats: count, first, onsets })
    }

    if (this.untimed) {
      model(0)
      return { cues, bars, end: 4 * interval }
    }
    if (item.halves) {
      const count = (at: number, text: string) => cues.push(...this.countIn(interval, at), caption(at, text))
      cues.push(caption(0, 'Listen to two steps.'), caption(7.5 * interval, 'Listen to two more.'))
      const first = model(0, 0, 2)
      count(2 * interval, 'Get ready to echo.')
      respond(6 * interval, interval, first, 0, 2)
      const second = model(8 * interval, 2, 2)
      count(10 * interval, 'Get ready to echo.')
      respond(14 * interval, interval, second, 2, 2)
      count(16 * interval, 'Now join them.')
      respond(20 * interval, interval)
      return { cues, bars, end: 24 * interval }
    }
    cues.push(caption(0, 'Listen to the woodpecker.'))
    model(0)
    cues.push(...this.countIn(interval, 4 * interval), caption(4 * interval, 'Get ready to echo.'))
    respond(8 * interval, interval)
    let end = 12 * interval
    if (item === this.opening || item.single) return { cues, bars, end }

    // A delayed device still delivers the last echo tap before the faster count-in.
    end += Math.max(0, this.host.correction ?? 0)
    if (item === firstPattern) {
      cues.push(listen(end), caption(end, naming))
      end += 4 * interval
    }
    cues.push(...this.countIn(quick, end), caption(end, item === firstPattern ?
      'Can you keep the gap when the beetle walks faster?' : 'Now a little faster, from memory.'))
    respond(end + 4 * quick, quick)
    return { cues, bars, end: end + 8 * quick }
  }

  protected override answer(attempts: Attempt[]) {
    if (!this.untimed || this.guided) return super.answer(attempts)
    this.host.stop()
    this.host.enterSteps(hits => this.entered(hits))
  }

  private entered(hits: boolean[]) {
    const taps = onsetsOf(hits).map(step => step * beat)
    const onsets = onsetsOf(this.item.hits)
    this.attempts = [{
      start: 0, beat, beats: 4, first: 0, onsets,
      taps: taps.map(at => ({ at, sound: 'click' })),
      score: scoreTaps(onsets.map(step => step * beat), taps, beat, 0),
    }]
    this.outcome = 'unscored'
    this.record()
    this.feedback()
  }

  // The first bar with an error, or the latest bar.
  protected get compared() {
    return this.attempts.find(attempt => attempt.score && !barPasses(attempt)) ?? this.attempts.at(-1)!
  }

  protected row() {
    const { item, guided } = this
    return { first: 0, beats: 4, onsets: guided || item.halves ? onsetsOf(item.hits) : [] }
  }

  protected override get heading() {
    if (this.item === this.opening || this.untimed) return
    if (!this.item.halves) return this.quick ? 'Faster take' : 'Normal take'
    const { beats, first } = this.compared
    return beats === 4 ? 'All four steps' : first ? 'Steps 3 and 4' : 'Steps 1 and 2'
  }

  private get quick() { return [faster, 2 * faster].includes(this.compared.beat) }

  protected review() {
    const { compared, garden } = this
    const opening = this.item === this.opening
    // The opening always compares at half speed with an empty bar between.
    const normal = this.quick ? faster : beat
    const interval = opening ? 2 * beat : normal * this.scale
    const { cues, second, end } = sideBySide(compared, interval, opening ? 4 : 0, this.track(compared.first))
    cues.push({ at: 0, draw: () => garden.caption("Let's hear mine, then yours.") },
      { at: second - interval / 2, draw: () => garden.caption('Listen to your taps.') })
    return { cues, end }
  }

  protected show() {
    const { garden, outcome, item } = this
    const text = outcome === 'unscored' || outcome === 'missed' ? barText(this.compared) : undefined
    if (item === this.opening) {
      const passed = outcome === 'passed' || outcome === 'guided'
      const message = outcome === 'passed' ? "You left a space on step three. That's a rest. Can you still hear the space?" :
        outcome === 'guided' ? "There is a space on step three. That's a rest." :
        text ? text + (this.compared.taps.length ? ' That gap is a rest.' : '') :
        this.untimed ? 'Your knocks and rests match. That gap is a rest.' :
        'Did we both leave step three empty? That gap is a rest.'
      const extras = { ...this.extras, hop: outcome === 'passed' }
      return passed ? garden.result(message, 'Concert', undefined, extras) :
        garden.result(message, 'Try again', 'Concert', extras)
    }
    const message = text ?? (outcome === 'passed' ? item.halves ? 'You joined both halves.' :
      item.single ? 'You kept the rhythm and its rests.' :
      'You kept the rhythm and its rests at both speeds.' :
      outcome === 'guided' ? 'We kept the same rhythm and rests.' :
      this.untimed ? 'Your knocks and rests match.' : 'Did we leave the same steps empty?')
    // Untimed entry skips the phrase that names them between the takes.
    const name = this.untimed && item === firstPattern ? ' ' + naming : ''
    const take = outcome === 'missed' ? this.quick ? 'Faster take: ' : 'Normal take: ' : ''
    garden.result(take + message + name, this.following(item.halves ? undefined : 'Two steps at a time', 'Next rhythm', 'Play again'), 'Mix',
      { ...this.extras, hop: outcome === 'passed' })
  }

  next() {
    if (this.item === this.opening) {
      if (this.outcome === 'passed' || this.outcome === 'guided') this.host.go('Concert')
      else this.retry()
    } else if (this.outcome === 'missed' && !this.item.halves) this.start(halves(this.item))
    else this.proceed()
  }
}
