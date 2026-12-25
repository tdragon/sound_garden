import type { KeyAnswer, Marks, Place } from '../garden'
import type { Interruption } from '../interruption'
import type { ChordStage, Exercise } from '../review'
import { mixUp } from '../stats'
import { Assessment } from './assessment'
import { stepOf } from './birds'
import {
  chordOn, easierChanges, freshChanges, freshTriad, qualityOf, repeated, reviewChanges, reviewTriad, revoiced, triadExample, triadOf, triadStep,
  type KeyExample, type Quality,
} from './examples'
import { compare, nameIn, otherKind as other } from './intervals'
import { broken, chord, KeyLesson, listed, type KeyGarden, type KeyHost, type KeyProgress, type Kind, type Task, type Tone } from './notes'

type Play = ConstructorParameters<typeof KeyLesson>[3]
type Shown = Marks['keys'][number]['kind']
const answers = ['Major', 'Minor'] as const
const say = (name: string) => name.replace(' ', ' or ')
const shown = (notes: readonly number[], kind: Shown) => notes.map(pitch => ({ pitch, kind }))
const triadLevels = ['one note at a time, then together', 'only together']

// What the three chord games share: sets of six and their steps.
abstract class ChordLesson extends KeyLesson {
  protected assessment: Assessment
  // What each step plays.
  protected abstract readonly levels: readonly string[]

  constructor(stage: ChordStage, onward: Place, garden: KeyGarden, play: Play, interruption: Interruption,
    private save: (progress: KeyProgress) => void, host: KeyHost, progress?: KeyProgress) {
    super(stage, onward, garden, play, interruption, host, progress)
    this.assessment = new Assessment(6, 5, progress)
  }

  protected publish() {
    this.save({ ...this.assessment.snapshot(), mastered: this.assessment.mastered, taught: this.taught })
  }

  private stepAfter(trials: number) { return stepOf(this.assessment.snapshot().trials.slice(0, trials), this.levels.length === 2 ? 2 : 3) }
  protected get step() { return this.stepAfter(Infinity) }

  protected override get summary() {
    const { step } = this
    const before = this.stepAfter(-1)
    if (this.kind === 'easier' || step === before) return super.summary
    return `${super.summary} ${step > before ? `Up to step ${step}` : `The next new round goes back to step ${step}`}: ${this.levels[step - 1]}.`
  }
}

// One chord of three notes, major or minor.
abstract class TriadLesson extends ChordLesson {
  protected readonly levels = triadLevels

  protected fresh(): [KeyExample, Kind] { return [revoiced(freshTriad(this.step as 1 | 2, this.used), this.example?.voice), 'round'] }
  protected review({ day }: Exercise) { return reviewTriad(day, this.used) }
  protected get quality() { return qualityOf(this.example.notes) }
  protected name(pitch: number) { return nameIn(this.example.notes[0]!, this.quality, pitch) }
  // The chord on the same lowest note with this third.
  protected version(quality: Quality) { return triadOf(this.example.notes[0]!, quality) }
  protected get called() { return `This was ${this.name(this.example.notes[0]!)} ${this.quality}: ${listed(this.example.notes.map(note => this.name(note)))}` }

  protected apart(notes: readonly number[], at = 0, first?: Pick<Tone, 'says'>) { return [...broken(notes, at, first), ...chord(notes, at + 3)] }

  // Step 1 plays one note at a time first, step 2 the chord twice.
  protected get slowly() { return triadStep(this.example.notes) === 1 }

  protected heard(after: boolean): Tone[] {
    const { notes } = this.example
    return after || this.slowly ? this.apart(notes) : [...chord(notes, 0), ...chord(notes, 2)]
  }

  protected shownWith(mine: readonly number[] = []): Marks {
    const { notes } = this.example
    return { names: compare(notes, mine).names, keys: [...shown(notes, 'heard'), ...shown(mine, 'yours')] }
  }
}

export class MajorMinorLesson extends TriadLesson {
  constructor(garden: KeyGarden, play: Play, interruption: Interruption, save: (progress: KeyProgress) => void, host: KeyHost, progress?: KeyProgress) {
    super('Major or minor', 'Build the chord', garden, play, interruption, save, host, progress)
  }

  // The retry names the other chord on this note too, so neither is new after it.
  protected easier() {
    const { notes, voice } = this.example
    this.assessment.use(repeated(triadExample(notes[0]!, other(this.quality), voice), this.used).id)
    return repeated(this.example, this.used)
  }

  protected override get slowly() {
    return this.kind === 'easier' || (this.round ? this.round.exercise.day === 1 : super.slowly)
  }

  protected override get opening() {
    return this.kind === 'easier' ? 'First a major and a minor chord, then your chord again.' :
      this.slowly ? 'Three notes, one at a time, then together.' : 'Three notes together, twice.'
  }

  protected tasks(): Task[] {
    const [low] = this.example.notes as [number]
    return [{
      low, given: low, active: [], confirm: 'Choose', names: { heading: 'Your answer', choices: answers, numbered: true }, question: 'Is the chord major or minor?',
    }]
  }

