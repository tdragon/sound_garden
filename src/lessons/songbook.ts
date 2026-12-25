import type { Interruption } from '../interruption'
import type { Song } from '../garden'
import { sentences, type Line } from '../language'
import type { TuneNote } from '../scoring'
import { better, marked, TakeLesson, type Judged, type Outcome, type Piece, type TuneGarden, type TuneHost } from './tunes'

export interface Tune {
  id: TuneId
  // The first note of its major scale.
  home: 60 | 65
  // Beats in one box of Add the chords.
  box: 2 | 4
  phrases: readonly (readonly TuneNote[])[]
  // The phrases in the order they are played.
  order: readonly number[]
  // One fitting chord for each box of each phrase.
  chords: readonly (readonly number[])[]
}
export const tuneIds = ['twinkle', 'mary', 'moon', 'joy', 'jacques'] as const
export type TuneId = typeof tuneIds[number]

const letters: Record<string, number> = { C: 60, D: 62, E: 64, F: 65, G: 67, A: 69, Bb: 70, 'C+': 72, 'D+': 74 }
// A note is its letter, with + from C5 on, then its beats if it lasts more or less than one.
function read(text: string): TuneNote[] {
  let at = 0
  return text.split(' ').map(note => {
    const [, letter, beats] = note.match(/^([A-Gb+]+)([\d.]*)$/)!
    const length = Number(beats || 1)
    at += length
    return { pitch: letters[letter!]!, at: at - length, length }
  })
}
const tune = (id: TuneId, home: 60 | 65, box: 2 | 4, order: string, phrases: readonly (readonly [string, string])[]): Tune => ({
  id, home, box, order: [...order].map(phrase => Number(phrase) - 1),
  phrases: phrases.map(([notes]) => read(notes)), chords: phrases.map(([, chords]) => [...chords].map(Number)),
})

// docs/tune-sources.md names the score that each melody was checked against.
export const tunes: readonly Tune[] = [
  tune('twinkle', 60, 2, '123312', [
    ['C C G G A A G2', '1141'], ['F F E E D D C2', '4151'], ['G G F F E E D2', '1415'],
  ]),
  tune('mary', 60, 4, '1234', [
    ['E D C D E E E2', '11'], ['D D D2 E G G2', '51'], ['E D C D E E E E', '11'], ['D D E D C4', '51'],
  ]),
  tune('moon', 65, 4, '12123412', [
    ['F F F G A2 G2', '11'], ['F A G G F4', '51'], ['G G G G D2 D2', '54'], ['G F E D C4', '55'],
  ]),
  tune('joy', 65, 4, '12134513', [
    ['A A Bb C+ C+ Bb A G', '11'], ['F F G A A1.5 G.5 G2', '15'], ['F F G A G1.5 F.5 F2', '11'],
    ['G G A F G A.5 Bb.5 A F', '11'], ['G A.5 Bb.5 A G F G C2', '55'],
  ]),
  tune('jacques', 65, 4, '11223344', [
    ['F G A F', '1'], ['A Bb C+2', '1'], ['C+.5 D+.5 C+.5 Bb.5 A F', '1'], ['F C F2', '1'],
  ]),
]

// The notes of a chord in semitones above the first note of the key.
const steps: Record<number, readonly number[]> = { 1: [0, 4, 7], 4: [5, 9, 0], 5: [7, 11, 2] }
export interface Box { phrase: number, part: number, at: number, accepted: readonly number[] }

// Every box of a tune from its start. A chord fits when its notes cover at least half of the time
// in the box. The tune ends on step 1.
export function boxesOf({ phrases, order, box, home }: Tune): Box[] {
  let start = 0
  const boxes = order.flatMap(phrase => {
    const notes = phrases[phrase]!
    const beats = lengthOf(notes)
    const first = start
    start += beats
    return Array.from({ length: beats / box }, (_, part) => {
      const covered = (step: number) => notes.reduce((sum, { pitch, at, length }) => steps[step]!.includes((pitch - home + 12) % 12) ?
        sum + Math.max(0, Math.min(at + length, (part + 1) * box) - Math.max(at, part * box)) : sum, 0)
      return { phrase, part, at: first + part * box, accepted: [1, 4, 5].filter(step => covered(step) >= box / 2) }
    })
  })
  return boxes.map((found, i) => i === boxes.length - 1 ? { ...found, accepted: [1] } : found)
}
export const lengthOf = (notes: readonly TuneNote[]) => notes.at(-1)!.at + notes.at(-1)!.length

