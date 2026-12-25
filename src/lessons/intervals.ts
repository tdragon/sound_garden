import type { KeyAnswer, Marks } from '../garden'
import type { Interruption } from '../interruption'
import { namesOf } from '../keyboard'
import type { Exercise } from '../review'
import { callLength } from '../sounds'
import { mixUp } from '../stats'
import { beat } from '../calibration'
import { Assessment, type Trial } from './assessment'
import { distances, easierLeap, firstLeap, freshLeap, leapNames, leapOf, leapParts, qualityOf, reviewLeap, scales, type Distance, type KeyExample, type Leap, type Quality } from './examples'
import { KeyLesson, listed, type KeyGarden, type KeyHost, type KeyProgress, type Kind, type Task, type Tone } from './notes'

export interface LeapProgress extends KeyProgress {
  // The answers of part 2. Those of part 1 stay in `trials`.
  second: Trial[]
  // The first leap of the open day 7 review. The other one must differ.
  seventh?: Leap
}

// How many letters a leap goes up. C to E♭ is a third, C to D♯ is not.
const letterSteps: Record<Distance, number> = {
  'minor second': 1, 'major second': 1, 'minor third': 2, 'major third': 2, 'perfect fourth': 3, tritone: 3,
  'perfect fifth': 4, 'minor sixth': 5, 'major sixth': 5, 'minor seventh': 6, 'major seventh': 6, octave: 7,
}
const alphabet = [...'CDEFGAB']
const naturals = [0, 2, 4, 5, 7, 9, 11]
const signs: Record<string, string> = { [-1]: '♭', 0: '', 1: '♯' }

// The names of both notes that fit the leap, with as few sharps and flats as possible. Flats win a tie.
export function spell(first: number, leap: Distance): readonly [string, string] {
  const pairs = [...namesOf(first)].reverse().flatMap(root => {
    const letter = alphabet.indexOf(root[0]!) + letterSteps[leap]
    const natural = naturals[letter % 7]! + 12 * Math.floor(letter / 7)
    const sign = signs[first % 12 + distances[leap] - natural]
    return sign === undefined ? [] : [[root, alphabet[letter % 7]! + sign] as const]
  })
  const marks = (pair: readonly string[]) => pair.join('').length
  return pairs.reduce((best, pair) => marks(pair) < marks(best) ? pair : best)
}

// The first note of every scale, by the spelling with the fewest sharps or flats. F♯ major and G♭ major
// have six each. F♯ shares its name with F♯ minor.
const tonics: Record<Quality, readonly string[]> = {
  major: ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'],
  minor: ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'],
}

// The eight names of a scale, with a new letter for each step.
export function spellScale(first: number, quality: Quality): readonly string[] {
  const letter = alphabet.indexOf(tonics[quality][first % 12]![0]!)
  return scales[quality].map((step, i) => {
    const natural = naturals[(letter + i) % 7]! + 12 * Math.floor((letter + i) / 7)
    return alphabet[(letter + i) % 7]! + signs[first % 12 + step - natural]!
  })
}

export const otherKind = (quality: Quality): Quality => quality === 'major' ? 'minor' : 'major'

// The name of any key in a round from this first note: from its scale, else from the other scale
// if that one calls the first note the same (D♭ major and C♯ minor do not), else both names of the key.
export function nameIn(first: number, quality: Quality, pitch: number) {
  const [own, other] = [spellScale(first, quality), spellScale(first, otherKind(quality))]
  for (const [scale, names] of [[quality, own], [otherKind(quality), other]] as const) {
    const step = scales[scale].findIndex(step => (first + step - pitch) % 12 === 0)
    if (step >= 0 && names[0] === own[0]) return names[step]!
  }
  return namesOf(pitch).join(' ')
}