  protected override heard(after: boolean): Tone[] {
    if (after || this.kind !== 'easier') return super.heard(after)
    return [
      ...chord(this.version('major'), 0, { says: 'This one is major.' }), ...chord(this.version('minor'), 2, { says: 'This one is minor.' }),
      ...this.apart(this.example.notes, 5, { says: 'Now your chord again.' }),
    ]
  }

  private chosen([answer]: readonly KeyAnswer[]): Quality | undefined { return answer && (answer.name === 'Major' ? 'major' : 'minor') }
  protected played(answers: readonly KeyAnswer[]) { return this.apart(this.version(this.chosen(answers)!)) }
  protected judge(answers: readonly KeyAnswer[]) { return [this.chosen(answers) === this.quality] }
  protected noted(answers: readonly KeyAnswer[]) {
    const [asked, chosen] = [this.quality, this.chosen(answers)!]
    return [{ asked: [asked], slips: asked === chosen ? [] : [mixUp(asked, chosen)] }]
  }

  protected explain(answers: readonly KeyAnswer[] = []) {
    const chosen = this.chosen(answers)
    if (!chosen || chosen === this.quality) return `${this.called}.`
    const mine = this.version(chosen)
    const { yours, respelled } = compare(this.example.notes, mine)
    return `${this.called}, but you chose ${chosen}, where the middle note is one key ${chosen === 'major' ? 'higher' : 'lower'}: ${yours(mine[1]!)}.${respelled}`
  }

  protected marks(answers: readonly KeyAnswer[] = []) {
    const chosen = this.chosen(answers)
    return this.shownWith(chosen && this.version(chosen))
  }
}

export class BuildLesson extends TriadLesson {
  // Change the middle note has moved it.
  private turned = false

  constructor(garden: KeyGarden, play: Play, interruption: Interruption, save: (progress: KeyProgress) => void, host: KeyHost, progress?: KeyProgress) {
    super('Build the chord', 'Chord changes', garden, play, interruption, save, host, progress)
  }

  protected easier() { return repeated(this.example, this.used) }
  // Only the middle note is missing.
  private get single() { return this.kind === 'easier' || this.round?.exercise.day === 1 }

  protected override get opening() { return this.slowly ? 'Three notes, one at a time, then together.' : 'Three notes together, twice.' }

  protected tasks(): Task[] {
    const [low, , top] = this.example.notes as [number, number, number]
    return [{
      low, given: low, confirm: 'Choose', several: { places: [low, undefined, this.single ? top : undefined], once: true },
      question: this.single ? 'The lowest and the top note are there. Add the middle note by ear.' : 'The lowest note is there. Add the two other notes by ear.',
    }]
  }

  protected override recite(keys: readonly number[]) { return chord(this.sorted(keys), 0) }
  private sorted(keys: readonly number[]) { return [...keys].sort((a, b) => a - b) }
  private mine([answer]: readonly KeyAnswer[]) { return answer && this.sorted(answer.keys!) }

  protected played(answers: readonly KeyAnswer[]) { return this.apart(this.mine(answers)!) }
  protected judge(answers: readonly KeyAnswer[]) { return [this.mine(answers)?.join() === this.example.notes.join()] }
  protected noted(answers: readonly KeyAnswer[]) {
    const [, middle, top] = this.example.notes
    const mine = this.mine(answers)!
    const open = [{ note: middle!, name: 'middle note' }, ...this.single ? [] : [{ note: top!, name: 'top note' }]]
    return [{ asked: open.map(({ name }) => name), slips: open.filter(({ note }) => !mine.includes(note)).map(({ name }) => name) }]
  }

  protected explain(answers: readonly KeyAnswer[] = []) {
    const { notes } = this.example
    const mine = this.mine(answers) ?? notes
    const { yours, respelled } = compare(notes, mine)
    const names = (all: readonly number[], without: readonly number[], name: (pitch: number) => string) =>
      listed(all.filter(note => !without.includes(note)).map(note => say(name(note))))
    return mine.join() === notes.join() ? `${this.called}.` : `${this.called}, but you played ${names(mine, notes, yours)} instead of ${names(notes, mine, note => this.name(note))}.${respelled}`
  }

  protected marks(answers: readonly KeyAnswer[] = []) { return this.shownWith(this.mine(answers)) }

  protected override finish() {
    this.turned = false
    super.finish()
  }

  protected override get turning() { return true }

  // The chord as it is, then with its middle note one key away. The state follows the sound.
  override turn() {
    const now = this.turned ? other(this.quality) : this.quality
    const [from, to] = [this.version(now), this.version(other(now))] as [number[], number[]]
    // Each chord has the names of its own scale, so the notes that stay can change their names.
    const spelled = (quality: Quality) => this.version(quality).map(note => nameIn(to[0]!, quality, note))
    const [before, after] = [spelled(now), spelled(other(now))]
    const renamed = before[0] === after[0] ? '' : `, now written ${after[0]} and ${after[2]}`
    const cues = this.cues([...chord(from, 0), ...chord(to, 1.5)])
    cues[3]!.draw = () => {
      this.turned = !this.turned
      this.garden.mark({ names: new Map(to.map((note, i) => [note, after[i]!])), keys: shown(to, 'heard') },
        `Now it is ${other(now)}: the middle note moved one key ${now === 'major' ? 'down' : 'up'}, from ${before[1]} to ${after[1]}. ${before[0]} and ${before[2]} stay${renamed}.`)
    }
    this.play(cues)
  }
}

