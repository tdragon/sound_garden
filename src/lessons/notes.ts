import { chordGain, keyGain, pairGain, type Cue } from '../audio'
import { beat } from '../calibration'
import type { KeyAnswer, KeysView, Marks, mountGarden, Place } from '../garden'
import type { Interruption } from '../interruption'
import { namesOf, staffPitches, staffPlaces } from '../keyboard'
import { label } from '../map'
import type { BlendStage, ChordStage, Exercise, KeyStage, Round } from '../review'
import { callLength, type Player } from '../sounds'
import type { Answer } from '../stats'
import { Assessment, cardText, reviewNote, type Progress } from './assessment'
import { easierNotes, firstNotes, freshNotes, reviewNotes, type KeyExample } from './examples'
import type { Host } from './taps'

export type KeyGarden = Pick<ReturnType<typeof mountGarden>, 'showKeys' | 'mark' | 'caption' | 'verdict' | 'result' | 'slow'>
export type KeyHost = Pick<Host, 'go' | 'completed' | 'recalled' | 'answered'> & { prepare(voice: Player, low: number, size?: number): void }
type Play = (cues: Cue[], count?: boolean, preserveCount?: boolean) => void

export interface KeyProgress extends Progress {
  mastered: boolean
  // How many practice rounds of the first visit are done. In Scales how many lengths were opened.
  taught: number
}

// A counted round, a practice round of the first visit, a warm-up, an easier retry or a round without a score.
export type Kind = 'round' | 'first' | 'warm' | 'easier' | 'open'
// What one answer was asked for and what went wrong in it, for Your results.
export type Noted = Required<Pick<Answer, 'asked' | 'slips'>>
export type Task = KeysView & { question: string }
// A note at a beat, for one call or longer. `beside` is the other note of its pair or the others of its
// chord, `says` the caption from there on and `shows` what the keys show from there on.
export interface Tone { pitch: number, at: number, length?: number, beside?: number | readonly number[], says?: string, shows?: Marks }

// Both notes of a pair at once, then one after the other.
export const together = (one: number, two: number, at: number, says?: string): Tone[] =>
  [{ pitch: one, beside: two, at, says }, { pitch: two, beside: one, at }]
export const apart = (one: number, two: number, at: number): Tone[] =>
  [{ pitch: one, beside: two, at }, { pitch: two, beside: one, at: at + 1 }]

// Up to three notes at once, then one after the other at the same level.
export const chord = (notes: readonly number[], at: number, first: Pick<Tone, 'says' | 'shows'> = {}): Tone[] => notes.map((pitch, i) => {
  const others = notes.filter(other => other !== pitch)
  return { pitch, at, ...others.length && { beside: others.length > 1 ? others : others[0]! }, ...!i && first }
})
export const broken = (notes: readonly number[], at: number, first?: Pick<Tone, 'says' | 'shows'>): Tone[] =>
  chord(notes, at, first).map((tone, i) => ({ ...tone, at: at + i }))

export const listed = (parts: readonly string[]) => parts.join(', ').replace(/, ([^,]+)$/, ' and $1')

// What the levels at the piano share: hear notes, answer on the keys, compare.
export abstract class KeyLesson {
  protected example!: KeyExample
  protected kind: Kind = 'round'
  protected round?: Round
  protected taught: number
  private answers: KeyAnswer[] = []
  protected guided = false
  // The round was heard again or slowly.
  private helped = false
  // The first round of a visit, until its notes sound.
  private visiting = false
  // Whether each answer of the round was right, once all are in.
  private results?: readonly boolean[]

  constructor(
    protected stageName: KeyStage | BlendStage | ChordStage, private onward: Place, protected garden: KeyGarden, protected play: Play,
    private interruption: Interruption, private host: KeyHost, progress?: KeyProgress,
  ) {
    this.taught = progress?.taught ?? 0
  }

