import type { KeyAnswer, Marks, Place } from '../garden'
import type { Interruption } from '../interruption'
import { sentences, type Line, type Texts } from '../language'
import type { ChordStage, Exercise } from '../review'
import { mixUp } from '../stats'
import { Assessment } from './assessment'
import { stepOf } from './birds'
import {
  chordOn, easierChanges, freshChanges, freshTriad, kinds, qualityOf, repeated, reviewChanges, reviewTriad, revoiced, triadExample, triadOf, triadStep,
  type BirdStep, type KeyExample, type Quality,
} from './examples'
import { compare, nameIn, otherKind as other } from './intervals'
import { broken, chord, KeyLesson, type KeyGarden, type KeyHost, type KeyProgress, type Kind, type Task, type Tone } from './notes'

type Play = ConstructorParameters<typeof KeyLesson>[3]
type Shown = Marks['keys'][number]['kind']
const shown = (notes: readonly number[], kind: Shown) => notes.map(pitch => ({ pitch, kind }))

// What the three chord games share: sets of six and their steps.
abstract class ChordLesson extends KeyLesson {
  protected assessment: Assessment
  // The last step, and what each step plays.
  protected abstract readonly top: 2 | 3
  protected abstract level(t: Texts, step: BirdStep): string

  constructor(stage: ChordStage, onward: Place, garden: KeyGarden, play: Play, interruption: Interruption,
    private save: (progress: KeyProgress) => void, host: KeyHost, progress?: KeyProgress) {
    super(stage, onward, garden, play, interruption, host, progress)
    this.assessment = new Assessment(6, 5, progress)
  }

  protected publish() {
    this.save({ ...this.assessment.snapshot(), mastered: this.assessment.mastered, taught: this.taught })
  }

  private stepAfter(trials: number) { return stepOf(this.assessment.snapshot().trials.slice(0, trials), this.top) }
  protected get step() { return this.stepAfter(Infinity) }

  protected override get summary() {
    const { step } = this
    const before = this.stepAfter(-1)
    if (this.kind === 'easier' || step === before) return super.summary
    return sentences(super.summary, t => t.common[step > before ? 'stepUp' : 'stepDown'](step, this.level(t, step)))
  }
}

// One chord of three notes, major or minor.
abstract class TriadLesson extends ChordLesson {
  protected readonly top = 2
  protected level({ chords: { levels } }: Texts, step: BirdStep) { return step === 1 ? levels[1] : levels[2] }

  protected fresh(): [KeyExample, Kind] { return [revoiced(freshTriad(this.step as 1 | 2, this.used), this.example?.voice), 'round'] }
  protected review({ day }: Exercise) { return reviewTriad(day, this.used) }
  protected get quality() { return qualityOf(this.example.notes) }
  protected name(pitch: number) { return nameIn(this.example.notes[0]!, this.quality, pitch) }
  // The chord on the same lowest note with this third.
  protected version(quality: Quality) { return triadOf(this.example.notes[0]!, quality) }
  protected get names() { return this.example.notes.map(note => this.name(note)) }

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

  protected override get opening(): Line {
    return this.kind === 'easier' ? t => t.chords.kinds : this.slowly ? t => t.chords.slowly : t => t.chords.twice
  }

  protected tasks(): Task[] {
    const [low] = this.example.notes as [number]
    return [{
      low, given: low, active: [], confirm: t => t.page.choose, names: { heading: t => t.keys.answer, choices: kinds, numbered: true }, question: t => t.chords.ask,
    }]
  }

  protected override heard(after: boolean): Tone[] {
    if (after || this.kind !== 'easier') return super.heard(after)
    return [
      ...chord(this.version('major'), 0, { says: t => t.chords.thisMajor }), ...chord(this.version('minor'), 2, { says: t => t.chords.thisMinor }),
      ...this.apart(this.example.notes, 5, { says: t => t.chords.yoursAgain }),
    ]
  }

  private chosen([answer]: readonly KeyAnswer[]): Quality | undefined { return answer?.name as Quality | undefined }
  protected played(answers: readonly KeyAnswer[]) { return this.apart(this.version(this.chosen(answers)!)) }
  protected judge(answers: readonly KeyAnswer[]) { return [this.chosen(answers) === this.quality] }
  protected noted(answers: readonly KeyAnswer[]) {
    const [asked, chosen] = [this.quality, this.chosen(answers)!]
    return [{ asked: [asked], slips: asked === chosen ? [] : [mixUp(asked, chosen)] }]
  }

