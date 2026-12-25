import { keyGain, type Cue } from '../audio'
import { beat } from '../calibration'
import { softSteps } from '../comparison'
import type { TuneControls } from '../garden'
import type { Interruption } from '../interruption'
import { sentences, type Line } from '../language'
import { patterns } from '../mixer'
import type { TuneNote } from '../scoring'
import type { Note } from '../sounds'
import { boxesOf, learned, placedPhrases, told, tuneCard, tunes, wholeTune, type Box, type SongbookProgress, type Tune, type TuneId } from './songbook'
import { bassGain, better, knockGain, TakeLesson, type Judged, type Outcome, type Piece, type TuneGarden, type TuneHost } from './tunes'

// The chords in every box of a tune, by step.
export type Chords = readonly number[]
export const ownChords = (tune: Tune): Chords => boxesOf(tune).map(({ phrase, part }) => tune.chords[phrase]![part]!)

// The three notes of a chord between C4 and B4, close under the melody, and its lowest note on the cello.
const roots: Record<number, number> = { 1: 0, 4: 5, 5: 7 }
export function chordNotes(home: number, step: number) {
  return [0, 4, 7].map(size => 60 + (home + roots[step]! + size) % 12).sort((a, b) => a - b)
}
export const bassNote = (home: number, step: number) => 48 + (home + roots[step]!) % 12

export const harmonyGain = .12
const chordCues = (home: number, step: number, at: number, sustain: number): Cue[] => {
  const notes = chordNotes(home, step)
  return notes.map(pitch => ({ at, sustain, gain: harmonyGain, sound: { voice: 'clarinet', pitch, beside: notes.filter(other => other !== pitch) } }))
}

// The knocks and the bass of a tune from its first step, or of one of its phrases.
export function bandCues(tune: Tune, chords: Chords, interval: number, from = 0, beats = Infinity): Cue[] {
  const boxes = boxesOf(tune)
  const end = Math.min(from + beats, boxes.at(-1)!.at + tune.box)
  const knocks = Array.from({ length: (end - from) / 4 }, (_, bar) => patterns.woodpecker[0].map((step): Cue =>
    ({ at: (4 * bar + step) * interval, sound: 'knock', gain: knockGain }))).flat()
  return [...knocks, ...boxes.flatMap(({ at }, i): Cue[] => at < from || at >= end ? [] :
    [{ at: (at - from) * interval, sound: { voice: 'cello', pitch: bassNote(tune.home, chords[i]!) }, gain: bassGain, sustain: tune.box * interval }])]
}

// The chords a player checked, and whether all of them fitted without help.
export type HarmonyProgress = Partial<Record<TuneId, { chords: number[], done: boolean }>>

export class HarmonyLesson {
  private progress: HarmonyProgress
  private tune?: Tune
  private boxes: Box[] = []
  private chosen: (number | undefined)[] = []
  // The boxes that an easier retry fills.
  private fixed: ReadonlySet<number> = new Set()
  private easier = false
  private helped = false
  private checked = false
  private playing = false
  // Play with me: the guide plays its own chords.
  private guided = false

  constructor(private garden: TuneGarden, private host: TuneHost, private interruption: Interruption, private save: (progress: HarmonyProgress) => void,
    progress: HarmonyProgress = {}, private songbook: () => SongbookProgress = () => ({})) {
    this.progress = structuredClone(progress)
  }

  get saved() { return this.progress }
  get done() { return Object.values(this.progress).filter(({ done }) => done).length }
  get card() { return this.counted }
  private get counted(): Line {
    const { done } = this
    return t => t.harmony.done(done, tunes.length)
  }
  private get known() { return tunes.filter(tune => learned(tune, this.songbook())) }

  stage() { this.contents() }

  contents() {
    const { garden, known } = this
    this.tune = undefined
    this.playing = false
    this.host.stop()
    this.interruption.phrase(() => this.contents())
    garden.score()
    garden.showKeys('question', t => t.songbook.pick, { low: 60, tune: {}, songs: known.map(({ id }) => {
      const done = !!this.progress[id]?.done
      return { title: t => t.tunes[id], done, lines: [told('chords', done)] }
    }) })
    if (!known.length) garden.result(t => t.harmony.learnFirst, t => t.names.Songbook)
  }

  pick(which: number) { this.start(this.known[which]!) }

  private start(tune: Tune, easier = false) {
    const wrong = easier ? this.boxes.flatMap((_, i) => this.fits(i) ? [] : [i]) : []
    this.tune = tune
    this.boxes = boxesOf(tune)
    this.easier = easier
    this.helped = easier
    this.checked = false
    this.guided = false
    // The boxes that did not fit stay open, then others from the start.
    const open = [...new Set([...wrong, ...this.boxes.keys()])].slice(0, 4)
    this.fixed = new Set(easier ? [...this.boxes.keys()].filter(i => !open.includes(i)) : [])
    const own = ownChords(tune)
    this.chosen = this.boxes.map((_, i) => this.fixed.has(i) ? own[i] : undefined)
    this.host.prepare([...new Set([1, 4, 5].flatMap(step => chordNotes(tune.home, step)))].map((pitch): Note => ({ voice: 'clarinet', pitch })))
    this.play()
  }

