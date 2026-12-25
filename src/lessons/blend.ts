import type { KeyAnswer, Marks } from '../garden'
import type { Interruption } from '../interruption'
import { namesOf } from '../keyboard'
import { sentences, type Line } from '../language'
import type { Exercise } from '../review'
import { mixUp } from '../stats'
import { Assessment } from './assessment'
import { stepOf } from './birds'
import { distanceOf, easierBlend, effectOf, freshBlend, openBlend, reviewBlend, type KeyExample } from './examples'
import { spell } from './intervals'
import { apart, KeyLesson, together, type KeyGarden, type KeyHost, type KeyProgress, type Kind, type Task, type Tone } from './notes'

export interface BlendProgress extends KeyProgress {
  // How many listening rounds are done, one after each finished set.
  listened: number
}

const answers = ['blend', 'clash'] as const
const places = ['first', 'second'] as const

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

  protected override get opening(): Line {
    return this.kind === 'easier' ? t => t.blend.twoPairs : this.kind === 'open' ? t => t.blend.open : t => t.blend.twice
  }

  protected tasks(): Task[] {
    const easier = this.kind === 'easier'
    return [{
      low: this.example.notes[0]! < 72 ? 60 : 72, active: [], confirm: t => t.page.choose,
      names: { heading: t => t.keys.answer, choices: (easier ? places : answers).map(id => ({ id, text: t => t.answers[id] })), numbered: true },
      question: easier ? t => t.blend.whichClashes : this.kind === 'open' ? t => t.blend.askOpen : t => t.blend.ask,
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
    const chosen = answer!.name as typeof answers[number]
    return together(low, low + (chosen === 'blend' ? 7 : 1), 0, t => t.blend.clear[chosen])
  }

  protected judge([answer]: readonly KeyAnswer[]) {
    if (this.kind === 'open') return [true]
    return [answer?.name === (this.kind === 'easier' ? places[this.clashing] : effectOf(...this.pair()))]
  }

  protected noted([answer]: readonly KeyAnswer[]) {
    const [asked, chosen] = [effectOf(...this.pair()), answer!.name!]
    return [{ asked: [asked], slips: asked === chosen ? [] : [mixUp(asked, chosen)] }]
  }

  protected explain([answer]: readonly KeyAnswer[] = []): Line {
    const place = this.kind === 'easier' ? this.clashing : 0
    const pair = this.pair(place)
    const distance = distanceOf(...pair)
    const [low, high] = spell(pair[0], distance)
    if (this.kind === 'easier') return t => t.blend.pairClashes(place, low, high)
    if (this.kind === 'open') {
      const heard = answer?.name as typeof answers[number] | undefined
      return sentences(heard && (t => t.blend.youHeard[heard]), t => t.blend.differs(low, high, distance))
    }
    const first = !this.round && this.counted === 6 && this.trials.at(-1)!.independent
    const effect = effectOf(...pair) as typeof answers[number]
    return sentences(t => t.blend.explain(low, high, effect, distance), first && (t => t.blend.first))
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
    if (this.kind === 'open') return (t => t.blend.noScore) as Line
    const { trials } = this
    const [before, step] = [stepOf(trials.slice(0, -1)), stepOf(trials)]
    if (this.kind === 'easier' || step === before) return super.summary
    return sentences(super.summary, t => t.common[step > before ? 'stepUp' : 'stepDown'](step, t.blend.levels[step]))
  }
}
