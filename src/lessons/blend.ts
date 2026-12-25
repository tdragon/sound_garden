import type { KeyAnswer, Marks } from '../garden'
import type { Interruption } from '../interruption'
import { namesOf } from '../keyboard'
import type { Exercise } from '../review'
import { mixUp } from '../stats'
import { Assessment } from './assessment'
import { stepOf } from './birds'
import { distanceOf, easierBlend, effectOf, freshBlend, openBlend, reviewBlend, type BirdStep, type KeyExample } from './examples'
import { spell } from './intervals'
import { apart, KeyLesson, together, type KeyGarden, type KeyHost, type KeyProgress, type Kind, type Task, type Tone } from './notes'

export interface BlendProgress extends KeyProgress {
  // How many listening rounds are done, one after each finished set.
  listened: number
}

const answers = ['Blend', 'Clash'] as const
const places = ['First', 'Second'] as const
const levels: Record<BirdStep, string> = {
  1: 'pairs that are easy to tell apart', 2: 'pairs that are harder to tell apart', 3: 'the hardest pairs',
}

export class BlendLesson extends KeyLesson {
  protected assessment: Assessment
  private listened: number

  constructor(garden: KeyGarden, play: ConstructorParameters<typeof KeyLesson>[3], interruption: Interruption,
    private save: (progress: BlendProgress) => void, host: KeyHost, progress?: BlendProgress) {
    super('Blend or clash', 'Slide two tones', garden, play, interruption, host, progress)
    this.assessment = new Assessment(6, 5, progress)
    this.listened = progress?.listened ?? 0
  }

  protected publish() {
    this.save({ ...this.assessment.snapshot(), mastered: this.assessment.mastered, taught: this.taught, listened: this.listened })
  }

  private get trials() { return this.assessment.snapshot().trials }
  private get counted() { return this.trials.filter(trial => trial.independent).length }

  protected fresh(): [KeyExample, Kind] {
    if (Math.floor(this.counted / 6) > this.listened) return [openBlend(this.used), 'open']
    return [freshBlend(stepOf(this.trials), this.assessment.open, this.used), 'round']
  }

  protected review({ day }: Exercise) { return reviewBlend(day, this.used) }
  protected easier() { return easierBlend(this.used) }
  protected override finished() { if (this.kind === 'open') this.listened++ }

  protected override get opening() {
    return this.kind === 'easier' ? 'Two pairs, one after the other.' :
      this.kind === 'open' ? 'A listening round without a score. Two notes sound together, twice.' : 'Two notes sound together, twice.'
  }

  protected tasks(): Task[] {
    const easier = this.kind === 'easier'
    return [{
      low: this.example.notes[0]! < 72 ? 60 : 72, active: [], confirm: 'Choose',
      names: { heading: 'Your answer', choices: easier ? places : answers, numbered: true },
      question: easier ? 'Which one clashes, first or second?' :
        this.kind === 'open' ? 'No score here. What do you hear, blend or clash?' : 'Do they blend or clash?',
    }]
  }

  // The first pair of a round, or the second one of an easier retry.
  private pair(place = 0) { return this.example.notes.slice(2 * place, 2 * place + 2) as [number, number] }
  private get clashing() { return effectOf(...this.pair()) === 'clash' ? 0 : 1 }

  protected heard(after: boolean): Tone[] {
    if (this.kind === 'easier') {
      return after ? [0, 1].flatMap(place => [...together(...this.pair(place), 5 * place), ...apart(...this.pair(place), 5 * place + 1)]) :
        [...together(...this.pair(), 0), ...together(...this.pair(1), 2)]
    }
    return [...together(...this.pair(), 0), ...after ? apart(...this.pair(), 1) : together(...this.pair(), 2)]
  }

  // After a miss the player hears a clear example of the answer they gave.
  protected played([answer]: readonly KeyAnswer[]): Tone[] {
    if (this.kind !== 'round' || this.judge([answer!])[0]) return []
    const [low] = this.pair()
    const blend = answer!.name === 'Blend'
    return together(low, low + (blend ? 7 : 1), 0, `You chose ${answer!.name}. This is a clear ${blend ? 'blend' : 'clash'}.`)
  }

  protected judge([answer]: readonly KeyAnswer[]) {
    if (this.kind === 'open') return [true]
    return [answer?.name === (this.kind === 'easier' ? places[this.clashing] : effectOf(...this.pair()) === 'blend' ? 'Blend' : 'Clash')]
  }

  protected noted([answer]: readonly KeyAnswer[]) {
    const [asked, chosen] = [effectOf(...this.pair()), answer!.name!.toLowerCase()]
    return [{ asked: [asked], slips: asked === chosen ? [] : [mixUp(asked, chosen)] }]
  }

  protected explain([answer]: readonly KeyAnswer[] = []) {
    const place = this.kind === 'easier' ? this.clashing : 0
    const pair = this.pair(place)
    const distance = distanceOf(...pair)
    const [low, high] = spell(pair[0], distance)
    if (this.kind === 'easier') return `The ${place ? 'second' : 'first'} pair clashes: ${low} and ${high} are a minor second.`
    if (this.kind === 'open') {
      return `${answer ? `You heard a ${answer.name!.toLowerCase()}. ` : ''}${low} and ${high} are a ${distance}. People and styles differ on it: some hear a blend, others a clash.`
    }
    const first = !this.round && this.counted === 6 && this.trials.at(-1)!.independent
    return `${low} and ${high} ${effectOf(...pair)}. This distance is ${distance === 'octave' ? 'an' : 'a'} ${distance}.${
      first ? ' What blends also depends on what you are used to, the style and the music around it.' : ''}`
  }

  protected marks(): Marks {
    const [one, two] = [this.pair(), this.pair(1)]
    if (this.kind === 'easier') {
      return {
        names: new Map([...one, two[1]].map(pitch => [pitch, namesOf(pitch).join(' ')])),
        keys: [{ pitch: one[0], kind: 'heard' }, { pitch: one[1], kind: 'heard', order: 1 }, { pitch: two[1], kind: 'heard', order: 2 }],
      }
    }
    const names = spell(one[0], distanceOf(...one))
    return { names: new Map(one.map((pitch, i) => [pitch, names[i]!])), keys: one.map(pitch => ({ pitch, kind: 'heard' })) }
  }

  protected override get summary() {
    if (this.kind === 'open') return 'This listening round has no score.'
    const { trials } = this
    const [before, step] = [stepOf(trials.slice(0, -1)), stepOf(trials)]
    if (this.kind === 'easier' || step === before) return super.summary
    return `${super.summary} ${step > before ? `Up to step ${step}` : `The next new round goes back to step ${step}`}: ${levels[step]}.`
  }
}
