import { keyGain, type Cue } from '../audio'
import { beat } from '../calibration'
import { softSteps } from '../comparison'
import type { KeysView, mountGarden, Place, TuneGraph } from '../garden'
import type { Interruption } from '../interruption'
import { label } from '../map'
import { dateAfter, type Exercise, type Round } from '../review'
import { matchNotes, placeNotes, releaseOf, type NoteMark, type Pressed, type TuneNote } from '../scoring'
import { players, type Note, type Player } from '../sounds'
import { tolerance } from '../timing'
import { Assessment, cardText, reviewNote, type Progress } from './assessment'
import { firstPhrase, freshPhrase, nameOf, reviewPhrase, type PhraseExample } from './examples'
import { nameIn } from './intervals'
import type { Host } from './taps'

export type TuneGarden = Pick<ReturnType<typeof mountGarden>, 'showKeys' | 'caption' | 'verdict' | 'result' | 'score' | 'light' | 'here' | 'boxes' | 'beat' | 'slow'>
// Takes the keys of an open take, in raw milliseconds on the audio clock.
export interface KeyTake { press(pitch: number, at: number): void, release(pitch: number, at: number): void }
export type TuneHost = Pick<Host, 'stop' | 'now' | 'correction' | 'go' | 'completed' | 'recalled' | 'answered'> & {
  play(cues: Cue[], take?: KeyTake): number
  prepare(notes: readonly Note[]): void
}

// How a take that counted was judged. 'notes' is a take without timing.
export type Judged = 'notes' | 'timed'
// A right take with timing stays, whatever comes later.
export const better = (before: Judged | undefined, now: Judged) => before === 'timed' ? before : now
export const notesOnly = 'notes only'

// The keys of the tune games, C4 to D5.
const range = { low: 60, size: 15 }

export interface Piece {
  // From its first step on.
  notes: readonly TuneNote[]
  beats: number
  home: number
  voice: Player
  // The rows of the picture: where each one starts and how long it is, in beats.
  rows: readonly { at: number, beats: number }[]
  // What plays along from the first step.
  backing?: (interval: number) => Cue[]
  // A whole tune passes with 9 of 10 notes.
  whole?: boolean
  // The end of the last note counts too.
  release?: boolean
}

export interface Outcome {
  marks: readonly NoteMark[]
  played: readonly TuneNote[]
  timed: boolean
  release?: 'early' | 'late'
  right: boolean
  // Nothing helped with this take.
  alone: boolean
}

// The row of the picture that holds this place. A note before the first step belongs to the first one.
const rowAt = (rows: Piece['rows'], place: number) => Math.max(0, rows.filter(({ at }) => place >= at).length - 1)
const good = ({ kind }: NoteMark) => kind === 'on time' || kind === 'right'
const placeOf = ({ notes }: Piece, { note, played }: NoteMark) => note === undefined ? played!.at : notes[note]!.at
// A slip in the order of time. An extra note stands where it was played.
const inOrder = (piece: Piece, marks: readonly NoteMark[]) => [...marks].sort((a, b) => placeOf(piece, a) - placeOf(piece, b))

// Listen, try the keys freely, then play one take. Tune by ear, Songbook and Lead the band share it.
export abstract class TakeLesson {
  protected piece!: Piece
  protected outcome?: Outcome
  // Help since the last take.
  protected helped = false
  private state: 'other' | 'listening' | 'trying' | 'taking' = 'other'
  private pressed: Pressed[] = []
  private timing?: number

  constructor(protected garden: TuneGarden, protected host: TuneHost, protected interruption: Interruption) {}

  protected abstract get opening(): string
  // The buttons of a result, besides the ones that every result has.
  protected get controls(): KeysView['tune'] { return { again: true } }
  protected get extraNotes(): readonly Note[] { return [] }
  // Saves what a take changes.
  protected abstract record(outcome: Outcome): void
  // What comes after a take: a replay of it or its result.
  protected abstract judged(): void
  // A phrase that was heard before an interruption.
  protected reopened() { this.hear({ count: true }) }
  // Whether hearing the piece again is help.
  protected readonly strict: boolean = false

