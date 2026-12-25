import type { Cue } from '../src/audio'
import type { GardenAudio } from '../src/audio'
import { Interruption } from '../src/interruption'
import type { Graph, KeyAnswer, KeysView, Marks, Row, TuneGraph } from '../src/garden'
import { catalogs, type Language, type Line } from '../src/language'
import type { KeyGarden, KeyHost, KeyLesson, KeyProgress } from '../src/lessons/notes'
import type { Host, TapGarden, TapProgress } from '../src/lessons/taps'
import type { Tune } from '../src/lessons/songbook'
import type { KeyTake, TuneGarden, TuneHost } from '../src/lessons/tunes'
import type { Reviews } from '../src/review'
import type { TuneNote } from '../src/scoring'
import type { Note } from '../src/sounds'

// The tests read every text in English unless they choose the language themselves.
let spoken: Language = 'en'
export const speakIn = (language: Language) => { spoken = language }

export type Said<T> = T extends Line ? string : T extends ReadonlyMap<number, string> ? T : T extends object ? { [K in keyof T]: Said<T[K]> } : T
// A value with each of its texts in the chosen language.
export function said<T>(value: T): Said<T> {
  const read = (part: unknown): unknown => typeof part === 'function' ? part(catalogs[spoken])
    : Array.isArray(part) ? part.map(read)
      : part && Object.getPrototypeOf(part) === Object.prototype ? Object.fromEntries(Object.entries(part).map(([name, inner]) => [name, read(inner)]))
        : part
  return read(value) as Said<T>
}

export const titleOf = ({ id }: Tune) => catalogs[spoken].tunes[id]

// Runs a lesson's cues in time order on a simulated audio clock.
export function setup(correction = 0) {
  let phrase: { cues: Cue[], start: number, record?: (time: number) => void } | undefined
  const heard: { at: number, sound: Cue['sound'], gain?: number }[] = []
  const lights: number[] = []
  const captions: string[] = []
  const saved: Cue[][] = []
  const completed: string[] = []
  const recalled: { stage: string, success: boolean }[] = []
  const places: { place: string }[] = []
  const played: string[] = []
  const signs: { at: number, sign: Parameters<TapGarden['sign']>[0] }[] = []
  const rows: Row[] = []
  const markers: { at: number, step?: number }[] = []
  const marked: { at: number, places: number[] }[] = []
  const state = {
    slow: false, more: false, phase: 'confirmed' as 'echo' | 'feedback' | 'confirmed', correction: correction as number | undefined, now: 1000,
    result: { text: '', next: '', onward: undefined as string | undefined, hop: false, count: '', timing: false },
    verdict: '',
    graph: undefined as Said<Graph> | undefined,
    progress: undefined as TapProgress | undefined,
    enter: undefined as ((hits: boolean[]) => void) | undefined,
  }
  const garden: TapGarden = {
    showStump(text, phase = 'echo') {
      state.phase = phase
      if (phase === 'echo') {
        state.verdict = ''
        state.graph = undefined
      }
      signs.push({ at: state.now, sign: 'listen' })
      captions.push(said(text) ?? '')
    },
    sign(sign) { signs.push({ at: state.now, sign }) },
    verdict(text) { state.verdict = text },
    steps(row) { rows.push(row) },
    step(step) { markers.push({ at: state.now, step }) },
    taps(places) { marked.push({ at: state.now, places: [...places] }) },
    graph(graph) { state.graph = said(graph) },
    beat() { lights.push(state.now) },
    caption(text) { captions.push(said(text) ?? '') },
    result(text, next, onward, { hop = false, count = () => '', timing = false } = {}) {
      state.phase = 'confirmed'
      state.result = said({ text, next, onward, hop, count, timing })
    },
    get slow() { return state.slow },
  }
  const host: Host = {
    play(cues, record) {
      const start = state.now
      phrase = { cues: cues.map(cue => ({ ...cue, at: cue.at + start })).sort((a, b) => a.at - b.at), start, record }
      return start
    },
    stop() { phrase = undefined },
    get now() { return state.now },
    get correction() { return state.correction },
    enterSteps(done) { state.enter = done },
    practice(cues) { saved.push(cues) },
    go(place) { places.push({ place }) },
    played(activity) { played.push(activity) },
    completed(stage) { completed.push(stage) },
    recalled(stage, success) {
      recalled.push({ stage, success })
      return state.more
    },
    answered() {},
  }
  const audio: Pick<GardenAudio, 'pause'> = { pause() { phrase = undefined } }
  const interruption = new Interruption(audio as GardenAudio)

  // Play the current phrase. Taps are raw times from its start.
  function play(taps: readonly number[] = [], until = Infinity) {
    const current = phrase!
    const from = heard.length
    const left = taps.map(tap => tap + current.start).sort((a, b) => a - b)
    for (const cue of current.cues) {
      if (phrase !== current || cue.at > current.start + until) break
      while (left.length && left[0]! <= cue.at) {
        state.now = left.shift()!
        current.record?.(state.now)
      }
      state.now = cue.at
      if (cue.sound) heard.push({ at: cue.at - current.start, sound: cue.sound, gain: cue.gain })
      cue.draw?.()
    }
    return heard.slice(from)
  }
  return {
    garden, host, interruption, state, lights, captions, saved, places, played, signs, rows, markers, marked, completed, recalled, play,
    save: (progress: TapProgress) => { state.progress = progress },
  }
}