  private fits(box: number) { return this.boxes[box]!.accepted.includes(this.chosen[box]!) }
  private get interval() { return beat * (this.garden.slow ? 2 : 1) }

  private view(tune: TuneControls) {
    const { chosen, boxes, fixed, checked } = this
    return { low: 60, tune, boxes: {
      id: this.tune!.id, perBar: 4 / this.tune!.box,
      chosen: [...chosen], fixed: [...fixed], ...checked && { marks: boxes.map(({ accepted }, i) => ({ fits: this.fits(i), accepted })) },
    } }
  }

  // The melody with the chord of every box. Each box reads its chord just before it sounds.
  private play(count = false) {
    const { garden, host, tune, interval, boxes, checked } = this
    if (garden.slow && !checked) this.helped = true
    this.playing = true
    const lead: Cue[] = count ? softSteps(4, interval, 0, () => garden.beat(true)) : []
    const at = lead.length * interval
    const own = ownChords(tune!)
    this.interruption.phrase(() => checked ? this.show() : this.play(true))
    if (!checked) garden.showKeys('playing', this.guided ? t => t.harmony.withMe : t => t.harmony.choose(t.tunes[tune!.id]), this.view({ help: true, list: true }))
    const { notes, beats } = wholeTune(tune!)
    host.play([...lead, ...notes.map(({ pitch, at: place, length }): Cue =>
      ({ at: at + place * interval, sound: { voice: 'flute', pitch }, gain: keyGain, sustain: length * interval })),
    ...boxes.map(({ at: place }, i): Cue => ({ at: at + place * interval, draw: () => garden.here(i), plan: () => {
      const step = this.guided ? own[i] : this.chosen[i]
      return step ? chordCues(tune!.home, step, 0, tune!.box * interval) : []
    } })), { at: at + beats * interval, draw: () => this.rest() }])
  }

  // The tune is over.
  private rest() {
    this.playing = false
    this.guided = false
    this.garden.here()
    if (this.checked) return this.interruption.complete()
    this.interruption.phrase(() => this.rest())
    this.garden.showKeys('question', this.chosen.includes(undefined) ? t => t.harmony.fill : t => t.harmony.full,
      this.view({ help: true, list: true }))
  }

  again() {
    if (this.checked) return this.show()
    if (this.tune) this.play()
  }
  assist() {
    this.helped = true
    this.guided = true
    this.play()
  }

  // The same place of a repeated phrase takes the same chord. The last box has its own.
  fill(box: number, step: number) {
    if (this.checked || this.fixed.has(box)) return
    const { boxes, tune } = this
    const last = boxes.length - 1
    const { phrase, part } = boxes[box]!
    boxes.forEach((other, i) => {
      if (i === box || box !== last && i !== last && !this.fixed.has(i) && other.phrase === phrase && other.part === part) this.chosen[i] = step
    })
    this.garden.boxes(this.view({}).boxes)
    // While the tune plays, the chord joins at its box.
    if (!this.playing) this.host.play(chordCues(tune!.home, step, 0, 2 * this.interval))
  }

  check() {
    if (this.checked || this.chosen.includes(undefined)) return
    const { tune, progress } = this
    const fits = this.boxes.every((_, i) => this.fits(i))
    this.checked = true
    if (this.garden.slow) this.helped = true
    if (!this.easier) {
      const done = fits && !this.helped || !!progress[tune!.id]?.done
      progress[tune!.id] = { chords: this.chosen.map(step => step!), done }
      this.save(progress)
    }
    const { boxes, chosen, easier, helped } = this
    this.host.answered('Add the chords', { right: fits, help: helped, review: false, ...!easier && {
      // Every chord that has a box where it does not fit, and the chosen ones among them.
      asked: [tune!.id, ...[1, 4, 5].filter(step => boxes.some(({ accepted }) => !accepted.includes(step))).map(String)],
      slips: [1, 4, 5].filter(step => boxes.some(({ accepted }, i) => chosen[i] === step && !accepted.includes(step))).map(String),
    } })
    this.show()
  }

  // The result stands while the tune plays with the chosen chords.
  private show() {
    const { garden, helped, easier } = this
    const wrong = this.boxes.filter((_, i) => !this.fits(i)).length
    this.guided = false
    // The main button of a finished tune leads to the list, so the list needs no button of its own.
    const finished = !wrong && !helped && !easier
    garden.showKeys('feedback', undefined, this.view({ again: true, retry: true, list: !finished }))
    garden.verdict(wrong ? 'Not quite' : 'Right')
    const { counted } = this
    garden.result(!wrong ? t => t.harmony.fits : t => t.harmony.wrong(wrong), wrong ? t => t.next.easier : finished ? t => t.next.allTunes : t => t.next.alone, 'Lead the band',
      { count: sentences(helped && (t => t.harmony.practice), t => `${counted(t)}.`) })
    this.play()
  }