  get voice() { return this.piece.voice }
  protected get interval() { return beat * (this.garden.slow ? 2 : 1) }
  // Without timing a short phrase has no beat to keep. Everything longer goes on with its steps.
  private get paced() { return this.host.correction !== undefined || !!this.piece.whole || !!this.piece.backing }
  protected get busy() { return this.state === 'taking' }
  protected name(pitch: number) { return nameIn(this.piece.home, 'major', pitch).replace(' ', ' or ') }

  protected view(tune: KeysView['tune'] = {}): KeysView { return { ...range, given: this.piece.notes[0]!.pitch, tune } }

  protected open(piece: Piece, count = false) {
    this.piece = piece
    this.outcome = undefined
    this.helped = false
    this.host.prepare([...Array.from({ length: range.size }, (_, i) => ({ voice: piece.voice, pitch: range.low + i })), ...this.extraNotes])
    this.hear({ count })
  }

  // The state of the lists and of a result.
  protected rest() { this.state = 'other' }

  protected countIn(): Cue[] {
    return softSteps(4, this.interval, 0, () => this.garden.beat(true)).map((cue, i) => ({ ...cue, draw: () => {
      cue.draw!()
      this.garden.caption(`Count-in: ${4 - i}`)
    } }))
  }
  protected steps(at: number) { return softSteps(this.piece.beats, this.interval, at, () => this.garden.beat(false)) }
  protected backing(at: number) { return (this.piece.backing?.(this.interval) ?? []).map(cue => ({ ...cue, at: cue.at + at })) }
  protected sing(notes: readonly TuneNote[], at = 0): Cue[] {
    const { interval, piece: { voice } } = this
    return notes.map(({ pitch, at: place, length }) => ({ at: at + place * interval, sound: { voice, pitch }, gain: keyGain, sustain: length * interval }))
  }

  protected hear({ count = false, guided = false } = {}) {
    const { garden, piece, interruption } = this
    this.state = 'listening'
    garden.score()
    garden.showKeys('visitor', guided ? 'Listen with me.' : this.opening, this.view({ help: true, take: 'Play it now' }))
    interruption.phrase(heard => heard && !guided ? this.reopened() : this.hear({ count: true, guided }))
    const lead = count || guided ? this.countIn() : []
    const at = lead.length * this.interval
    const melody = this.sing(piece.notes, at)
    // The first note is marked on the keys, the second one tells more.
    melody[1]!.draw = () => interruption.heardTarget()
    if (guided) for (const [i, cue] of melody.entries()) {
      const { draw } = cue
      cue.draw = () => {
        draw?.()
        garden.light(piece.notes[i]!.pitch)
      }
    }
    this.host.play([...lead, ...lead.length ? [{ at, draw: () => garden.caption(guided ? 'Listen with me.' : this.opening) }] : [],
      ...this.steps(at), ...this.backing(at), ...melody, { at: at + piece.beats * this.interval, draw: () => this.ready() }])
  }

  // The keys are free until the player starts the take.
  ready() {
    this.state = 'trying'
    this.interruption.phrase(() => this.ready())
    this.garden.light()
    this.garden.showKeys('question', this.paced ? 'Try the keys as long as you like. Then press Play it now and wait for the count.' :
      'Try the keys as long as you like. Then press Play it now and play at your own speed.', this.view({ help: true, take: 'Play it now' }))
  }
  // Timing may have changed while its window was open.
  settled() { if (this.state === 'trying') this.ready() }

  take() {
    if (this.state !== 'taking') this.begin()
    else if (this.pressed.length) this.finish()
    else this.garden.caption('Play the phrase first, then press Done.')
  }

