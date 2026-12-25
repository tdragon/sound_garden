import type { Cue } from '../audio'
import { beat } from '../calibration'
import type { Position } from '../controls'
import type { mountGarden } from '../garden'
import type { Interruption } from '../interruption'
import { sentences, type Line } from '../language'
import { label } from '../map'
import type { Exercise, Round } from '../review'
import { callLength, noteOf, type Voice } from '../sounds'
import { mixUp } from '../stats'
import { Assessment, reviewNote, type Progress, type Trial } from './assessment'
import { easierBird, freshBird, lastTake, reviewBird, visitor, type BirdExample, type BirdStep } from './examples'
import type { Host } from './taps'

type Garden = ReturnType<typeof mountGarden>
type Play = (cues: Cue[], count?: boolean, preserveCount?: boolean) => void

const brief = 250

export function call(example: BirdExample, voice: Voice, at = 0): Cue {
  const { take, windowOnly, easier } = example
  const sound = voice === 'maraca' ? voice : { voice, take }
  const sustain = voice === 'maraca' ? undefined : windowOnly && !easier ? brief : callLength(take)
  return { at, sound, sustain }
}

// Who sounds: a nest by its place, or the visitor. Nobody clears the mark.
type Sing = (who?: Position | 'visitor') => void

export function listen(example: BirdExample, caption: (text: Line) => void, sing?: Sing): Cue[] {
  const { target, nests, window, easier } = example
  const interval = beat * (easier ? 3 : 2)
  if (window === undefined) {
    const cues: Cue[] = [
      call(example, target), call(example, target, interval),
      { at: interval + beat, draw: () => caption(t => t.birds.now) },
      call(example, nests[0], interval * 2), call(example, nests[1], interval * 3),
      { at: interval * 3 + beat },
    ]
    if (!sing) return cues
    // Every mark lasts as long as the take, also for the maraca, so its length gives no hint.
    const length = callLength(example.take)
    const marked = (from: number, to: number, who: Position | 'visitor'): Cue[] =>
      [{ at: from, draw: () => sing(who) }, { at: to + length, draw: () => sing() }]
    return [
      ...cues, ...marked(0, interval, 'visitor'),
      ...marked(interval * 2, interval * 2, 0), ...marked(interval * 3, interval * 3, 1),
    ].sort((a, b) => a.at - b.at)
  }
  return [0, 1].flatMap(index => {
    const at = index * interval
    return [
      { ...(index === window ? call(example, target, at) : { at }),
        draw: () => caption(t => t.birds.window(index as Position)) },
      { at: at + beat, draw: () => caption(t => t.common.listening) },
    ]
  })
}

export function matches(example: BirdExample, position?: Position, window?: Position) {
  const voice = example.windowOnly || (position !== undefined && example.nests[position] === example.target)
  return voice && window === example.window
}

// Only the call has a note when the other bird is a maraca.
export function difference({ take, target, nests, windowOnly }: BirdExample, named = true): Line {
  const { name } = noteOf(take)
  if (windowOnly) return t => t.birds.sang(name)
  const other = nests[0] === target ? nests[1] : nests[0]
  return sentences(t => t.birds.difference(name, target, other), named && (t => t.birds.timbre))
}

// Names the part of an answer that was wrong.
export function mistake({ window: place, windowOnly }: BirdExample, voice: boolean, window: boolean): Line {
  if (place === undefined) return t => t.birds.voiceWrong
  if (!voice && !window) return t => t.birds.bothWrong(place)
  if (!window) return t => windowOnly ? t.birds.windowWrong(place) : t.birds.onlyWindowWrong(place)
  return t => t.birds.onlyVoiceWrong
}

// The saved answers decide how close the next voices are. Two counted right answers
// in a row move up, one counted miss moves down.
export function stepOf(trials: readonly Trial[], top: BirdStep = 3) {
  let step: BirdStep = 1
  let streak = 0
  for (const { correct } of trials.filter(trial => trial.independent)) {
    streak = correct ? streak + 1 : 0
    if (!correct && step > 1) step = step === 3 ? 2 : 1
    else if (streak === 2 && step < top) {
      step = step === 1 ? 2 : 3
      streak = 0
    }
  }
  return step
}

