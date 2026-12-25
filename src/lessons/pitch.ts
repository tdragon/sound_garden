import type { Cue } from '../audio'
import { beat } from '../calibration'
import { birdMarks, type BirdMark, type Position } from '../controls'
import type { Drawing, mountGarden, Place } from '../garden'
import type { Interruption } from '../interruption'
import { label } from '../map'
import type { Exercise, PitchStage, Round } from '../review'
import { callLength, pitchNames, type Pitch } from '../sounds'
import { gapOf, mixUp } from '../stats'
import { Assessment, reviewNote, type Progress } from './assessment'
import { stepOf } from './birds'
import { easierPitch, freshPitch, freshTune, movesOf, pitchRounds, readPitch, reviewPitch, type BirdStep, type PitchExample } from './examples'
import type { Host } from './taps'

export type PitchGarden = Pick<ReturnType<typeof mountGarden>,
  'showPair' | 'showBoard' | 'ask' | 'caption' | 'verdict' | 'picture' | 'result' | 'slow'>
type Play = (cues: Cue[], count?: boolean, preserveCount?: boolean) => void

export interface PitchProgress extends Progress {
  mastered: boolean
}

// An answer is one bird of a pair, the birds of a row from lowest to highest, or the moves of a
// tune as 1, 0 and -1. Birds count from 0 in the order they sang.
export type Answer = readonly number[]

export function solution(stage: PitchStage, { notes, asked }: PitchExample): Answer {
  if (stage === 'Follow the tune') return movesOf(notes)
  const row = notes.map((_, bird) => bird).sort((a, b) => notes[a]! - notes[b]!)
  return stage === 'Order the notes' ? row : [asked === 'higher' ? row.at(-1)! : row[0]!]
}

export function accepts(stage: PitchStage, example: PitchExample, answer: Answer) {
  const right = solution(stage, example)
  return right.length === answer.length && right.every((part, i) => part === answer[i])
}

export function tone({ voice }: PitchExample, pitch: Pitch, at = 0): Cue {
  return { at, sound: { voice, pitch }, sustain: callLength() }
}

const sides = ['left', 'right'] as const
const words: Record<number, string> = { 1: 'Up', 0: 'Same', [-1]: 'Down' }
const paths: Record<number, string> = { 1: 'went up', 0: 'stayed the same', [-1]: 'went down' }
const listed = (parts: string[]) => parts.join(', ').replace(/, ([^,]+)$/, ' and $1')

// One sentence on what was right or wrong. Without an answer it only tells the solution.
export function explain(stage: PitchStage, example: PitchExample, answer?: Answer) {
  const { notes, asked } = example
  const name = (bird: number) => pitchNames[notes[bird]!]
  const right = solution(stage, example)
  const missed = answer && !accepts(stage, example, answer)
  if (stage === 'Higher or lower') {
    const bird = right[0]!
    const start = missed ? `You chose the ${sides[answer[0] as Position]} bird, but the` : 'The'
    return `${start} ${sides[bird as Position]} bird sang ${asked}: ${name(bird)} is ${asked === 'higher' ? 'above' : 'below'} ${name(1 - bird)}.`
  }
  if (stage === 'Order the notes') {
    if (!missed) return `From lowest to highest the birds sang ${listed(right.map(name))}.`
    const slip = answer.findIndex((bird, i) => i > 0 && notes[bird]! < notes[answer[i - 1]!]!)
    return `In your row ${name(answer[slip - 1]!)} comes before ${name(answer[slip]!)}, but ${name(answer[slip]!)} is lower.`
  }
  const tune = right.every(move => !move) ? 'the tune stayed on one note' : `the tune ${paths[right[0]!]}, then ${paths[right[1]!]}`
  if (!missed) return `T${tune.slice(1)}.`
  const wrong = right.flatMap((move, i) => move === answer[i] ? [] : [i])
  if (wrong.length > 1) return `Both moves were wrong: ${tune}.`
  const move = wrong[0]!
  return `The ${move ? 'second' : 'first'} move was wrong: there the tune ${
    right[move] ? `${paths[right[move]!]}, from ${name(move)} to ${name(move + 1)}` : `stayed on ${name(move)}`}.`
}