// The phrases of a tune one after the other, each from its start.
export function placedPhrases({ phrases, order }: Tune) {
  let start = 0
  return order.map(phrase => {
    const notes = phrases[phrase]!
    const at = start
    const beats = lengthOf(notes)
    start += beats
    return { phrase, at, beats, notes: notes.map(note => ({ ...note, at: note.at + at })) }
  })
}

export function wholeTune(tune: Tune): Piece {
  const rows = placedPhrases(tune)
  return { notes: rows.flatMap(({ notes }) => notes), beats: rows.at(-1)!.at + rows.at(-1)!.beats, home: tune.home, voice: 'flute', rows, whole: true }
}
export const onePhrase = ({ phrases, home }: Tune, phrase: number): Piece => {
  const notes = phrases[phrase]!
  const beats = lengthOf(notes)
  return { notes, beats, home, voice: 'flute', rows: [{ at: 0, beats }] }
}

// What is learned of each tune: how every phrase and the whole tune were judged.
export interface Learned { phrases: Record<number, Judged>, whole?: Judged }
export type SongbookProgress = Partial<Record<TuneId, Learned>>
export const learned = ({ id, phrases }: Tune, progress: SongbookProgress = {}) =>
  !!progress[id]?.whole && phrases.every((_, i) => progress[id]!.phrases[i])

// 'Whole tune: yes'. The first word is a key of the texts.
export const told = (what: 'whole' | 'chords' | 'band' | 'learnedPhrase' | 'playedRight', judged?: Judged | boolean): Line => ({ songbook }) =>
  songbook[what] + (!judged ? songbook.notYet : judged === 'notes' ? songbook.yesNotes : songbook.yes)
// How many tunes are done, with the mark of a take without timing.
export const tuneCard = (line: Line, judged: readonly (Judged | undefined)[] = []) => marked(line, judged.includes('notes'))

export class SongbookLesson extends TakeLesson {
  private progress: SongbookProgress
  private tune?: Tune
  // The number of the open phrase, or the whole tune.
  private item: number | 'whole' = 'whole'
  // An easier retry: the first half of the phrase, then all of it.
  private easier?: 'half' | 'phrase'
  // What an easier retry leads back to.
  private missed: number | 'whole' = 'whole'

  // `others` tells whether a tune has its chords and its take with the band.
  constructor(garden: TuneGarden, host: TuneHost, interruption: Interruption, private save: (progress: SongbookProgress) => void, progress: SongbookProgress = {},
    private others: (id: TuneId) => { chords: boolean, band?: Judged } = () => ({ chords: false })) {
    super(garden, host, interruption)
    this.progress = structuredClone(progress)
  }

  get saved() { return this.progress }
  get done() { return tunes.filter(tune => learned(tune, this.progress)).length }
  get card() {
    const { done } = this
    return tuneCard(t => t.songbook.learned(done, tunes.length), Object.values(this.progress).flatMap(({ phrases, whole }) => [...Object.values(phrases), whole]))
  }

  stage(count = false) {
    if (count && this.busy) return this.begin()
    this.contents()
  }

  private of(tune: Tune): Learned { return this.progress[tune.id] ?? { phrases: {} } }

  private list(message: Line, songs: readonly Song[], back = false) {
    this.rest()
    this.outcome = undefined
    this.host.stop()
    this.interruption.phrase(() => this.list(message, songs, back))
    this.garden.score()
    this.garden.showKeys('question', message, { low: 60, songs, tune: { list: back } })
  }

  // All tunes.
  contents() {
    this.tune = undefined
    this.list(t => t.songbook.pick, tunes.map((tune): Song => {
      const { phrases, whole } = this.of(tune)
      const { chords, band } = this.others(tune.id)
      const known = Object.values(phrases)
      return { title: t => t.tunes[tune.id], done: learned(tune, this.progress), lines: [
        marked(t => t.songbook.phrases(known.length, tune.phrases.length), known.includes('notes')), told('whole', whole), told('chords', chords), told('band', band),
      ] }
    }))
  }