  protected abstract get assessment(): Assessment
  protected abstract publish(): void
  // The next round of the level, a review and an easier retry of the open round.
  protected abstract fresh(): [KeyExample, Kind]
  protected abstract review(exercise: Exercise): KeyExample
  protected abstract easier(): KeyExample
  // What comes after a right answer to one part of an easier retry.
  protected get following(): KeyExample | undefined { return undefined }
  // One question for each answer the player confirms.
  protected abstract tasks(): Task[]
  // What plays before the answer, or with every right note after it.
  protected abstract heard(after: boolean): Tone[]
  protected abstract played(answers: readonly KeyAnswer[]): Tone[]
  // How the notes of an unfinished answer sound.
  protected recite(_keys: readonly number[]): Tone[] { return [] }
  // The place in heard() of the first note that says something about the answer. The first note of all
  // is given or sounds with the next one.
  protected get telling() { return 1 }
  // The result offers to change the middle note of its chord.
  protected get turning() { return false }
  turn() {}
  // What plays before the first round of a visit.
  protected lead(): Tone[] { return [] }
  protected abstract judge(answers: readonly KeyAnswer[]): boolean[]
  // One sentence on what was right or wrong. Without answers it only tells the solution.
  protected abstract explain(answers?: readonly KeyAnswer[]): string
  protected abstract marks(answers?: readonly KeyAnswer[]): Marks
  // One for each result of judge(). An easier retry has none.
  protected abstract noted(answers: readonly KeyAnswer[]): Noted[]

  get voice() { return this.example.voice }
  // The note that sounds with every key the player tries.
  get beside(): number | undefined { return undefined }
  get count() { return this.assessment.count }
  get card() { return cardText(this.count) }
  protected get used() { return this.assessment.snapshot().used }
  protected get summary() { return this.assessment.summary }

  stage(count = false) { this.advance(count, true) }

  private advance(count = false, visiting = false) {
    this.round = undefined
    this.visiting = visiting
    this.start(...this.fresh(), count)
  }

  recall(exercise: Exercise, count = false) {
    this.round = { exercise, answered: false, more: false, helped: this.garden.slow }
    this.visiting = false
    this.start(this.review(exercise), 'round', count)
  }

  next() {
    if (this.results?.includes(false)) {
      if (this.kind === 'first') this.start(this.example, 'first')
      else this.start(this.easier(), 'easier')
    } else if (this.kind === 'easier' && this.following) this.start(this.following, 'easier')
    else if (this.round) this.host.go(this.round.more ? 'Review' : this.stageName)
    else this.advance()
  }

  private start(example: KeyExample, kind: Kind, count = false) {
    this.example = example
    this.kind = kind
    this.guided = false
    this.helped = this.garden.slow
    this.answers = []
    this.results = undefined
    this.interruption.phrase(fresh => this.restart(fresh))
    const { assessment } = this
    if (this.round) assessment.use(example.id)
    else if (kind === 'round') {
      assessment.begin(example.id)
      if (this.garden.slow) assessment.help()
    } else {
      assessment.practise(example.id)
      assessment.help()
      assessment.use(example.id)
    }
    this.publish()
    this.present(count)
  }

  restart(fresh: boolean) {
    if (!fresh || this.results || this.kind === 'first' || this.kind === 'easier') this.present(true)
    else if (this.round) this.recall(this.round.exercise, true)
    else this.advance(true)
  }

  again(preserveCount = false) {
    this.assessment.help()
    this.helped = true
    if (this.round) this.round.helped = true
    this.present(false, preserveCount)
  }

  assist() {
    if (this.results) return
    this.assessment.help()
    this.guided = true
    this.present(true)
  }

  // Hearing the own answer before Choose is free.
  hear(keys: readonly number[]) { this.play(this.cues(this.recite(keys))) }

  confirm(answer: KeyAnswer) {
    this.answers.push(answer)
    if (this.answers.length < this.tasks().length) return this.ask()
    this.respond(this.judge(this.answers))
    this.present()
  }

  // With help from the guide every answer is right, but the round does not count.
  private respond(results: readonly boolean[]) {
    const { round, guided, host, stageName } = this
    const right = !results.includes(false)
    this.results = results
    const save = (alone: boolean) => {
      if (guided || this.kind === 'open') return
      const noted = this.kind === 'easier' ? [] : this.noted(this.answers)
      results.forEach((right, i) => host.answered(stageName, { right, help: !alone, review: !!round, ...noted[i] }))
    }
    if (round) {
      save(!round.answered && !round.helped)
      // Only the first response of a review counts for it.
      if (round.answered) return
      round.answered = true
      this.recalled(round.exercise)
      round.more = host.recalled(stageName, right && !guided && !round.helped)
      return
    }
    if (right && (this.kind === 'first' || this.kind === 'warm' && !guided && !this.helped)) this.taught++
    save(this.kind === 'round' && this.assessment.finish(results, guided).independent)
    this.finished()
    this.publish()
    if (right && this.kind !== 'open') host.completed(stageName)
  }

  protected finished() {}
  protected recalled(_exercise: Exercise) {}