export const at = (cues: readonly { at: number, sound?: Cue['sound'] }[], sound: Cue['sound']) =>
  cues.filter(cue => cue.sound === sound).map(cue => Math.round(cue.at))

// A random source that repeats from run to run.
export function seeded(seed = 7) {
  return () => (seed = seed * 16807 % 2147483647) / 2147483647
}

// Runs a lesson of the piano without a page.
export function keysOpen<Saved extends KeyProgress>(
  make: (garden: KeyGarden, play: (cues: Cue[]) => void, interruption: Interruption, save: (saved: Saved) => void, host: KeyHost) => KeyLesson,
  reviews?: Pick<Reviews, 'completed' | 'recalled'>,
) {
  const state = {
    cues: [] as Cue[], phase: '', caption: '', view: undefined as Said<KeysView> | undefined, verdict: '', slow: false, more: false,
    result: { text: '', next: '', count: '' }, saved: undefined as Saved | undefined, completed: 0, recalled: [] as boolean[], places: [] as string[],
    marked: [] as Said<Marks>[],
  }
  const garden: KeyGarden = {
    showKeys(phase, caption, view) {
      Object.assign(state, { phase, caption: said(caption) ?? '', view: said(view) })
      if (phase !== 'feedback') state.verdict = ''
    },
    mark(marks, message) {
      state.view = { ...state.view!, marks: said(marks) }
      if (message !== undefined) state.caption = said(message)
      state.marked.push(said(marks))
    },
    caption(text) { state.caption = said(text) ?? '' },
    verdict(text) { state.verdict = text },
    result(text, next, _place, extras) {
      state.phase = 'confirmed'
      state.result = { text: said(text), next: said(next), count: said(extras?.count) ?? '' }
    },
    get slow() { return state.slow },
  }
  const interruption = new Interruption({ pause() {} } as GardenAudio)
  const lesson = make(garden, cues => { state.cues = cues }, interruption, saved => { state.saved = structuredClone(saved) }, {
    go: place => { state.places.push(place) },
    completed: stage => {
      state.completed++
      reviews?.completed(stage)
    },
    recalled: (stage, success) => {
      state.recalled.push(success)
      return reviews ? reviews.recalled(stage, success) : state.more
    },
    prepare() {}, answered() {},
  })
  // Plays the open phrase, or only its first cues, and returns the notes it sounds.
  const listen = (cues = Infinity) => [...state.cues].sort((a, b) => a.at - b.at).slice(0, cues).flatMap(cue => {
    cue.draw?.()
    return cue.sound ? [cue.sound as Note] : []
  })
  const confirm = (...answers: KeyAnswer[]) => {
    for (const answer of answers) lesson.confirm(answer)
    return listen().map(note => note.pitch)
  }
  return { lesson, state, interruption, listen, confirm }
}

export interface Heard { at: number, sound: NonNullable<Cue['sound']>, gain?: number, sustain?: number }
export const notesOf = (heard: readonly Heard[], voice?: Note['voice']) => heard.flatMap(({ sound, ...rest }) =>
  typeof sound === 'object' && 'pitch' in sound && (!voice || sound.voice === voice) ? [{ ...rest, pitch: sound.pitch, voice: sound.voice }] : [])

