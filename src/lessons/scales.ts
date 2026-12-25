import type { KeyAnswer, Marks } from '../garden'
import type { Interruption } from '../interruption'
import type { Exercise } from '../review'
import { mixUp } from '../stats'
import { Assessment, countText } from './assessment'
import {
  freshScale, partOf, qualities, qualityOf, reviewScale, revoiced, scaleLengths, scaleOf, scales, type KeyExample, type Quality,
} from './examples'
import { compare, nameIn } from './intervals'
import { KeyLesson, listed, together, type KeyGarden, type KeyHost, type KeyProgress, type Kind, type Task, type Tone } from './notes'

const answers = ['Major', 'Minor'] as const
const numbers = { 3: 'three', 5: 'five', 8: 'eight' } as const
// The steps that differ between major and minor, from 0.
const differing = [2, 5, 6]

// A scale in two parts: say which kind it is, then play it. The answer to the first part waits for the second.
export class ScalesLesson extends KeyLesson {
  protected assessment: Assessment
  // The round that an easier retry rebuilds in parts.
  private whole?: KeyExample
  private opened = false

  constructor(garden: KeyGarden, play: ConstructorParameters<typeof KeyLesson>[3], interruption: Interruption,
    private save: (progress: KeyProgress) => void, host: KeyHost, progress?: KeyProgress) {
    super('Scales', 'Major or minor', garden, play, interruption, host, progress)
    this.assessment = new Assessment(4, 3, progress)
  }

  protected publish() {
    this.save({ ...this.assessment.snapshot(), mastered: this.assessment.mastered, taught: this.taught })
  }

  // The longest scale that is open. Only eight notes count.
  private get length() { return scaleLengths[Math.min(this.taught, 2)]! }

  protected fresh(): [KeyExample, Kind] {
    const counted = this.length === 8
    return [revoiced(freshScale(this.length, counted ? this.assessment.open : [], this.used), this.example?.voice), counted ? 'round' : 'warm']
  }

  protected review({ day }: Exercise) { return reviewScale(day, this.used) }

  protected easier() {
    if (this.kind !== 'easier') this.whole = this.example
    return partOf(this.whole!, 3, this.used)
  }

  protected override get following() {
    const { length } = this.example.notes
    const next = scaleLengths.find(part => part > length && part <= this.whole!.notes.length)
    return next && partOf(this.whole!, next, this.used)
  }

  protected override finished() { this.opened = this.kind === 'warm' && this.length > this.example.notes.length }

  private get quality() { return qualityOf(this.example.notes) }
  // What the open round asks for.
  private get naming() { return this.kind !== 'easier' && this.round?.exercise.day !== 3 }
  private get building() { return this.kind === 'easier' || this.round?.exercise.day !== 1 }

  protected override get opening() {
    const { length } = this.example.notes
    return this.kind === 'warm' ? `Warm-up without a score: the first ${numbers[length as 3 | 5]} notes of a scale.` :
      length === 8 ? 'A whole scale going up.' : `The first ${numbers[length as 3 | 5]} notes of a scale.`
  }

  protected tasks(): Task[] {
    const { notes } = this.example
    const view = { low: notes[0]!, given: notes[0]!, confirm: 'Choose' }
    const restoring = this.kind === 'round' && this.round?.exercise.day === 3
    return [
      ...this.naming ? [{
        ...view, active: [], names: { heading: 'The scale', choices: answers, numbered: true }, question: 'Is the scale major or minor?',
      }] : [],
      ...this.building ? [{
        ...view, several: restoring ? { places: notes.map((note, i) => i === 5 || i === 6 ? undefined : note), once: true } : { places: notes.map(() => undefined) },
        question: restoring ? 'Steps 6 and 7 are missing. Add them on the keys by ear.' :
          `${this.naming ? 'Now play' : 'Play'} the same ${numbers[notes.length as 3 | 5 | 8]} notes in order. The first key is marked.`,
      }] : [],
    ]
  }

  private run(notes: readonly number[]): Tone[] { return notes.map((pitch, at) => ({ pitch, at })) }
  protected heard() { return this.run(this.example.notes) }
  protected override recite(keys: readonly number[]) { return this.run(keys) }

  private given(answers: readonly KeyAnswer[]) {
    const name = answers.find(answer => answer.name)?.name
    return { quality: name === undefined ? undefined : name === 'Major' ? 'major' as const : 'minor' as const, keys: answers.find(answer => answer.keys)?.keys }
  }