  protected cues(tones: readonly Tone[], from = 0) {
    const { garden, example: { voice } } = this
    return tones.map(({ pitch, at, length = callLength(), beside, says, shows }): Cue => ({
      at: (from + at) * beat, sound: { voice, pitch, ...beside !== undefined && { beside } }, sustain: length,
      gain: beside === undefined ? keyGain : typeof beside === 'number' ? pairGain : chordGain,
      ...shows ? { draw: () => garden.mark(shows, says) } : says && { draw: () => garden.caption(says) },
    }))
  }

  private present(count = false, preserveCount = false) {
    const { garden, results, guided, example: { voice }, answers } = this
    const tasks = this.tasks()
    const task = tasks[answers.length]!
    const lead = this.visiting && !results ? this.lead() : []
    const opening = guided ? 'Listen with me.' : this.opening
    if (results) {
      this.interruption.phrase(fresh => this.restart(fresh))
      garden.showKeys('feedback', guided ? 'Listen again.' : 'What you heard.', this.result())
      garden.verdict(guided || this.kind === 'open' ? '' : results.includes(false) ? 'Not quite' : 'Right')
    } else if (lead.length) garden.showKeys('visitor', 'First an example.', { low: task.low, active: [], confirm: task.confirm })
    else garden.showKeys('visitor', opening, task)
    this.host.prepare(voice, tasks[0]!.low, tasks[0]!.size)
    const heard = this.heard(!!results)
    const cues = this.cues(heard, lead.length && lead.at(-1)!.at + 3)
    cues[this.telling]!.draw = () => this.interruption.heardTarget()
    if (lead.length) {
      cues[0]!.draw = () => {
        this.visiting = false
        garden.showKeys('visitor', opening, task)
      }
      cues.unshift(...this.cues(lead))
    }
    if (results && !guided) {
      const mine = this.played(answers)
      cues.push(...this.cues(mine.map((tone, i) => i ? tone : { says: 'Your answer.', ...tone }), heard.at(-1)!.at + 2))
    }
    this.play([...cues, { at: cues.at(-1)!.at + beat, draw: () => results || guided ? this.finish() : this.ask() }], count, preserveCount)
  }

  protected get opening() { return 'Listen.' }

  protected ask(message?: string) {
    const task = this.tasks()[this.answers.length]!
    this.garden.showKeys('question', message ?? task.question, task)
  }

  private result(): KeysView {
    const [{ low, size }] = this.tasks() as [Task]
    return { low, ...size && { size }, ...this.turning && { turning: true }, active: [], marks: this.marks(this.guided ? undefined : this.answers) }
  }

  protected finish() {
    const { garden, round, stageName, guided } = this
    this.interruption.complete()
    if (!this.results) {
      this.respond(this.judge([]).map(() => true))
      garden.showKeys('feedback', '', this.result())
    } else garden.mark(this.result().marks!)
    const next = this.results!.includes(false) ? this.kind === 'first' ? 'Try again' : 'Easier retry' :
      this.kind === 'easier' && this.following ? 'Next part' : round ? round.more ? 'Next leap' : label(stageName) : this.count.mastered ? 'Mastered · Play again' : 'Next round'
    garden.result(this.explain(guided ? undefined : this.answers), next, this.onward, { count: round ? reviewNote : this.summary })
  }
}

const letterOf = (pitch: number) => namesOf(pitch)[0]!
const letters = new Map(staffPitches.map(pitch => [pitch, letterOf(pitch)]))
const five = { low: 60, active: staffPitches }

export class NotesLesson extends KeyLesson {
  protected assessment: Assessment

  constructor(garden: KeyGarden, play: Play, interruption: Interruption, private save: (progress: KeyProgress) => void,
    host: KeyHost, progress?: KeyProgress) {
    super('Named notes', 'Intervals', garden, play, interruption, host, progress)
    this.assessment = new Assessment(10, 8, progress, 'note')
  }

  protected publish() {
    this.save({ ...this.assessment.snapshot(), mastered: this.assessment.mastered, taught: this.taught })
  }

  protected fresh(): [KeyExample, Kind] {
    return this.taught < 2 ? [firstNotes(this.taught, this.used), 'first'] : [freshNotes(this.used), 'round']
  }

  protected review({ day }: Exercise) { return reviewNotes(day, this.used) }
  protected easier() { return easierNotes(this.used) }

  // On day 7 the first note is heard and the second one is read from the staff.
  private get reading() { return this.kind === 'round' && this.round?.exercise.day === 7 }
  // The first mystery note asks for its key only. Names and the staff appear once it is found.
  private get mystery() { return this.kind === 'first' && this.example.notes[0] !== 64 }