// The chord on step 1 of a key, then some of the chords on steps 1, 4 and 5.
export class ChangesLesson extends ChordLesson {
  protected readonly levels = ['two chords', 'three chords', 'four chords']
  // The first chord of an easier retry is given.
  private helping = false

  constructor(garden: KeyGarden, play: Play, interruption: Interruption, save: (progress: KeyProgress) => void, host: KeyHost, progress?: KeyProgress) {
    super('Chord changes', 'Mix', garden, play, interruption, save, host, progress)
  }

  protected fresh(): [KeyExample, Kind] { return [revoiced(freshChanges(this.step, this.used), this.example?.voice), 'round'] }
  protected review({ day }: Exercise) { return reviewChanges(day, this.used) }
  protected easier() {
    this.helping = this.steps.length === 2
    return easierChanges(this.example, this.used)
  }

  private get home() { return this.example.notes[0]! }
  private get steps() { return this.example.notes.slice(1) }
  private notes(step: number) { return chordOn(this.home, step) }
  private name(pitch: number) { return nameIn(this.home, 'major', pitch) }
  private letter(step: number) { return this.name(this.notes(step)[0]!) }

  protected override get opening() { return 'First the chord called Home.' }
  // Home comes first and is the same in every round of its key.
  protected override get telling() { return 4 }

  protected tasks(): Task[] {
    const { home, steps } = this
    const first = this.kind === 'easier' && this.helping
    return [{
      low: home, size: 15, given: home, active: [], confirm: 'Choose', several: { places: steps.map((step, i) => first && !i ? step : undefined), chords: true },
      question: first ? 'The first chord is there. Which one came next?' : `Which ${['two', 'three', 'four'][steps.length - 2]} chords came after Home? Put them in order.`,
    }]
  }

  private shows(step: number, kind: Shown): Marks {
    const notes = this.notes(step)
    return { names: new Map(notes.map(note => [note, this.name(note)])), keys: shown(notes, kind) }
  }

  protected heard(after: boolean): Tone[] {
    const { steps } = this
    if (!after) return [...chord(this.notes(1), 0, { says: 'This is Home.' }), ...steps.flatMap((step, i) => chord(this.notes(step), i + 2, i ? {} : { says: 'Now the chords.' }))]
    return steps.flatMap((step, i) => chord(this.notes(step), i, { says: `Chord ${i + 1} was ${this.letter(step)}.`, shows: this.shows(step, 'heard') }))
  }

  protected played([answer]: readonly KeyAnswer[]) {
    return answer!.keys!.flatMap((step, i) => chord(this.notes(step), i, { says: `Your chord ${i + 1} was ${this.letter(step)}.`, shows: this.shows(step, 'yours') }))
  }

  protected override recite(keys: readonly number[]) { return keys.flatMap((step, i) => chord(this.notes(step), i)) }

  // The place of the first chord that differs, or -1.
  private slip([answer]: readonly KeyAnswer[]) { return answer ? this.steps.findIndex((step, i) => answer.keys![i] !== step) : -1 }
  protected judge(answers: readonly KeyAnswer[]) { return [!!answers.length && this.slip(answers) < 0] }
  protected noted([answer]: readonly KeyAnswer[]) {
    const { steps } = this
    const slips = steps.flatMap((step, i) => step === answer!.keys![i] ? [] : [mixUp(String(step), String(answer!.keys![i]))])
    return [{ asked: steps.map(String), slips: [...new Set(slips)] }]
  }

  protected explain(answers: readonly KeyAnswer[] = []) {
    const { steps } = this
    const at = this.slip(answers)
    const mine = answers[0]?.keys![at]
    return `The chords were ${listed(steps.map(step => this.letter(step)))}${at < 0 ? `, on steps ${listed(steps.map(String))}` :
      `. Your chord ${at + 1} was ${this.letter(mine!)} (step ${mine}), not ${this.letter(steps[at]!)} (step ${steps[at]})`}. Step 1 feels like home, the place where the music comes to rest.`
  }

  // The first chord that differs, else the first one.
  protected marks(answers: readonly KeyAnswer[] = []): Marks {
    const at = Math.max(0, this.slip(answers))
    const heard = this.shows(this.steps[at]!, 'heard')
    const mine = answers.length ? this.shows(answers[0]!.keys![at]!, 'yours') : undefined
    return { names: new Map([...heard.names, ...mine?.names ?? []]), keys: [...heard.keys, ...mine?.keys ?? []] }
  }
}
