import type { KeyAnswer, Marks } from '../garden'
import type { Interruption } from '../interruption'
import { sentences, type Line } from '../language'
import type { Exercise } from '../review'
import { mixUp } from '../stats'
import { Assessment, countText } from './assessment'
import {
  freshScale, kinds, partOf, qualities, qualityOf, reviewScale, revoiced, scaleLengths, scaleOf, scales, type KeyExample, type Quality,
} from './examples'
import { compare, nameIn } from './intervals'
import { KeyLesson, together, type KeyGarden, type KeyHost, type KeyProgress, type Kind, type Task, type Tone } from './notes'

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

  protected override get opening(): Line {
    const { length } = this.example.notes
    return this.kind === 'warm' ? t => t.scales.warm(length) : length === 8 ? t => t.scales.whole : t => t.scales.start(length)
  }

  protected tasks(): Task[] {
    const { naming, example: { notes } } = this
    const { length } = notes
    const view: Omit<Task, 'question'> = { low: notes[0]!, given: notes[0]!, confirm: t => t.page.choose }
    const restoring = this.kind === 'round' && this.round?.exercise.day === 3
    return [
      ...naming ? [{
        ...view, active: [], names: { heading: (t => t.scales.name) as Line, choices: kinds, numbered: true }, question: (t => t.scales.ask) as Line,
      }] : [],
      ...this.building ? [{
        ...view, several: restoring ? { places: notes.map((note, i) => i === 5 || i === 6 ? undefined : note), once: true } : { places: notes.map(() => undefined) },
        question: (restoring ? t => t.scales.restore : naming ? t => t.scales.nowPlay(length) : t => t.scales.play(length)) as Line,
      }] : [],
    ]
  }

  private run(notes: readonly number[]): Tone[] { return notes.map((pitch, at) => ({ pitch, at })) }
  protected heard() { return this.run(this.example.notes) }
  protected override recite(keys: readonly number[]) { return this.run(keys) }

  private given(answers: readonly KeyAnswer[]) {
    return { quality: answers.find(answer => answer.name)?.name as Quality | undefined, keys: answers.find(answer => answer.keys)?.keys }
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
      together(first, first + scales[quality][step]!, notes.length + 1 + 3 * i + 1.25 * second, t => t.scales.step(step + 1, quality))))]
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

  protected explain(answers?: readonly KeyAnswer[]): Line {
    const { naming, building, quality, example: { notes } } = this
    const { quality: called, keys } = this.given(answers ?? [])
    const [wrong, all] = [keys ? this.misplaced(keys) : [], notes.map(note => this.name(note))]
    if (!answers) return t => t.scales.solution(all[0]!, quality, all)
    const { yours, respelled } = this.compared(answers)
    const [at] = wrong
    return sentences(t => t.scales.explain({
      root: all[0]!, quality, notes: all, naming, building, ...naming && called !== quality && { called },
      ...at !== undefined && { slip: { steps: wrong.map(i => i + 1), mine: yours(keys![at]!), right: all[at]! } },
    }), respelled)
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
    const next = scaleLengths[Math.min(this.opened ? this.taught : this.taught + 1, 2)]!
    return sentences(t => t.scales.warmCount, this.opened ? t => t.scales.opened(next) : t => t.scales.opens(next), countText(this.count))
  }
}
