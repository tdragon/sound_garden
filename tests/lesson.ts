import type { Cue } from '../src/audio'
import type { GardenAudio } from '../src/audio'
import { Interruption } from '../src/interruption'
import type { Host, TapGarden, TapProgress } from '../src/lessons/taps'

// Runs a lesson's cues in time order on a simulated audio clock.
export function setup(correction = 0) {
  let phrase: { cues: Cue[], start: number, record?: (time: number) => void } | undefined
  const heard: { at: number, sound: Cue['sound'], gain?: number }[] = []
  const lights: number[] = []
  const captions: string[] = []
  const saved: Cue[][] = []
  const completed: string[] = []
  const recalled: { stage: string, success: boolean }[] = []
  const places: { place: string, start?: number }[] = []
  const state = {
    slow: false, more: false, phase: 'confirmed' as TapGarden['phase'], correction: correction as number | undefined, now: 1000,
    result: { text: '', next: '', onward: undefined as string | undefined, hop: false },
    progress: undefined as TapProgress | undefined,
    enter: undefined as ((hits: boolean[]) => void) | undefined,
  }
  const garden: TapGarden = {
    showStump(text, phase = 'echo') { state.phase = phase; captions.push(text) },
    beat() { lights.push(state.now) },
    caption(text) { captions.push(text) },
    result(text, next, onward, hop = false) {
      state.phase = 'confirmed'
      state.result = { text, next, onward, hop }
    },
    get slow() { return state.slow },
    get phase() { return state.phase },
  }
  const host: Host = {
    play(cues, record, start = state.now) {
      phrase = { cues: cues.map(cue => ({ ...cue, at: cue.at + start })).sort((a, b) => a.at - b.at), start, record }
      return start
    },
    stop() { phrase = undefined },
    get now() { return state.now },
    get correction() { return state.correction },
    enterSteps(done) { state.enter = done },
    practice(cues) { saved.push(cues) },
    go(place, start) { places.push({ place, start }) },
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
    garden, host, interruption, state, lights, captions, saved, places, completed, recalled, play,
    save: (progress: TapProgress) => { state.progress = progress },
  }
}

export const at = (cues: readonly { at: number, sound?: Cue['sound'] }[], sound: Cue['sound']) =>
  cues.filter(cue => cue.sound === sound).map(cue => Math.round(cue.at))