  protected begin() {
    const { garden, host, piece, interval, paced } = this
    this.state = 'taking'
    this.outcome = undefined
    const pressed: Pressed[] = this.pressed = []
    this.timing = host.correction
    if (garden.slow) this.help()
    this.interruption.phrase(() => this.begin())
    garden.score()
    garden.light()
    garden.showKeys('taking', paced ? 'Wait for the count.' : 'Your turn. Press Done after the last note.', this.view(paced ? {} : { take: 'Done' }))
    const lead = paced ? this.countIn() : []
    const at = lead.length * interval
    const delay = this.timing ?? 0
    const start: number = at + host.play(paced ? [
      ...lead, { at: at - interval / 2, draw: () => garden.caption('Your turn.') }, ...this.steps(at), ...this.backing(at),
      // A little more than the time limit, so a last note that is held too long shows.
      { at: at + (piece.beats + 1.1 * tolerance(1)) * interval + Math.max(0, delay), draw: () => this.finish(start) },
    ] : [], {
      press(pitch, time) {
        // Playing along with the count-in is not part of the take.
        if (!paced || time - delay >= start - interval / 2) pressed.push({ pitch, at: time, until: Infinity })
      },
      release(pitch, time) {
        const note = pressed.find(note => note.pitch === pitch && note.until === Infinity)
        if (note) note.until = time
      },
    })
  }

  private finish(start?: number) {
    const { piece, piece: { notes }, interval, helped } = this
    const { now } = this.host
    const pressed = this.pressed.map(note => ({ ...note, until: Math.min(note.until, now) }))
    const timed = this.timing !== undefined
    // At the player's own speed the first and the last note give the scale of the picture.
    const [from, to] = [pressed[0]?.at ?? 0, pressed.at(-1)?.at ?? 0]
    const played = start === undefined ? placeNotes(pressed, from, to > from ? (to - from) / notes.at(-1)!.at : interval, 0) :
      placeNotes(pressed, start, interval, this.timing ?? 0)
    const marks = inOrder(piece, matchNotes(notes, played, timed))
    const last = marks.find(({ note }) => note === notes.length - 1)
    const release = piece.release && timed && last?.kind === 'on time' ? releaseOf(notes.at(-1)!, last.played!) : undefined
    const extras = marks.filter(({ kind }) => kind === 'extra').length
    const rights = marks.filter(good).length
    const right = piece.whole ? rights * 10 >= notes.length * 9 && extras * 10 <= notes.length : marks.every(good) && !release
    this.outcome = { marks, played, timed, release, right, alone: !helped }
    this.rest()
    this.record(this.outcome)
    this.judged()
  }

  again() {
    if (this.busy) return this.begin()
    if (this.outcome) return this.compare()
    if (this.strict || this.garden.slow) this.help()
    this.hear()
  }

  // The guide plays, and the next take is practice.
  assist() {
    this.help()
    this.hear({ guided: true })
  }
  protected help() { this.helped = true }

  // The same piece once more, as a new attempt.
  tryAgain() {
    this.outcome = undefined
    this.helped = false
    this.garden.score()
    this.ready()
  }

  protected get slips() { return this.outcome!.marks.filter(mark => !good(mark)) }

  // What a take was asked for and what went wrong in it, for Your results.
  protected noted({ marks, timed, release }: Outcome, ...asked: readonly string[]) {
    const kinds = marks.filter(mark => !good(mark)).map(({ kind }): string => kind)
    return { asked: [...asked, ...timed ? ['timed'] : []], slips: [...new Set(kinds), ...release ? [`end ${release}`] : []] }
  }

  // The number of a phrase and of the note in it.
  private spot({ note, played }: NoteMark) {
    const { notes, rows } = this.piece
    const place = note === undefined ? played!.at : notes[note]!.at
    const row = rowAt(rows, place)
    const before = notes.filter(({ at }) => at >= rows[row]!.at && at < place).length
    return { row, phrase: rows.length > 1 ? `phrase ${row + 1}, ` : '', before }
  }

  private describe(mark: NoteMark) {
    const { phrase, before } = this.spot(mark)
    const mine = mark.played && this.name(mark.played.pitch)
    if (mark.note === undefined) return `In ${phrase || 'the phrase, '}you played an extra ${mine} ${before ? `after note ${before}` : 'before the first note'}.`
    const what = `${phrase ? 'P' + phrase.slice(1) : ''}${phrase ? 'n' : 'N'}ote ${before + 1}`
    const name = this.name(this.piece.notes[mark.note]!.pitch)
    return mark.kind === 'wrong' ? `${what} was ${name}, but you played ${mine}.` :
      mark.kind === 'missed' ? `${what}, ${name}, was missing.` : `${what}, ${name}, came too ${mark.kind}.`
  }