export function comparison(example: BirdExample, chosen: Voice, caption: (text: Line) => void, guided = false): Cue[] {
  const stage = example.window !== undefined
  const cues = stage ? listen(example, caption) : []
  if (example.windowOnly) return cues
  const start = stage ? cues.at(-1)!.at + beat : 0
  return [
    ...cues,
    { ...call(example, stage ? chosen : example.target, start),
      draw: () => caption(!stage ? t => t.birds.sideBySide : guided ? t => t.birds.matching : t => t.birds.yours) },
    call(example, stage ? example.target : chosen, start + beat * 1.5),
    { at: start + beat * 2.5 },
  ]
}

export interface BirdProgress extends Progress {
  mastered: boolean
}

export class BirdLesson {
  private assessment: Assessment
  private example = visitor('flute')
  private guided = false
  private response?: { voice: Voice, correct: boolean, mistake?: Line }
  private step: BirdStep = 1
  private round?: Round
  // The take of the round heard last.
  private last?: number

  constructor(
    private garden: Garden, private play: Play, private interruption: Interruption,
    private save: (progress: BirdProgress) => void, private host: Pick<Host, 'go' | 'completed' | 'recalled' | 'played' | 'answered'>,
    progress?: Progress,
  ) {
    this.assessment = new Assessment(6, 5, progress)
    this.last = lastTake(progress?.used)
  }

  get count() { return this.assessment.count }

  private publish() {
    this.save({ ...this.assessment.snapshot(), mastered: this.assessment.mastered })
  }

  wake(count: boolean) {
    this.round = undefined
    this.start(visitor('flute', Math.random, this.last), count)
  }

  stage(count = false) {
    this.round = undefined
    const { used, trials } = this.assessment.snapshot()
    this.start(freshBird(used, Math.random, stepOf(trials), this.last), count)
  }

  recall(exercise: Exercise, count = false) {
    this.round = { exercise, answered: false, more: false, helped: this.garden.slow }
    this.start(reviewBird(exercise.day, this.assessment.snapshot().used, Math.random, this.last), count)
  }

  // Only the first response of a review counts for it.
  private recalled(success: boolean) {
    const { round } = this
    if (!round || round.answered) return
    round.answered = true
    round.more = this.host.recalled('Stage 1', success && !round.helped)
  }

  next() {
    if (this.response && !this.response.correct) this.start(easierBird(this.example))
    else if (this.round) this.host.go(this.round.more ? 'Review' : 'Stage 1')
    else if (this.example.id === 'flute') this.start(visitor('trumpet', Math.random, this.last))
    else if (this.example.id === 'trumpet') this.host.go('Walk')
    else this.stage()
  }

  private start(example: BirdExample, count = false) {
    this.example = example
    this.guided = false
    this.response = undefined
    this.step = stepOf(this.assessment.snapshot().trials)
    this.interruption.phrase(fresh => this.restart(fresh))
    if (this.round) {
      this.assessment.use(example.id)
      this.publish()
    } else if (example.window !== undefined) {
      this.assessment.begin(example.id)
      if (this.garden.slow || example.easier) this.assessment.help()
      this.publish()
    }
    this.present(count)
  }

  restart(fresh: boolean) {
    const { window, easier, id } = this.example
    if (fresh && !this.response && !easier) {
      if (this.round) return this.recall(this.round.exercise, true)
      if (window !== undefined) return this.stage(true)
      // Keep the scripted instrument.
      return this.start(visitor(id === 'flute' ? 'flute' : 'trumpet', Math.random, this.last), true)
    }
    this.present(true)
  }

  again(preserveCount = false) {
    this.assessment.help()
    if (this.round) this.round.helped = true
    this.present(false, preserveCount)
  }

  assist() {
    if (this.response) return
    this.assessment.help()
    this.guided = true
    this.present(true)
  }

  audition(voice: Voice) {
    this.play([call(this.example, voice)])
  }