// The names for a chord or scale and the player's version of it. A version that is the other kind on
// the same first note takes its names from its own scale. A key that both call differently shows both names.
export function compare(notes: readonly number[], mine: readonly number[]) {
  const first = notes[0]!
  const quality = qualityOf(notes)
  const other = otherKind(quality)
  const swapped = mine.join() === notes.map(note => first + scales[other][scales[quality].indexOf(note - first)]!).join()
  const heard = (pitch: number) => nameIn(first, quality, pitch)
  const yours = (pitch: number) => nameIn(first, swapped ? other : quality, pitch)
  const names = new Map([...notes, ...mine].map(pitch => {
    const [one, two] = [(notes.includes(pitch) ? heard : yours)(pitch), (mine.includes(pitch) ? yours : heard)(pitch)]
    return [pitch, one === two ? one : namesOf(pitch).join(' ')]
  }))
  const respelled = heard(first) === yours(first) ? '' : ` ${other === 'major' ? 'Major' : 'Minor'} is written ${listed(mine.map(yours))}.`
  return { names, yours, respelled }
}

// How long the first note of an easier retry lasts under the second.
const held = beat + callLength()
const orders = ['first', 'second'] as const

export class IntervalsLesson extends KeyLesson {
  private parts: [Assessment, Assessment]
  private seventh?: Leap
  // The leap that an easier retry names.
  private asked: Leap = 'major second'
  private opened = false

  constructor(garden: KeyGarden, play: ConstructorParameters<typeof KeyLesson>[3], interruption: Interruption,
    private save: (progress: LeapProgress) => void, host: KeyHost, progress?: LeapProgress) {
    super('Intervals', 'Play the keys', garden, play, interruption, host, progress)
    const [one, two] = leapParts
    const { used = [], trials = [], second = [] } = progress ?? {}
    const first = new Assessment(one.size, one.required, { used, trials })
    // Until part 1 is done only part 1 keeps the used rounds. finished() hands them over.
    this.parts = [first, new Assessment(two.size, two.required, first.mastered ? { used: first.snapshot().used, trials: second } : undefined)]
    this.seventh = progress?.seventh
  }

  private get part() { return this.parts[0].mastered ? 1 : 0 }
  protected get assessment() { return this.parts[this.part] }
  override get card() { return this.count.mastered ? super.card : `Part ${this.part + 1}: ${super.card}` }

  protected override get summary() {
    if (this.opened) return `Part 1 is done: at least ${leapParts[0].required} of ${leapParts[0].size} right in one set. Part 2 is open.`
    return this.count.mastered ? super.summary : `Part ${this.part + 1}. ${super.summary}`
  }

  protected publish() {
    const { seventh, taught } = this
    this.save({
      used: this.used, trials: this.parts[0].snapshot().trials, second: this.parts[1].snapshot().trials,
      mastered: this.parts[1].mastered, taught, ...seventh && { seventh },
    })
  }

  protected override finished() {
    this.opened = false
    // From now on part 2 keeps the used rounds.
    if (!this.part || this.parts[1].snapshot().used.length) return
    this.opened = true
    for (const id of this.parts[0].snapshot().used) this.parts[1].use(id)
  }

  protected override recalled({ day, step }: Exercise) {
    if (day !== 7) return
    this.seventh = step ? undefined : leapOf(this.example.notes)
    this.publish()
  }

  // Major seconds and perfect fifths come first. The thirds join after their own practice rounds.
  private get met() {
    return leapNames.filter(leap => leap === 'major third' ? this.taught > 3 : leap === 'minor third' ? this.taught > 4 : true)
  }

  protected fresh(): [KeyExample, Kind] {
    const { taught, part, used } = this
    return taught < (part ? 5 : 3) ? [firstLeap(taught, used), 'first'] : [freshLeap(part, this.assessment.open, used), 'round']
  }

  protected review(exercise: Exercise) {
    return reviewLeap(exercise, this.used, this.met, exercise.step ? this.seventh : undefined)
  }

  protected easier() {
    if (this.kind === 'round') this.asked = leapOf(this.example.notes)
    return easierLeap(this.asked, this.used)
  }

  protected override get opening() {
    return this.kind === 'easier' ? 'Two leaps, one after the other.' : 'One leap up.'
  }