  // One sentence on the first difference.
  protected explain() {
    const { slips, outcome } = this
    const { release, timed } = outcome!
    return slips.length ? this.describe(slips[0]!) : release ? `You let go of the last note too ${release}.` :
      timed ? 'Every note was right and in time.' : 'Every note was right.'
  }
  // Where the first slip is, by the row of the picture.
  protected get slipRow() { return this.slips.length ? this.spot(this.slips[0]!).row : 0 }

  protected graph(): TuneGraph {
    const { piece: { notes, rows }, outcome, slips } = this
    const { marks, timed, release } = outcome!
    const drawn = marks.flatMap(({ kind, note, played }) => played ? [{ kind, ...played, name: kind === 'wrong' || kind === 'extra' ? this.name(played.pitch) : undefined }] :
      [{ kind, ...notes[note!]!, name: undefined }])
    const names = notes.map(({ pitch }) => this.name(pitch))
    const told = [...slips.map(slip => this.describe(slip)), ...release ? [`You let go of the last note too ${release}.`] : []]
    return {
      rows: rows.map(({ at, beats: length }, row) => ({
        at, beats: length, notes: notes.flatMap((note, i) => rowAt(rows, note.at) === row ? [{ ...note, name: names[i]! }] : []),
        marks: drawn.filter(({ at }) => rowAt(rows, at) === row),
      })),
      slips: told, note: timed ? undefined : 'Notes only. Timing was not judged.',
      text: `Expected notes: ${names.join(', ')}. ${told.length ? told.join(' ') : this.explain()}`,
    }
  }

  protected showOutcome(message: string, tune: KeysView['tune'] = {}) {
    this.garden.showKeys('feedback', message, this.view(tune))
    this.garden.verdict(this.outcome!.right ? 'Right' : 'Not quite')
    this.garden.score(this.graph())
  }

  // The original, the take at the same speed, then only the first place that differs.
  protected compare() {
    const { garden, interval, piece: { notes, beats }, outcome, slips } = this
    const { played, release } = outcome!
    this.interruption.phrase(() => this.compare())
    this.showOutcome('Listen again.')
    const says = (at: number, text: string): Cue => ({ at, draw: () => garden.caption(text) })
    // Room for a first note that came early.
    const second = (beats + 1) * interval
    let end = second + Math.max(beats, ...played.map(({ at, length }) => at + length)) * interval
    const cues = [says(0, 'The original.'), ...this.steps(0), ...this.sing(notes), says(second - interval / 2, 'Your take.'), ...this.steps(second), ...this.sing(played, second)]
    const slip: NoteMark | undefined = slips[0] ?? (release && { kind: 'wrong', note: notes.length - 1, played: outcome!.marks.at(-1)!.played })
    if (slip) {
      const place = end + interval
      const from = Math.floor(Math.min(...[slip.note === undefined ? [] : notes[slip.note]!.at, slip.played?.at ?? []].flat()))
      const both = [...slip.note === undefined ? [] : [notes[slip.note]!], ...slip.played ? [slip.played] : []]
      cues.push(says(place - interval / 2, 'The first place that differs.'))
      end = place
      // Each one starts on a step, so its place in time can be heard.
      for (const note of both) {
        const length = Math.ceil(Math.max(1, note.at + note.length - from))
        cues.push(...softSteps(length + 1, interval, end, () => garden.beat(false)), ...this.sing([{ ...note, at: note.at - from }], end))
        end += (length + 1) * interval
      }
    }
    this.host.play([...cues, { at: end, draw: () => this.show() }])
  }

  // The result with its buttons.
  protected abstract show(): void