// Runs a lesson of the tune games on a simulated audio clock, without a page.
export function tunesOpen<Saved, Lesson extends object>(
  make: (garden: TuneGarden, host: TuneHost, interruption: Interruption, save: (saved: Saved) => void) => Lesson,
  // Without timing it is null.
  correction: number | null = 0, reviews?: Pick<Reviews, 'completed' | 'recalled'>,
) {
  let phrase: { cues: Cue[], start: number, take?: KeyTake } | undefined
  const state = {
    now: 1000, correction: correction ?? undefined, slow: false, phase: '', caption: '', captions: [] as string[], view: undefined as Said<KeysView> | undefined, verdict: '',
    graph: undefined as Said<TuneGraph> | undefined, lit: [] as number[], here: [] as number[], saved: undefined as Saved | undefined,
    result: { text: '', next: '', onward: undefined as string | undefined, count: '', timing: false },
    places: [] as string[], completed: 0, recalled: [] as boolean[],
  }
  const say = (line?: Line) => {
    const text = said(line) ?? ''
    state.caption = text
    state.captions.push(text)
  }
  const garden: TuneGarden = {
    showKeys(phase, message, view) {
      Object.assign(state, { phase, view: said(view) })
      if (phase !== 'feedback') state.verdict = ''
      say(message)
    },
    caption: say,
    verdict(text) { state.verdict = text },
    score(graph) { state.graph = said(graph) },
    light(pitch) { if (pitch) state.lit.push(pitch) },
    here(at) { if (at !== undefined) state.here.push(at) },
    boxes(boxes) { state.view = { ...state.view!, boxes: said(boxes) } },
    beat() {},
    result(text, next, onward, { count = () => '', timing = false } = {}) {
      state.phase = 'confirmed'
      say(text)
      state.result = said({ text, next, onward, count, timing })
    },
    get slow() { return state.slow },
  }
  const host: TuneHost = {
    play(cues, take) {
      phrase = { cues: cues.map(cue => ({ ...cue, at: cue.at + state.now })).sort((a, b) => a.at - b.at), start: state.now, take }
      return state.now
    },
    stop() { phrase = undefined },
    get now() { return state.now },
    get correction() { return state.correction },
    go(place) { state.places.push(place) },
    completed(stage) {
      state.completed++
      reviews?.completed(stage)
    },
    recalled(stage, success) {
      state.recalled.push(success)
      return reviews ? reviews.recalled(stage, success) : false
    },
    prepare() {}, answered() {},
  }
  const interruption = new Interruption({ pause() { phrase = undefined } } as GardenAudio)
  const lesson = make(garden, host, interruption, saved => { state.saved = structuredClone(saved) })
  // Plays the open phrase, or its first `until` ms. Keys go down and up at raw times from its start.
  function play(keys: readonly { pitch: number, at: number, until: number }[] = [], until = Infinity): Heard[] {
    const current = phrase!
    const heard: Heard[] = []
    const events = keys.flatMap(({ pitch, at, until }) => [
      { at: at + current.start, run: () => current.take!.press(pitch, at + current.start) },
      { at: until + current.start, run: () => current.take!.release(pitch, until + current.start) },
    ]).sort((a, b) => a.at - b.at)
    const cues = [...current.cues]
    const go = (to: number) => {
      while (events.length && events[0]!.at <= to) {
        const { at, run } = events.shift()!
        state.now = at
        run()
      }
    }
    while (cues.length && phrase === current && cues[0]!.at <= current.start + until) {
      const cue = cues.shift()!
      go(cue.at)
      state.now = cue.at
      if (cue.plan) cues.unshift(...cue.plan(cue.at).map(planned => ({ ...planned, at: planned.at + cue.at })))
      if (cue.sound) heard.push({ at: cue.at - current.start, sound: cue.sound, gain: cue.gain, sustain: cue.sustain })
      cue.draw?.()
    }
    if (phrase === current && !current.cues.length) go(Infinity)
    return heard
  }
  // Starts a take and plays these notes, given in beats from the first step.
  function perform(notes: readonly TuneNote[], { interval = state.slow ? 1500 : 750, delay = 0, lead = 4 } = {}) {
    ;(lesson as { take(): void }).take()
    return play(notes.map(({ pitch, at, length }) => ({ pitch, at: (at + lead) * interval + delay, until: (at + length + lead) * interval + delay })))
  }
  return { lesson, state, interruption, play, perform }
}
