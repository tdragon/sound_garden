import type { KeyAnswer, Marks } from '../garden'
import type { Interruption } from '../interruption'
import { namesOf } from '../keyboard'
import type { Exercise } from '../review'
import { Assessment } from './assessment'
import { closest, distanceOf, easierSettle, effectOf, exampleSettle, freshSettle, reviewSettle, settling, type KeyExample } from './examples'
import { apart, KeyLesson, together, type KeyGarden, type KeyHost, type KeyProgress, type Kind, type Task, type Tone } from './notes'

const named = (pitch: number) => namesOf(pitch).join(' or ')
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

  protected override get opening() { return this.kind === 'easier' ? 'The same clash, with three keys to try.' : 'A new clash.' }

  protected tasks(): Task[] {
    const { stays, moves, example: { notes } } = this
    return [{
      low: 60, roles: { stays, moves }, confirm: 'Choose',
      active: this.kind === 'easier' ? notes.slice(2) : everyKey.filter(key => key !== stays),
      question: 'Try other keys in place of the moving note, until the pair sounds calm.',
    }]
  }

  protected override lead(): Tone[] {
    const [stays, moves, calm] = exampleSettle(this.example.notes)
    return [...together(stays, moves, 0, 'First an example: a clash…'), ...together(stays, calm, 1, '…moves to a calm pair.')]
  }

  protected heard(after: boolean): Tone[] {
    const { stays, moves, guided } = this
    const clash = together(stays, moves, 0, after ? 'The clash.' : undefined)
    return guided ? [...clash, ...together(stays, closest(this.right, moves), 2, after ? 'The closest key that settles it.' : undefined)] : clash
  }

  // An open key is neither right nor wrong, so the round goes on.
  override confirm(answer: KeyAnswer) {
    if (effectOf(this.stays, answer.key!) === 'open') this.ask('This key is open: some people hear a blend, others a clash. Choose another one.')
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
    return [...together(stays, key, 0, 'Your pair.'), ...apart(stays, key, 1),
      ...right.includes(key) ? [] : together(stays, closest(right, key), 4, 'The closest key that settles it.')]
  }

  protected explain([answer]: readonly KeyAnswer[] = []) {
    const { stays, moves, right } = this
    const name = (pitch: number) => named(pitch) + (Math.abs(pitch - stays) === 12 ? ' an octave away' : '')
    const key = answer?.key
    const clash = `${named(moves)} clashed with ${named(stays)}, and`
    const text = key === undefined ? `${clash} ${name(closest(right, moves))} settles it.` : right.includes(key) ? `${clash} ${name(key)} settled it.` :
      `${clash} so does your ${named(key)}: the closest key that settles it is ${name(closest(right, key))}.`
    const first = !this.round && this.kind === 'round' && this.assessment.snapshot().trials.length === 1
    return text + (first ? ' A clash is not a mistake. It makes tension, and the calm sound after it feels like rest.' : '')
  }

  protected marks(answers?: readonly KeyAnswer[]): Marks {
    const { stays, moves, right } = this
    const mine = answers?.[0]?.key
    const pitches = [stays, moves, ...right, ...mine === undefined ? [] : [mine]]
    return {
      names: new Map(pitches.map(pitch => [pitch, namesOf(pitch).join(' ')])),
      keys: [...[stays, moves].map(pitch => ({ pitch, kind: 'heard' as const })), ...right.map(pitch => ({ pitch, kind: 'fits' as const })),
        ...mine === undefined ? [] : [{ pitch: mine, kind: 'yours' as const }]],
    }
  }
}