  private openTune(tune: Tune) {
    this.tune = tune
    const { phrases, whole } = this.of(tune)
    this.list(t => t.songbook.pickPhrase(t.tunes[tune.id]), [
      ...tune.phrases.map((_, i): Song => ({ title: t => t.next.phrase(i + 1), done: !!phrases[i], lines: [told('learnedPhrase', phrases[i])] })),
      { title: t => t.next.wholeTune, done: !!whole, lines: [told('playedRight', whole)] },
    ], true)
  }

  pick(which: number) {
    if (!this.tune) this.openTune(tunes[which]!)
    else this.start(which < this.tune.phrases.length ? which : 'whole')
  }

  private start(item: number | 'whole', easier?: 'half' | 'phrase') {
    this.item = item
    this.easier = easier
    const tune = this.tune!
    const piece = item === 'whole' ? wholeTune(tune) : onePhrase(tune, item)
    if (easier !== 'half') return this.open(piece)
    const notes = piece.notes.filter(({ at }) => at < piece.beats / 2)
    const beats = piece.beats / 2
    this.open({ ...piece, notes, beats, rows: [{ at: 0, beats }] })
  }

  protected get opening(): Line {
    const { item, easier } = this
    const { id } = this.tune!
    if (item === 'whole') return t => t.songbook.listenWhole(t.tunes[id])
    return easier === 'half' ? t => t.songbook.listenHalf(item + 1) : t => t.songbook.listenPhrase(item + 1)
  }
  // The main button of the result leads to the list, so the list needs no button of its own.
  private get finished() { return this.outcome!.right && !this.easier && this.following === undefined }
  protected override get controls() { return { again: true, retry: !this.easier, list: !this.finished } }

  protected record(outcome: Outcome) {
    const { right, alone, timed } = outcome
    const { tune, item, easier } = this
    this.host.answered('Songbook', { right, help: !alone || !!easier, review: false,
      ...!easier && this.noted(outcome, tune!.id, item === 'whole' ? 'whole tune' : `phrase ${item + 1}`) })
    if (!right || !alone || easier) return
    const before = this.of(tune!)
    const now = timed ? 'timed' : 'notes'
    this.progress[tune!.id] = item === 'whole' ? { ...before, whole: better(before.whole, now) } :
      { ...before, phrases: { ...before.phrases, [item]: better(before.phrases[item], now) } }
    this.save(this.progress)
  }

  protected judged() { this.show() }

  // The first phrase that is not learned, then the whole tune.
  private get following() {
    const { phrases, whole } = this.of(this.tune!)
    const phrase = this.tune!.phrases.findIndex((_, i) => !phrases[i])
    return phrase >= 0 ? phrase : whole ? undefined : 'whole' as const
  }

  next() {
    const { item, easier, outcome } = this
    if (!outcome!.right) {
      if (easier) this.start(item, easier)
      else if (item === 'whole') this.start(this.tune!.order[this.slipRow]!, 'phrase')
      else this.start(item, 'half')
    } else if (easier === 'half') this.start(item, 'phrase')
    else if (easier) this.start(this.missed)
    else if (this.following === undefined) this.contents()
    else this.start(this.following)
  }

  protected show() {
    this.rest()
    const { item, easier, outcome } = this
    if (!easier) this.missed = item
    const right = outcome!.right
    const open = this.following
    const next: Line = !right ? easier ? t => t.next.tryAgain : t => t.next.easier : easier === 'half' ? t => t.next.wholePhrase :
      easier ? this.missed === 'whole' ? t => t.next.wholeTune : t => t.next.alone : open === undefined ? t => t.next.allTunes : open === 'whole' ? t => t.next.wholeTune : t => t.next.phrase(open + 1)
    const practice = !outcome!.alone || !!easier
    const known = Object.keys(this.of(this.tune!).phrases).length
    const [{ phrases }, { done }] = [this.tune!, this]
    this.conclude(this.explain(), next, 'Add the chords',
      sentences(practice && (t => t.common.practiceTake), t => t.songbook.count(known, phrases.length, done, tunes.length)))
  }
}
