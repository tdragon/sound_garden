import type { KeyAnswer, Marks } from '../garden'
import type { Interruption } from '../interruption'
import { namesOf } from '../keyboard'
import { sentences, type Line } from '../language'
import type { Exercise } from '../review'
import { Assessment } from './assessment'
import { closest, distanceOf, easierSettle, effectOf, exampleSettle, freshSettle, reviewSettle, settling, type KeyExample } from './examples'
import { apart, KeyLesson, together, type KeyGarden, type KeyHost, type KeyProgress, type Kind, type Task, type Tone } from './notes'

const named = (pitch: number) => namesOf(pitch).join(' ')
const everyKey = Array.from({ length: 13 }, (_, i) => 60 + i)

export class SettleLesson extends KeyLesson {
  protected assessment: Assessment

  constructor(garden: KeyGarden, play: ConstructorParameters<typeof KeyLesson>[3], interruption: Interruption,
    private save: (progress: KeyProgress) => void, host: KeyHost, progress?: KeyProgress) {
    super('Settle the clash', 'Mix', garden, play, interruption, host, progress)
    this.assessment = new Assessment(6, 5, progress)
  }

  protected publish() {
    this.save({ ...this.assessment.snapshot(), mastered: this.assessment.mastered, taught: this.taught })
  }

  protected fresh(): [KeyExample, Kind] { return [freshSettle(this.used), 'round'] }
  protected review({ day }: Exercise) { return reviewSettle(day, this.used) }
  protected easier() { return easierSettle(this.example, this.used) }

  private get stays() { return this.example.notes[0]! }
  private get moves() { return this.example.notes[1]! }
  // The keys that settle the clash. An easier retry offers one.
  private get right() { return this.kind === 'easier' ? [this.example.notes[2]!] : settling(this.stays) }
  override get beside() { return this.stays }

  protected override get opening(): Line { return this.kind === 'easier' ? t => t.settle.same : t => t.settle.fresh }

  protected tasks(): Task[] {
    const { stays, moves, example: { notes } } = this
    return [{
      low: 60, roles: { stays, moves }, confirm: t => t.page.choose,
      active: this.kind === 'easier' ? notes.slice(2) : everyKey.filter(key => key !== stays),
      question: t => t.settle.ask,
    }]
  }

  protected override lead(): Tone[] {
    const [stays, moves, calm] = exampleSettle(this.example.notes)
    return [...together(stays, moves, 0, t => t.settle.exampleClash), ...together(stays, calm, 1, t => t.settle.exampleCalm)]
  }

  protected heard(after: boolean): Tone[] {
    const { stays, moves, guided } = this
    const clash = together(stays, moves, 0, after ? t => t.settle.clash : undefined)
    return guided ? [...clash, ...together(stays, closest(this.right, moves), 2, after ? t => t.settle.closest : undefined)] : clash
  }

  // An open key is neither right nor wrong, so the round goes on.
  override confirm(answer: KeyAnswer) {
    if (effectOf(this.stays, answer.key!) === 'open') this.ask(t => t.settle.open)
    else super.confirm(answer)
  }

  // First the clash of the round, then the others that its keys can leave.
  protected noted([answer]: readonly KeyAnswer[]) {
    const { stays, moves, right } = this
    const clash = (key: number) => distanceOf(stays, key)
    const left = everyKey.filter(key => key !== stays && effectOf(stays, key) === 'clash')
    return [{ asked: [...new Set([moves, ...left].map(clash))], slips: right.includes(answer!.key!) ? [] : [clash(answer!.key!)] }]
  }

  protected judge([answer]: readonly KeyAnswer[]) { return [!!answer && this.right.includes(answer.key!)] }

  protected played([answer]: readonly KeyAnswer[]): Tone[] {
    const { stays, moves, right } = this
    const key = answer!.key!
    return [...together(stays, key, 0, t => t.settle.yours), ...apart(stays, key, 1),
      ...right.includes(key) ? [] : together(stays, closest(right, key), 4, t => t.settle.closest)]
  }

  protected explain([answer]: readonly KeyAnswer[] = []): Line {
    const { stays, moves, right } = this
    const [one, two, key] = [named(moves), named(stays), answer?.key]
    const calm = key !== undefined && right.includes(key) ? key : closest(right, key ?? moves)
    const [name, octave] = [named(calm), Math.abs(calm - stays) === 12]
    const text: Line = key === undefined ? t => t.settle.solution(one, two, name, octave) :
      key === calm ? t => t.settle.right(one, two, name, octave) : t => t.settle.wrong(one, two, named(key), name, octave)
    const first = !this.round && this.kind === 'round' && this.assessment.snapshot().trials.length === 1
    return sentences(text, first && (t => t.settle.first))
  }

  protected marks(answers?: readonly KeyAnswer[]): Marks {
    const { stays, moves, right } = this
    const mine = answers?.[0]?.key
    const pitches = [stays, moves, ...right, ...mine === undefined ? [] : [mine]]
    return {
      names: new Map(pitches.map(pitch => [pitch, named(pitch)])),
      keys: [...[stays, moves].map(pitch => ({ pitch, kind: 'heard' as const })), ...right.map(pitch => ({ pitch, kind: 'fits' as const })),
        ...mine === undefined ? [] : [{ pitch: mine, kind: 'yours' as const }]],
    }
  }
}