  protected explain(answers: readonly KeyAnswer[] = []): Line {
    const { quality, names } = this
    const chosen = this.chosen(answers)
    if (!chosen || chosen === quality) return t => t.chords.was(names[0]!, quality, names)
    const mine = this.version(chosen)
    const { yours, respelled } = compare(this.example.notes, mine)
    return sentences(t => t.chords.chose(names[0]!, quality, names, chosen, yours(mine[1]!)), respelled)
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

  protected override get opening(): Line { return this.slowly ? t => t.chords.slowly : t => t.chords.twice }

  protected tasks(): Task[] {
    const [low, , top] = this.example.notes as [number, number, number]
    return [{
      low, given: low, confirm: t => t.page.choose, several: { places: [low, undefined, this.single ? top : undefined], once: true },
      question: this.single ? t => t.chords.addMiddle : t => t.chords.addTwo,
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

  protected explain(answers: readonly KeyAnswer[] = []): Line {
    const { quality, names, example: { notes } } = this
    const mine = this.mine(answers) ?? notes
    const { yours, respelled } = compare(notes, mine)
    if (mine.join() === notes.join()) return t => t.chords.was(names[0]!, quality, names)
    const [wrong, missing] = [mine.filter(note => !notes.includes(note)).map(yours), names.filter((_, i) => !mine.includes(notes[i]!))]
    return sentences(t => t.chords.played(names[0]!, quality, names, wrong, missing), respelled)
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
    const [kind, renamed] = [other(now), before[0] !== after[0]]
    const cues = this.cues([...chord(from, 0), ...chord(to, 1.5)])
    cues[3]!.draw = () => {
      this.turned = !this.turned
      this.garden.mark({ names: new Map(to.map((note, i) => [note, after[i]!])), keys: shown(to, 'heard') },
        t => t.chords.turned(kind, before[1]!, after[1]!, [before[0]!, before[2]!], renamed ? [after[0]!, after[2]!] : undefined))
    }
    this.play(cues)
  }
}

// The chord on step 1 of a key, then some of the chords on steps 1, 4 and 5.
export class ChangesLesson extends ChordLesson {
  protected readonly top = 3
  protected level(t: Texts, step: BirdStep) { return t.chords.changeLevels[step] }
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

  protected override get opening(): Line { return t => t.chords.home }
  // Home comes first and is the same in every round of its key.
  protected override get telling() { return 4 }

  protected tasks(): Task[] {
    const { home, steps } = this
    const first = this.kind === 'easier' && this.helping
    return [{
      low: home, size: 15, given: home, active: [], confirm: t => t.page.choose, several: { places: steps.map((step, i) => first && !i ? step : undefined), chords: true },
      question: first ? t => t.chords.firstThere : t => t.chords.order(steps.length),
    }]
  }

  private shows(step: number, kind: Shown): Marks {
    const notes = this.notes(step)
    return { names: new Map(notes.map(note => [note, this.name(note)])), keys: shown(notes, kind) }
  }

  protected heard(after: boolean): Tone[] {
    const { steps } = this
    if (!after) return [...chord(this.notes(1), 0, { says: t => t.chords.thisHome }), ...steps.flatMap((step, i) => chord(this.notes(step), i + 2, i ? {} : { says: t => t.chords.now }))]
    return steps.flatMap((step, i) => chord(this.notes(step), i, { says: t => t.chords.nth(i + 1, this.letter(step)), shows: this.shows(step, 'heard') }))
  }

  protected played([answer]: readonly KeyAnswer[]) {
    return answer!.keys!.flatMap((step, i) => chord(this.notes(step), i, { says: t => t.chords.yourNth(i + 1, this.letter(step)), shows: this.shows(step, 'yours') }))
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

  protected explain(answers: readonly KeyAnswer[] = []): Line {
    const { steps } = this
    const at = this.slip(answers)
    const roots = steps.map(step => this.letter(step))
    if (at < 0) return t => t.chords.ordered(roots, steps)
    const mine = answers[0]!.keys![at]!
    const chosen = this.letter(mine)
    return t => t.chords.disordered(roots, at + 1, [chosen, mine], [roots[at]!, steps[at]!])
  }

  // The first chord that differs, else the first one.
  protected marks(answers: readonly KeyAnswer[] = []): Marks {
    const at = Math.max(0, this.slip(answers))
    const heard = this.shows(this.steps[at]!, 'heard')
    const mine = answers.length ? this.shows(answers[0]!.keys![at]!, 'yours') : undefined
    return { names: new Map([...heard.names, ...mine?.names ?? []]), keys: [...heard.keys, ...mine?.keys ?? []] }
  }
}