  protected conclude(text: string, next: string, onward: Place, count: string) {
    const { outcome, host, garden } = this
    host.stop()
    this.interruption.complete()
    this.showOutcome('', this.controls)
    const untimed = 'Notes only: timing was not judged.'
    garden.result(text, next, onward, { count: [...outcome!.timed ? [] : [untimed], count].filter(Boolean).join(' '), timing: host.correction === undefined })
  }
}

export interface EarProgress extends Progress {
  mastered: boolean
  // How many of the two practice rounds of the first visit are done.
  taught: number
  // How the best right round that counted was judged.
  judged?: Judged
}

// The bass and the knocks of the second practice round: C3, F3 under A A, C3 under the held G.
const accompaniment = (interval: number): Cue[] => [
  ...[[48, 0, 4], [53, 4, 2], [48, 6, 2]].map(([pitch, at, length]): Cue =>
    ({ at: at! * interval, sound: { voice: 'cello', pitch: pitch! }, gain: bassGain, sustain: length! * interval })),
  ...[0, 4].map((at): Cue => ({ at: at * interval, sound: 'knock', gain: knockGain })),
]
// With these levels the loudest moment of every tune with the band stays below .9.
export const bassGain = .3
export const knockGain = .3

export class EarLesson extends TakeLesson {
  private assessment: Assessment
  private taught: number
  private best?: Judged
  private example!: PhraseExample
  private kind: 'first' | 'round' | 'easier' = 'round'
  // The part of an easier retry.
  private part = 0
  private round?: Round
  // The phrase of the latest review with help, and the day of that help.
  private aided?: { phrase: string, on: string }
  protected override readonly strict = true

  constructor(garden: TuneGarden, host: TuneHost, interruption: Interruption, private save: (progress: EarProgress) => void, progress?: EarProgress,
    private now = () => new Date()) {
    super(garden, host, interruption)
    this.assessment = new Assessment(3, 2, progress)
    this.taught = progress?.taught ?? 0
    this.best = progress?.judged
  }

  get count() { return this.assessment.count }
  get card() { return cardText(this.count) + (this.best === 'notes' ? `, ${notesOnly}` : '') }
  private get used() { return this.assessment.snapshot().used }
  private publish() {
    this.save({ ...this.assessment.snapshot(), mastered: this.assessment.mastered, taught: this.taught, ...this.best && { judged: this.best } })
  }

  stage(count = false) {
    // After a mute the open take starts again.
    if (count && this.busy) return this.begin()
    this.round = undefined
    this.advance(count)
  }

  private advance(count = false) {
    if (this.taught < 2) this.start(firstPhrase(this.used), 'first', count)
    else this.start(freshPhrase(this.used), 'round', count)
  }

  recall(exercise: Exercise, count = false) {
    this.round = { exercise, answered: false, more: false, helped: false }
    this.start(reviewPhrase(exercise.day, this.used), 'round', count)
    // The same phrase again on the same day is still the review that had help.
    const { aided } = this
    if (aided?.on === dateAfter(this.now()) && aided.phrase === nameOf(this.example.id)) this.help()
  }

  protected override help() {
    super.help()
    if (this.round) this.aided = { phrase: nameOf(this.example.id), on: dateAfter(this.now()) }
  }

  private start(example: PhraseExample, kind: 'first' | 'round', count: boolean) {
    this.example = example
    this.kind = kind
    if (kind === 'round' && !this.round) this.assessment.begin(example.id)
    else {
      if (!this.round) this.practise()
      this.assessment.use(example.id)
    }
    this.publish()
    const { notes, home, voice } = example
    this.open({ notes, beats: 8, home, voice, rows: [{ at: 0, beats: 8 }], release: true, ...kind === 'first' && this.taught === 1 && { backing: accompaniment } }, count)
  }

  private practise() {
    this.assessment.practise(this.example.id)
    this.assessment.help()
  }

  protected override get extraNotes(): readonly Note[] { return this.piece.backing ? [48, 53].map(pitch => ({ voice: 'cello', pitch })) : [] }
  protected get opening() {
    return this.piece.backing ? 'The same phrase, now with the cello and the woodpecker.' :
      this.kind === 'easier' ? ['Listen to two notes.', 'Listen to the first bar.', 'Listen to both bars.'][this.parts[this.part]!.stage]! : 'Listen to a short phrase.'
  }