  // The player's scale, or a scale of the chosen kind when no keys were asked for.
  private mine(given: readonly KeyAnswer[]) {
    const { quality, keys } = this.given(given)
    const { notes } = this.example
    return keys ?? scaleOf(notes[0]!, quality!, notes.length)
  }

  protected played(answers: readonly KeyAnswer[]): Tone[] {
    const { notes } = this.example
    const [first] = notes as [number]
    const steps = differing.filter(step => step < notes.length)
    return [...this.run(this.mine(answers)), ...steps.flatMap((step, i) => qualities.flatMap((quality, second) =>
      together(first, first + scales[quality][step]!, notes.length + 1 + 3 * i + 1.25 * second, `Step ${step + 1} in ${quality}, over the first note.`)))]
  }

  private misplaced(keys: readonly number[]) { return this.example.notes.flatMap((note, i) => keys[i] === note ? [] : [i]) }

  protected judge(answers: readonly KeyAnswer[]) {
    const { quality, keys } = this.given(answers)
    return [(!this.naming || quality === this.quality) && (!this.building || !!keys && !this.misplaced(keys).length)]
  }

  protected noted(answers: readonly KeyAnswer[]) {
    const { quality, keys } = this.given(answers)
    const step = (i: number) => `step ${i + 1}`
    // On day 3 only steps 6 and 7 are missing. The first note is always there.
    const open = !this.building ? [] : this.round?.exercise.day === 3 ? [5, 6] : [...this.example.notes.keys()].slice(1)
    return [{
      asked: [...this.naming ? [this.quality] : [], ...open.map(step)],
      slips: [...!this.naming || quality === this.quality ? [] : [mixUp(this.quality, quality!)], ...keys ? this.misplaced(keys).map(step) : []],
    }]
  }

  private name(pitch: number) { return nameIn(this.example.notes[0]!, this.quality, pitch) }
  private compared(answers?: readonly KeyAnswer[]) { return compare(this.example.notes, answers ? this.mine(answers) : []) }

  protected explain(answers?: readonly KeyAnswer[]) {
    const { notes } = this.example
    const { quality, keys } = this.given(answers ?? [])
    const scale = `${this.name(notes[0]!)} ${this.quality}`
    const wrong = keys ? this.misplaced(keys) : []
    const all = listed(notes.map(note => this.name(note)))
    if (!answers) return `This was ${scale}: ${all}.`
    const { yours, respelled } = this.compared(answers)
    const slip = wrong.length ? `${wrong.length > 1 ? `your steps ${listed(wrong.map(i => String(i + 1)))} differed: step` : 'your step'} ${wrong[0]! + 1} was ${
      yours(keys![wrong[0]!]!).replace(' ', ' or ')} instead of ${this.name(notes[wrong[0]!]!)}` : ''
    const called = quality !== this.quality ? `you called it ${quality}` : ''
    if (!this.naming) return slip ? `This was ${scale}, but ${slip}.${respelled}` : `You built ${scale}: ${all}.`
    if (!this.building) return `This was ${scale}: ${all}${called && `, but ${called}`}.${respelled}`
    return `This was ${scale}: ${called ? slip ? `${called}, and ${slip}` : `your notes were right, but ${called}` :
      slip ? `your name was right, but ${slip}` : `your name and all ${numbers[notes.length as 3 | 5 | 8]} notes were right`}.${respelled}`
  }

  protected marks(answers?: readonly KeyAnswer[]): Marks {
    const { notes } = this.example
    const mine = answers ? this.mine(answers) : []
    return {
      names: this.compared(answers).names,
      keys: [...notes.map((pitch, i) => ({ pitch, kind: 'heard' as const, order: i + 1 })), ...mine.map((pitch, i) => ({ pitch, kind: 'yours' as const, order: i + 1 }))],
    }
  }

  protected override get summary() {
    if (this.kind !== 'warm') return super.summary
    const next = numbers[scaleLengths[Math.min(this.opened ? this.taught : this.taught + 1, 2)]!]
    return `Warm-up: this round does not count. ${this.opened ? `Scales of ${next} notes are open now.` :
      `One right answer without help opens ${next} notes.`} ${countText(this.count)}`
  }
}
