import type { Cue } from '../audio'
import { beat } from '../calibration'
import type { Position } from '../controls'
import type { mountGarden } from '../garden'
import type { Interruption } from '../interruption'
import type { Exercise, Round } from '../review'
import { callLength, type Voice } from '../sounds'
import { Assessment, type Progress } from './assessment'
import { easierBird, freshBird, reviewBird, visitor, type BirdExample } from './examples'
import type { Host } from './taps'

type Garden = ReturnType<typeof mountGarden>
type Play = (cues: Cue[], count?: boolean, preserveCount?: boolean) => void

const brief = 250

export function call(example: BirdExample, voice: Voice, at = 0): Cue {
  const { take, windowOnly, easier } = example
  const sound = take === undefined || voice === 'rattle' ? voice : { voice, take }
  const sustain = voice === 'rattle' ? undefined : windowOnly && !easier ? brief : callLength(take)
  return { at, sound, sustain }
}

export function listen(example: BirdExample, caption: (text: string) => void): Cue[] {
  const { target, nests, window, easier } = example
  const interval = beat * (easier ? 3 : 2)
  if (window === undefined) {
    return [
      call(example, target), call(example, target, interval),
      { at: interval + beat, draw: () => caption('Now listen to the left bird, then the right.') },
      call(example, nests[0], interval * 2), call(example, nests[1], interval * 3),
      { at: interval * 3 + beat },
    ]
  }
  return [0, 1].flatMap(index => {
    const at = index * interval
    return [
      { ...(index === window ? call(example, target, at) : { at }),
        draw: () => caption(index === 0 ? 'First window' : 'Second window') },
      { at: at + beat, draw: () => caption('Listen…') },
    ]
  })
}

export function matches(example: BirdExample, position?: Position, window?: Position) {
  const voice = example.windowOnly || (position !== undefined && example.nests[position] === example.target)
  return voice && window === example.window
}

export function comparison(example: BirdExample, chosen: Voice, caption: (text: string) => void, guided = false): Cue[] {
  const stage = example.window !== undefined
  const cues = stage ? listen(example, caption) : []
  if (example.windowOnly) return cues
  const start = stage ? cues.at(-1)!.at + beat : 0
  return [
    ...cues,
    { ...call(example, stage ? chosen : example.target, start),
      draw: () => caption(!stage ? 'Hear them side by side.' :
        guided ? 'The matching bird, then the visitor.' : 'Your bird, then the visitor.') },
    call(example, stage ? example.target : chosen, start + beat * 1.5),
    { at: start + beat * 2.5 },
  ]
}

export interface BirdProgress extends Progress {
  mastered: boolean
}

export class BirdLesson {
  private assessment: Assessment
  private example = visitor('whistle')
  private guided = false
  private response?: { voice: Voice, correct: boolean }
  private round?: Round

  constructor(
    private garden: Garden, private play: Play, private interruption: Interruption,
    private save: (progress: BirdProgress) => void, private host: Pick<Host, 'go' | 'completed' | 'recalled'>,
    progress?: Progress,
  ) {
    this.assessment = new Assessment(6, 5, progress)
  }

  private publish() {
    this.save({ ...this.assessment.snapshot(), mastered: this.assessment.mastered })
  }

  wake(count: boolean) {
    this.round = undefined
    this.start(visitor('whistle'), count)
  }

  stage(count = false) {
    this.round = undefined
    this.start(freshBird(this.assessment.snapshot().used), count)
  }

  recall(exercise: Exercise, count = false) {
    this.round = { exercise, answered: false, more: false }
    this.start(reviewBird(exercise.day, this.assessment.snapshot().used), count)
  }

  // Only the first response of a review counts for it.
  private recalled(success: boolean) {
    const { round } = this
    if (!round || round.answered) return
    round.answered = true
    round.more = this.host.recalled('Stage 1', success)
  }

  next() {
    if (this.response && !this.response.correct) this.start(easierBird(this.example))
    else if (this.round) this.host.go(this.round.more ? 'Review' : 'Stage 1')
    else if (this.example.id === 'whistle') this.start(visitor('buzz'))
    else if (this.example.id === 'buzz') this.host.go('Walk')
    else this.stage()
  }

  private start(example: BirdExample, count = false) {
    this.example = example
    this.guided = false
    this.response = undefined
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
      // Keep the scripted voice. Every fifth take lasts as long as the original call.
      return this.start({ ...visitor(id === 'whistle' ? 'whistle' : 'buzz'), take: (this.example.take ?? 0) + 5 }, true)
    }
    this.present(true)
  }

  again(preserveCount = false) {
    this.assessment.help()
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
    const correct = matches(this.example, position, window)
    this.response = { voice: position === undefined ? this.example.target : this.example.nests[position], correct }
    if (this.round) this.recalled(correct)
    else if (this.example.window !== undefined) {
      this.assessment.finish(correct)
      this.publish()
    }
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
      garden.showPair(response ? 'feedback' : 'visitor', example.nests, guided ? 'Listen with me.' : 'Listen again.')
      if (stage || !success) {
        cues = comparison(example, response?.voice ?? example.target, garden.caption, guided)
      } else {
        cues = guided ? [call(example, example.target), call(example, example.target, 2 * beat), { at: 3 * beat }]
          : [call(example, example.target), { at: beat }]
      }
      if (success && !example.windowOnly) cues[cues.length - 2]!.draw = reveal
      if (!stage && !success && !round) {
        cues.at(-1)!.draw = () => garden.caption("Let's try two voices that sound farther apart.")
        cues.push({ at: cues.at(-1)!.at + 2 * beat, draw: () => this.next() })
      } else {
        cues.at(-1)!.draw = () => this.finish(success)
      }
    } else {
      garden.showPair('visitor', example.nests, stage ? 'Listen through two windows.' : 'Listen to our visitor.',
        example.windowOnly ? 'window' : stage ? 'both' : 'nest')
      cues = listen(example, garden.caption)
      cues.at(-1)!.draw = garden.ask
    }
    // An empty first window already tells the learner where the call is.
    const first = cues[0]!
    const draw = first.draw
    first.draw = () => {
      this.interruption.heardTarget()
      draw?.()
    }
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
    if (example.window === undefined && !this.round) {
      if (example.id === 'whistle') garden.result('That bird sang it back!', 'Next pair')
      else {
        this.host.completed('Stage 1')
        garden.result('Same high sound, different voices. That difference is called timbre.', 'Walk with the beetle', 'Stage 1')
      }
      return
    }
    const silence = example.window === undefined ? '' : `The ${example.window === 0 ? 'second' : 'first'} window held silence.`
    // The rattle has no pitch to compare.
    const voices = example.windowOnly ? '' :
      `${example.nests.includes('rattle') ? '' : 'Same pitch. '}Did the voice (timbre) change?`
    const message = [silence, voices].filter(Boolean).join(' ')
    garden.result(message, !success ? 'Easier retry' : this.round ? 'Stage 1' :
      this.assessment.mastered ? 'Mastered · Play again' : 'Next pair', 'Stage 2')
  }
}