  protected override reopened() {
    if (this.kind !== 'round') this.hear({ count: true })
    else if (this.round) this.recall(this.round.exercise, true)
    else this.advance(true)
  }

  // Two notes at a time, then the first bar, then both bars.
  private get parts() {
    const { notes } = this.example
    const pairs = Array.from({ length: Math.ceil(notes.length / 2) }, (_, i) => Math.min(2 * i, notes.length - 2))
    return [...pairs.map(from => ({ stage: 0, notes: notes.slice(from, from + 2) })), { stage: 1, notes: notes.filter(({ at }) => at < 4) }, { stage: 2, notes }]
  }
  private openPart(part: number) {
    this.kind = 'easier'
    this.part = part
    if (!this.round) this.practise()
    const { stage, notes } = this.parts[part]!
    const from = notes[0]!.at
    const beats = stage === 2 ? 8 : stage === 1 ? 4 : notes[1]!.at + notes[1]!.length - from
    const { home, voice } = this.example
    this.open({ notes: notes.map(note => ({ ...note, at: note.at - from })), beats, home, voice, rows: [{ at: 0, beats }], release: stage === 2 })
  }

  protected record(outcome: Outcome) {
    const { right, alone, timed } = outcome
    const { round, kind, host, assessment } = this
    const save = (alone: boolean) => host.answered('Tune by ear',
      { right, help: !alone, review: !!round, ...kind !== 'easier' && this.noted(outcome, nameOf(this.example.id)) })
    if (round) {
      save(alone && !round.answered)
      // Only the first take of a review counts for it.
      if (round.answered) return
      round.answered = true
      round.more = host.recalled('Tune by ear', right && alone)
      return
    }
    if (kind === 'first') this.taught++
    if (kind !== 'round') save(false)
    else {
      if (!alone) assessment.help()
      save(assessment.finish(right).independent)
      if (right && alone) this.best = better(this.best, timed ? 'timed' : 'notes')
    }
    this.publish()
    if (right) host.completed('Tune by ear')
  }

  protected judged() { this.compare() }

  next() {
    const { kind, round, outcome } = this
    const right = !!outcome?.right
    if (kind === 'easier' && !right) this.openPart(this.part)
    else if (kind === 'easier' && this.part < this.parts.length - 1) this.openPart(this.part + 1)
    else if (kind === 'round' && !right) this.openPart(0)
    else if (round) this.host.go('Tune by ear')
    else this.advance()
  }

  // The answer to the question about the leap of the first phrase.
  confirm(choice: string) {
    this.garden.score({ ...this.graph(), question: { ...leapQuestion, chosen: choice } })
    this.garden.caption(choice === 'C to G' ? 'Yes, from C to G. That leap is a perfect fifth.' : 'The big leap was from C to G. That is a perfect fifth.')
  }

  protected show() {
    const { kind, round, outcome, assessment, piece } = this
    this.rest()
    const right = outcome!.right
    const next = kind === 'easier' ? right ? this.part < this.parts.length - 1 ? 'Next part' : round ? label('Tune by ear') : 'Next round' : 'Try again' :
      kind === 'first' ? piece.backing ? 'Next round' : 'Play it with the band' :
      !right ? 'Easier retry' : round ? label('Tune by ear') : assessment.mastered ? 'Mastered · Play again' : 'Next round'
    // The title and the notes come only after the attempt.
    const told = kind === 'first' && !piece.backing ? ' This is the opening of “Twinkle, Twinkle, Little Star”: C C G G, A A G. Where was the big leap?' : ''
    this.conclude(this.explain() + told, next, 'Songbook', round ? reviewNote : assessment.summary)
    if (told) this.garden.score({ ...this.graph(), question: leapQuestion })
  }
}
const leapQuestion = { heading: 'Where was the big leap?', choices: ['C to G', 'G to A', 'A to G'] } as const