  protected override get opening() {
    return this.example.notes.length > 1 && !this.reading ? 'A starting note, then two notes.' : 'A starting note, then one note.'
  }

  protected tasks(): Task[] {
    const { notes } = this.example
    if (this.mystery) return [{ ...five, question: 'Find the note after the starting note on the keys.' }]
    if (this.reading) {
      return [{ ...five, places: true, question: 'Find the key and the staff place of the note.' },
        { ...five, shown: notes[1], question: 'Find the key of this note on the staff.' }]
    }
    const names = { heading: 'Name', choices: staffPitches.map(letterOf) }
    return notes.map((_, i) => ({
      ...five, names, places: true,
      question: `${notes.length < 2 ? 'The note' : i ? 'Second note' : 'First note'}: find its key, name and staff place.`,
    }))
  }

  protected heard(after: boolean): Tone[] {
    const { notes } = this.example
    return [60, ...this.reading && !after ? notes.slice(0, 1) : notes].map((pitch, at) => ({ pitch, at }))
  }

  protected played(answers: readonly KeyAnswer[]): Tone[] { return answers.map(({ key }, at) => ({ pitch: key!, at })) }

  // The wrong parts of one answer.
  private slips(i: number, { key, name, place }: KeyAnswer) {
    const pitch = this.example.notes[i]!
    const { names, places } = this.tasks()[i]!
    return [
      ...key === pitch ? [] : [`key ${letterOf(key!)}`],
      ...!names || name === letterOf(pitch) ? [] : [`name ${name}`],
      ...!places || place === pitch ? [] : [`staff place ${letterOf(place!)}`],
    ]
  }

  protected judge(answers: readonly KeyAnswer[]) {
    return this.example.notes.map((_, i) => !!answers[i] && !this.slips(i, answers[i]).length)
  }

  protected noted(answers: readonly KeyAnswer[]) {
    return this.example.notes.map((pitch, i): Noted => {
      const { names, places } = this.tasks()[i]!
      const { key, name, place } = answers[i]!
      return {
        asked: [letterOf(pitch), 'key', ...names ? ['name'] : [], ...places ? ['place'] : []],
        slips: [...key === pitch ? [] : ['key'], ...!names || name === letterOf(pitch) ? [] : ['name'], ...!places || place === pitch ? [] : ['place']],
      }
    })
  }

  protected explain(answers?: readonly KeyAnswer[]) {
    const { notes } = this.example
    const slips = notes.map((_, i) => answers ? this.slips(i, answers[i]!) : [])
    const missed = slips.some(slip => slip.length)
    if (this.mystery && missed) return `Your key was ${answers![0]!.key! > notes[0]! ? 'higher' : 'lower'} than the note you heard.`
    const told = notes.map((pitch, i) => {
      const what = this.reading ? i ? 'the note on the staff' : 'the note you heard' : notes.length < 2 ? 'the note' : i ? 'the second note' : 'the first note'
      return missed && !slips[i]!.length ? '' : `${what} was ${letterOf(pitch)}${slips[i]!.length ? `, but you gave ${listed(slips[i]!)}` : ''}`
    }).filter(Boolean).join(missed ? ', and ' : ' and ')
    return `T${told.slice(1)}.`
  }

  protected marks(answers?: readonly KeyAnswer[]): Marks {
    const { notes } = this.example
    const order = (i: number) => notes.length > 1 ? i + 1 : undefined
    const keys: Marks['keys'] = [
      ...notes.map((pitch, i) => ({ pitch, kind: 'heard' as const, order: order(i) })),
      ...answers?.map(({ key }, i) => ({ pitch: key!, kind: 'yours' as const, order: order(i) })) ?? [],
    ]
    if (this.mystery && answers && answers[0]!.key !== notes[0]) return { names: new Map(), keys }
    return {
      names: letters, keys,
      staff: {
        notes: notes.flatMap((pitch, column) => {
          const place = answers?.[column]?.place
          return [{ pitch, kind: 'heard' as const, column, name: letterOf(pitch) },
            ...place === undefined ? [] : [{ pitch: place, kind: 'yours' as const, column, name: letterOf(place) }]]
        }),
        text: notes.map((pitch, i) => {
          const place = answers?.[i]?.place
          return `${letterOf(pitch)} is ${staffPlaces[pitch]}.${place === undefined ? '' : ` Your place: ${staffPlaces[place]}.`}`
        }).join(' '),
      },
    }
  }
}