  tryAgain() { this.start(this.tune!, false) }
  next() {
    if (!this.tune) return this.host.go('Songbook')
    if (this.boxes.some((_, i) => !this.fits(i))) this.start(this.tune, true)
    else if (this.helped) this.start(this.tune)
    else this.contents()
  }
}

export type BandProgress = Partial<Record<TuneId, Judged>>

export class BandLesson extends TakeLesson {
  private progress: BandProgress
  private tune?: Tune
  // The place of the phrase that an easier retry plays.
  private easier?: number
  private replaying = false

  constructor(garden: TuneGarden, host: TuneHost, interruption: Interruption, private save: (progress: BandProgress) => void,
    progress: BandProgress = {}, private harmony: () => HarmonyProgress = () => ({})) {
    super(garden, host, interruption)
    this.progress = { ...progress }
  }

  get saved() { return this.progress }
  get done() { return Object.keys(this.progress).length }
  get card() { return tuneCard(this.counted, Object.values(this.progress)) }
  private get counted(): Line {
    const { done } = this
    return t => t.band.done(done, tunes.length)
  }

  stage(count = false) {
    if (count && this.busy) return this.begin()
    this.contents()
  }

  // Leaving a tune drops its take.
  contents() {
    this.rest()
    this.outcome = undefined
    this.tune = undefined
    this.replaying = false
    this.host.stop()
    this.interruption.phrase(() => this.contents())
    this.garden.score()
    this.garden.showKeys('question', t => t.songbook.pick, { low: 60, tune: {}, songs: tunes.map(({ id }) => {
      const judged = this.progress[id]
      return { title: t => t.tunes[id], done: !!judged, lines: [told('band', judged)] }
    }) })
  }

  pick(which: number) { this.start(tunes[which]!) }

  private start(tune: Tune, easier?: number) {
    this.tune = tune
    this.easier = easier
    this.replaying = false
    const chords = this.harmony()[tune.id]?.chords ?? ownChords(tune)
    const whole = wholeTune(tune)
    const phrase = easier === undefined ? undefined : placedPhrases(tune)[easier]!
    this.open(phrase ? {
      notes: tune.phrases[phrase.phrase]!, beats: phrase.beats, home: tune.home, voice: 'flute', rows: [{ at: 0, beats: phrase.beats }],
      backing: interval => bandCues(tune, chords, interval, phrase.at, phrase.beats),
    } satisfies Piece : { ...whole, backing: interval => bandCues(tune, chords, interval) })
  }

  protected get opening(): Line {
    const { easier } = this
    const { id } = this.tune!
    return easier === undefined ? t => t.band.listen(t.tunes[id]) : t => t.band.listenPhrase(easier + 1)
  }
  protected override get extraNotes(): readonly Note[] { return [1, 4, 5].map(step => ({ voice: 'cello', pitch: bassNote(this.tune!.home, step) })) }
  // The main button of the result leads to the list, so the list needs no button of its own.
  private get finished() { return this.outcome!.right && this.easier === undefined }
  protected override get controls(): TuneControls { return { replay: t => t.garden.replay, retry: this.easier === undefined, list: !this.finished } }

  protected record(outcome: Outcome) {
    const { right, alone, timed } = outcome
    const easier = this.easier !== undefined
    this.host.answered('Lead the band', { right, help: !alone || easier, review: false, ...!easier && this.noted(outcome, this.tune!.id) })
    if (!right || !alone || easier) return
    this.progress[this.tune!.id] = better(this.progress[this.tune!.id], timed ? 'timed' : 'notes')
    this.save(this.progress)
  }

  protected judged() { this.show() }
  // Only a replay can be cut by a window over the garden.
  protected override compare() { this.play(this.outcome!.played) }

  // The whole performance, or its end at once.
  replay() {
    if (this.replaying) this.show()
    else this.compare()
  }

  private play(played: readonly TuneNote[]) {
    const { interval } = this
    this.replaying = true
    this.interruption.phrase(() => this.compare())
    this.showOutcome(t => t.band.performance, { replay: t => t.takes.stop })
    // Room for a first note that came early.
    const cues = [...this.steps(interval), ...this.backing(interval), ...this.sing(played, interval)]
    const end = Math.max(this.piece.beats, ...played.map(({ at, length }) => at + length))
    this.host.play([...cues, { at: (end + 1) * interval, draw: () => this.show() }])
  }

  next() {
    const { easier, outcome, tune } = this
    if (!outcome!.right) this.start(tune!, easier ?? this.slipRow)
    else if (easier !== undefined) this.start(tune!)
    else this.contents()
  }

  protected show() {
    this.rest()
    this.replaying = false
    const { easier, outcome } = this
    const next: Line = !outcome!.right ? easier === undefined ? t => t.next.easier : t => t.next.tryAgain : easier === undefined ? t => t.next.allTunes : t => t.next.wholeTune
    const { counted } = this
    this.conclude(this.explain(), next, 'Mix',
      sentences((!outcome!.alone || easier !== undefined) && (t => t.common.practiceTake), t => `${counted(t)}.`))
  }
}