  protected tasks(): Task[] {
    const [first] = this.example.notes
    const task = { low: first! < 72 ? 60 : 72, given: first }
    if (this.kind === 'easier') {
      return [{ ...task, active: [], names: { heading: 'Your answer', choices: orders }, question: `Which leap was the ${this.asked}, the first or the second?` }]
    }
    if (this.kind === 'first') return [{ ...task, question: 'The first key is marked. Find the second one.' }]
    return [{ ...task, names: { heading: 'The leap', choices: this.met }, question: 'Find the second key, then name the leap.' }]
  }

  private leap([first, second]: readonly number[], from = 0): Tone[] {
    return [{ pitch: first!, at: from, ...this.kind === 'easier' && { length: held } }, { pitch: second!, at: from + 1 }]
  }

  // The leap of an easier retry by its place.
  private pair(place: number) { return this.example.notes.slice(2 * place, 2 * place + 2) }
  private get place() { return leapOf(this.pair(0)) === this.asked ? 0 : 1 }
  private chosen({ name }: KeyAnswer) { return orders.findIndex(order => order === name) }

  protected heard() {
    const { notes } = this.example
    return this.kind === 'easier' ? [...this.leap(this.pair(0)), ...this.leap(this.pair(1), 3)] : this.leap(notes)
  }

  protected played([answer]: readonly KeyAnswer[]) {
    return this.leap(this.kind === 'easier' ? this.pair(this.chosen(answer!)) : [this.example.notes[0]!, answer!.key!])
  }

  // The wrong parts of an answer to a leap.
  private slips({ key, name }: KeyAnswer) {
    const { notes } = this.example
    return [
      ...key === notes[1] ? [] : [`your key was ${namesOf(key!).join(' or ')}`],
      ...this.kind === 'first' || name === leapOf(notes) ? [] : [`your name was ${name}`],
    ]
  }

  // The first rounds do not ask for the name.
  protected noted([answer]: readonly KeyAnswer[]) {
    const { notes } = this.example
    const leap = leapOf(notes)
    const { key, name } = answer!
    return [{ asked: [leap], slips: [...this.kind === 'first' || name === leap ? [] : [mixUp(leap, name!)], ...key === notes[1] ? [] : ['key']] }]
  }

  protected judge([answer]: readonly KeyAnswer[]) {
    return [!!answer && (this.kind === 'easier' ? this.chosen(answer) === this.place : !this.slips(answer).length)]
  }

  protected explain(answers?: readonly KeyAnswer[]) {
    const answer = answers?.[0]
    if (this.kind === 'easier') {
      const right = orders[this.place]
      return !answer || this.judge([answer])[0] ? `The ${right} leap was the ${this.asked}.` :
        `You chose the ${answer.name} leap, but the ${right} one was the ${this.asked}.`
    }
    const { notes } = this.example
    const slips = answer ? this.slips(answer) : []
    // The name of a new leap comes after its copy.
    if (this.kind === 'first' && slips.length) return `Your key was ${answer!.key! > notes[1]! ? 'higher' : 'lower'} than the second note you heard.`
    const leap = leapOf(notes)
    const [first, second] = spell(notes[0]!, leap)
    return `${first} up to ${second} is a ${leap}${slips.length ? `, but ${listed(slips)}` : ''}.`
  }

  protected marks(answers?: readonly KeyAnswer[]): Marks {
    const answer = answers?.[0]
    const easier = this.kind === 'easier'
    const [first, second] = easier ? this.pair(this.place) : this.example.notes as [number, number]
    const mine = answer && (easier ? this.pair(this.chosen(answer))[1]! : answer.key!)
    const names = new Map<number, string>()
    if (mine !== undefined) names.set(mine, easier ? spell(60, leapOf([60, mine]))[1] : namesOf(mine).join(' '))
    const [low, high] = spell(first!, leapOf([first!, second!]))
    names.set(first!, low).set(second!, high)
    return {
      names,
      keys: [{ pitch: first!, kind: 'heard', order: 1 }, { pitch: second!, kind: 'heard', order: 2 },
        ...mine === undefined ? [] : [{ pitch: mine, kind: 'yours' as const, order: 2 }]],
    }
  }
}