  choose(position?: Position, window?: Position) {
    const { example, round } = this
    const correct = matches(example, position, window)
    const voice = position === undefined ? example.target : example.nests[position]
    this.response = {
      voice, correct,
      mistake: correct ? undefined : mistake(example, example.windowOnly || (position !== undefined && voice === example.target),
        window === example.window),
    }
    let alone = !!round && !round.answered && !round.helped
    if (round) this.recalled(correct)
    else if (this.example.window !== undefined) {
      alone = this.assessment.finish(correct).independent
      this.publish()
    }
    this.host.answered('Stage 1', { right: correct, help: !alone, review: !!round, ...!example.easier && {
      // The call, the other bird and the window, as far as the round asks for them.
      asked: [...example.windowOnly ? [] : [example.target, ...example.nests.filter(other => other !== example.target)], ...example.window === undefined ? [] : ['window']],
      slips: [...voice === example.target ? [] : [mixUp(example.target, voice)], ...window === example.window ? [] : ['window']],
    } })
    this.present()
  }

  private present(count = false, preserveCount = false) {
    const { example, garden, response, guided, round } = this
    const stage = example.window !== undefined
    const match = example.nests[0] === example.target ? 0 : 1
    const reveal = () => garden.reveal(match, example.target)
    // An answered question only needs its feedback replayed after an interruption.
    if (response) this.interruption.phrase(fresh => this.restart(fresh))
    let cues: Cue[]
    if (response || guided) {
      const success = response?.correct ?? true
      garden.showPair(response ? 'feedback' : 'visitor', example.nests, guided ? t => t.common.withMe : t => t.common.again)
      if (response) garden.verdict(guided ? '' : response.correct ? 'Right' : 'Not quite')
      if (stage || !success) {
        cues = comparison(example, response?.voice ?? example.target, garden.caption, guided)
      } else {
        cues = guided ? [call(example, example.target), call(example, example.target, 2 * beat), { at: 3 * beat }]
          : [call(example, example.target), { at: beat }]
      }
      if (success && !example.windowOnly) cues[cues.length - 2]!.draw = reveal
      cues.at(-1)!.draw = () => this.finish(success)
    } else {
      garden.showPair('visitor', example.nests, stage ? t => t.birds.windows : t => t.birds.visitor,
        example.windowOnly ? 'window' : stage ? 'both' : 'nest')
      // Only Meet the birds marks who sounds. Its day 3 review also has no window.
      cues = listen(example, garden.caption, round ? undefined : garden.sing)
      cues.at(-1)!.draw = () => garden.ask()
    }
    const mark = (cue: Cue, heard: () => void) => {
      const { draw } = cue
      cue.draw = () => {
        heard()
        draw?.()
      }
    }
    // An empty first window already tells the learner where the call is.
    mark(cues[0]!, () => this.interruption.heardTarget())
    mark(cues.find(cue => cue.sound)!, () => { this.last = example.take })
    this.play(cues, count, preserveCount)
  }

  private finish(success: boolean) {
    const { example, garden } = this
    this.interruption.complete()
    if (!this.response) {
      this.response = { voice: example.target, correct: true }
      if (this.round) this.recalled(false)
      else if (example.window !== undefined) {
        this.assessment.finish(true, true)
        this.publish()
      }
    }
    const { round, response, assessment } = this
    const opening = example.window === undefined && !round
    const voices = difference(example, !opening || (success && example.id === 'trumpet'))
    if (opening) {
      if (!success) garden.result(sentences(response!.mistake, voices), t => t.next.easier)
      else if (example.id === 'flute') garden.result(sentences(t => t.birds.right, voices), t => t.next.pair)
      else {
        this.host.completed('Stage 1')
        this.host.played('Birds')
        garden.result(voices, t => t.names.Walk, 'Stage 1')
      }
      return
    }
    const { window } = example
    const silence: Line | undefined = window === undefined ? undefined : t => t.birds.silence(window ? 0 : 1)
    const change = round || window === undefined ? 0 : stepOf(assessment.snapshot().trials) - this.step
    const next: Line | undefined = change > 0 ? t => t.birds.closer : change < 0 ? t => t.birds.easier : undefined
    garden.result(sentences(response?.mistake ?? silence, voices), !success ? t => t.next.easier : round ? label('Stage 1') :
      assessment.mastered ? t => t.next.mastered : t => t.next.pair, 'Stage 2', { count: round ? reviewNote : sentences(assessment.summary, next) })
  }
}