// The notes at their heights in semitones above low C, beside the answer, also in words.
export function drawing(stage: PitchStage, example: PitchExample, marks: readonly BirdMark[], answer?: Answer): Drawing {
  const { notes } = example
  const name = (bird: number) => pitchNames[notes[bird]!]
  const point = (bird: number) => ({ height: notes[bird]! - 60, name: name(bird) })
  const right = solution(stage, example)
  if (stage === 'Higher or lower') {
    const chosen = answer?.[0]
    return {
      text: `The left bird sang ${name(0)}, the right bird ${name(1)}.${chosen === undefined ? '' : ` Your answer: the ${sides[chosen as Position]} bird.`}`,
      panels: [{ heading: 'What you heard', points: [0, 1].map(bird => ({ ...point(bird), chosen: bird === chosen })), labels: ['Left', 'Right'] }],
    }
  }
  if (stage === 'Order the notes') {
    const row = (birds: Answer) => ({ points: birds.map(point), labels: birds.map(bird => marks[bird]!) })
    const told = (birds: Answer) => listed(birds.map(bird => `${marks[bird]} ${name(bird)}`))
    return {
      text: `From lowest to highest: ${told(right)}.${answer ? ` Your row: ${told(answer)}.` : ''}`,
      panels: [{ heading: 'Lowest to highest', ...row(right) }, ...answer ? [{ heading: 'Your row', ...row(answer) }] : []],
    }
  }
  const path = (moves: Answer) => {
    const heights = [0, moves[0]! * 4, (moves[0]! + moves[1]!) * 4]
    const middle = 6 - (Math.min(...heights) + Math.max(...heights)) / 2
    return heights.map(height => ({ height: height + middle }))
  }
  const told = (moves: Answer) => moves.map(move => words[move]!)
  return {
    text: `The tune: ${notes.map((_, i) => name(i)).join(', ')}. Its moves: ${told(right).join(', ')}.${
      answer ? ` Your answer: ${told(answer).join(', ')}.` : ''}`,
    panels: [{ heading: 'The tune', points: notes.map((_, i) => point(i)), labels: told(right) },
      ...answer ? [{ heading: 'Your answer', points: path(answer), labels: told(answer) }] : []],
  }
}

// What a round asks for and what went wrong in it, for Your results.
export function noted(stage: PitchStage, example: PitchExample, answer: Answer) {
  const { notes, asked } = example
  const wrong = !accepts(stage, example, answer)
  if (stage === 'Higher or lower') {
    const gap = gapOf(notes[0]!, notes[1]!)
    return { asked: [asked!, gap], slips: wrong ? [gap] : [] }
  }
  if (stage === 'Order the notes') {
    const slip = answer.findIndex((bird, i) => i > 0 && notes[bird]! < notes[answer[i - 1]!]!)
    return {
      asked: [...new Set(notes.flatMap((a, i) => notes.slice(i + 1).map(b => gapOf(a, b))))],
      slips: wrong ? [gapOf(notes[answer[slip - 1]!]!, notes[answer[slip]!]!)] : [],
    }
  }
  const name = (move: number) => words[move]!.toLowerCase()
  const right = solution(stage, example)
  return { asked: right.map(name), slips: [...new Set(right.flatMap((move, i) => move === answer[i] ? [] : [mixUp(name(move), name(answer[i]!))]))] }
}

const openings: Record<PitchStage, string> = {
  'Higher or lower': 'The left bird sings, then the right.',
  'Order the notes': 'The birds sing from left to right.',
  'Follow the tune': 'Listen to the tune.',
}
const levels: Record<Exclude<PitchStage, 'Follow the tune'>, Record<BirdStep, string>> = {
  'Higher or lower': { 1: 'two notes far apart', 2: 'two notes closer together', 3: 'two neighbouring notes' },
  'Order the notes': { 1: 'three notes far apart', 2: 'three neighbouring notes', 3: 'four neighbouring notes' },
}
const onward: Record<PitchStage, Place> = {
  'Higher or lower': 'Order the notes', 'Order the notes': 'Follow the tune', 'Follow the tune': 'Mix',
}

export class PitchLesson {
  private assessment: Assessment
  private example: PitchExample
  private marks: BirdMark[] = []
  private guided = false
  // An easier retry or another attempt at a missed round.
  private practice = false
  private response?: { answer?: Answer, correct: boolean }
  // The step that the next result compares with, and whether this round has shown its result.
  private step: BirdStep = 1
  private shown = false
  private round?: Round

  constructor(
    private stageName: PitchStage, private garden: PitchGarden, private play: Play, private interruption: Interruption,
    private save: (progress: PitchProgress) => void, private host: Pick<Host, 'go' | 'completed' | 'recalled' | 'answered'>, progress?: Progress,
  ) {
    this.assessment = new Assessment(6, 5, progress)
    this.example = readPitch(pitchRounds[stageName][0]![0]!)
  }

  get count() { return this.assessment.count }

  private publish() {
    this.save({ ...this.assessment.snapshot(), mastered: this.assessment.mastered })
  }

  stage(count = false) {
    this.round = undefined
    const { used, trials } = this.assessment.snapshot()
    this.start(this.stageName === 'Follow the tune' ? freshTune(used, trials.map(trial => trial.id)) :
      freshPitch(this.stageName, used, stepOf(trials)), count)
  }

  recall(exercise: Exercise, count = false) {
    this.round = { exercise, answered: false, more: false, helped: this.garden.slow }
    this.start(reviewPitch(this.stageName, exercise.day, this.assessment.snapshot().used), count)
  }

  next() {
    if (this.response && !this.response.correct) {
      this.start(easierPitch(this.stageName, this.example, this.assessment.snapshot().used))
    } else if (this.round) this.host.go(this.round.more ? 'Review' : this.stageName)
    else this.stage()
  }

  // The same round once more.
  tryAgain() {
    if (this.response && !this.response.correct) this.start(this.example, false, true)
  }

