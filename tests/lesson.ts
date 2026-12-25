import type { Cue } from '../src/audio'
import type { GardenAudio } from '../src/audio'
import { Interruption } from '../src/interruption'
import type { Graph, KeyAnswer, KeysView, Marks, Row } from '../src/garden'
import type { KeyGarden, KeyHost, KeyLesson, KeyProgress } from '../src/lessons/notes'
import type { Host, TapGarden, TapProgress } from '../src/lessons/taps'
import type { Reviews } from '../src/review'
import type { Note } from '../src/sounds'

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
    graph: undefined as Graph | undefined,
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
      captions.push(text)
    },
    sign(sign) { signs.push({ at: state.now, sign }) },
    verdict(text) { state.verdict = text },
    steps(row) { rows.push(row) },
    step(step) { markers.push({ at: state.now, step }) },
    taps(places) { marked.push({ at: state.now, places: [...places] }) },
    graph(graph) { state.graph = graph },
    beat() { lights.push(state.now) },
    caption(text) { captions.push(text) },
    result(text, next, onward, { hop = false, count = '', timing = false } = {}) {
      state.phase = 'confirmed'
      state.result = { text, next, onward, hop, count, timing }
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
    cues: [] as Cue[], phase: '', caption: '', view: undefined as KeysView | undefined, verdict: '', slow: false, more: false,
    result: { text: '', next: '', count: '' }, saved: undefined as Saved | undefined, completed: 0, recalled: [] as boolean[], places: [] as string[],
    marked: [] as Marks[],
  }
  const garden: KeyGarden = {
    showKeys(phase, caption, view) {
      Object.assign(state, { phase, caption, view })
      if (phase !== 'feedback') state.verdict = ''
    },
    mark(marks, message) {
      state.view = { ...state.view!, marks }
      if (message !== undefined) state.caption = message
      state.marked.push(marks)
    },
    caption(text) { state.caption = text },
    verdict(text) { state.verdict = text },
    result(text, next, _place, extras) {
      state.phase = 'confirmed'
      state.result = { text, next, count: extras?.count ?? '' }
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
    prepare() {},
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