  private start(example: PitchExample, count = false, practice = example.easier) {
    this.example = example
    this.practice = practice
    this.guided = false
    this.response = undefined
    // A Try again before the result keeps the old step, so its own result still tells the change.
    if (this.shown || !practice) this.step = stepOf(this.assessment.snapshot().trials)
    this.shown = false
    // The marks never depend on the notes.
    const left = [...birdMarks]
    this.marks = example.notes.map(() => left.splice(Math.floor(Math.random() * left.length), 1)[0]!)
    this.interruption.phrase(fresh => this.restart(fresh))
    if (this.round) this.assessment.use(example.id)
    else if (practice) {
      // It stays out of the answers of the level, so freshTune sees only new rounds there.
      this.assessment.practise(example.id)
      this.assessment.help()
      this.assessment.use(example.id)
    } else {
      this.assessment.begin(example.id)
      if (this.garden.slow) this.assessment.help()
    }
    this.publish()
    this.present(count)
  }

  restart(fresh: boolean) {
    if (!fresh || this.response || this.practice) this.present(true)
    else if (this.round) this.recall(this.round.exercise, true)
    else this.stage(true)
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

  // Hearing one bird is free.
  hear(bird: number) {
    this.play([tone(this.example, this.example.notes[bird]!)])
  }

  confirm(answer: Answer) {
    this.respond(accepts(this.stageName, this.example, answer), answer)
    this.present()
  }

  // Without an answer the guide has finished the round.
  private respond(correct: boolean, answer?: Answer) {
    const { round, example, assessment, host, stageName } = this
    this.response = { answer, correct }
    const save = (alone: boolean) => answer && host.answered(stageName,
      { right: correct, help: !alone, review: !!round, ...!example.easier && noted(stageName, example, answer) })
    if (round) {
      save(!round.answered && !round.helped)
      // Only the first response of a review counts for it.
      if (round.answered) return
      round.answered = true
      round.more = host.recalled(stageName, !!answer && correct && !round.helped)
      return
    }
    if (this.practice) save(false)
    else {
      const { independent } = assessment.finish(correct, !answer)
      this.publish()
      save(independent)
    }
    if (correct) host.completed(stageName)
  }

  private present(count = false, preserveCount = false) {
    const { example, garden, response, guided, stageName } = this
    if (response) this.interruption.phrase(fresh => this.restart(fresh))
    const phase = response ? 'feedback' : 'visitor'
    const message = response ? 'Listen again.' : guided ? 'Listen with me.' : openings[stageName]
    if (stageName === 'Higher or lower') garden.showPair(phase, [example.voice, example.voice], message, 'nest', true)
    else garden.showBoard(phase, message, stageName === 'Order the notes' ? this.marks : undefined)
    const { notes } = example
    const sing = (birds: Answer, at = 0) => birds.map((bird, i) => tone(example, notes[bird]!, at + i * beat))
    const sung = notes.map((_, bird) => bird)
    let cues = sing(sung)
    if (response) {
      garden.verdict(guided ? '' : response.correct ? 'Right' : 'Not quite')
      garden.picture(drawing(stageName, example, this.marks, response.answer))
      if (stageName === 'Order the notes') {
        const sorted = solution(stageName, example)
        cues = sing(response.answer ?? sorted)
        if (!response.correct) {
          cues[0]!.draw = () => garden.caption('Your row.')
          const second = sing(sorted, (notes.length + 1) * beat)
          second[0]!.draw = () => garden.caption('Now from lowest to highest.')
          cues.push(...second)
        }
      }
    }
    const { draw } = cues[0]!
    cues[0]!.draw = () => {
      this.interruption.heardTarget()
      draw?.()
    }
    this.play([...cues, { at: cues.at(-1)!.at + beat, draw: () => response || guided ? this.finish() : this.ask() }], count, preserveCount)
  }

  private ask() {
    const { garden, stageName, example: { asked } } = this
    if (stageName === 'Higher or lower') garden.ask(`Which bird sang ${asked}?`, asked)
    else garden.ask(stageName === 'Order the notes' ? 'Put the birds in order, from lowest to highest.' : 'How did the tune move?')
  }

  private finish() {
    const { garden, stageName, example, round, assessment } = this
    this.interruption.complete()
    if (!this.response) {
      this.respond(true)
      garden.picture(drawing(stageName, example, this.marks))
    }
    const { answer, correct } = this.response!
    garden.result(explain(stageName, example, answer),
      !correct ? 'Easier retry' : round ? label(stageName) : assessment.mastered ? 'Mastered · Play again' : 'Next round',
      onward[stageName], { count: round ? reviewNote : assessment.summary + this.change })
    this.shown = true
  }

  private get change() {
    if (this.round || this.stageName === 'Follow the tune') return ''
    const step = stepOf(this.assessment.snapshot().trials)
    if (step === this.step) return ''
    const what = levels[this.stageName][step]
    return step > this.step ? ` Up to step ${step}: ${what}.` : ` The next new round goes back to step ${step}: ${what}.`
  }
}
