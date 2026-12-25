import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GardenAudio, keyGain } from '../src/audio'
import { bindPiano, Holds, isBlack, keys, keysFrom, letters, tuneLetters } from '../src/keyboard'
import { callLength, nearest, players, type Player } from '../src/sounds'
import { en } from '../src/texts/en'
import { cents, jump, level, peak, rate, recording, sung } from './recordings'

const pitches = Array.from({ length: 26 }, (_, i) => 60 + i)
const all = players.flatMap(voice => pitches.map(pitch => ({ voice, pitch })))
const note = (voice: Player, pitch: number) => sung(voice, pitch, callLength(), true)

// An audio parameter that follows its scheduled changes, as in a browser.
class Param {
  private changes: { at: number, value: number, ramp: boolean }[] = []
  private base = 0
  constructor(private now: () => number) {}
  get value() { return this.at(this.now()) }
  set value(value: number) { this.base = value }
  cancelScheduledValues(from: number) { this.changes = this.changes.filter(({ at }) => at < from) }
  private add(value: number, at: number, ramp: boolean) {
    this.changes.push({ at, value, ramp })
    return this
  }
  setValueAtTime(value: number, at: number) { return this.add(value, at, false) }
  linearRampToValueAtTime(value: number, at: number) { return this.add(value, at, true) }
  at(time: number) {
    let before = { at: 0, value: this.base }
    for (const change of this.changes) {
      if (change.at > time) return change.ramp ? before.value + (change.value - before.value) * (time - before.at) / (change.at - before.at) : before.value
      before = change
    }
    return before.value
  }
}

interface Source { buffer: AudioBuffer, loop: boolean, loopStart: number, loopEnd: number, from: number, to: number, gain?: Param }

// GardenAudio on a clock the test moves. `heard` is what reaches the level limit.
async function desk() {
  const clock = { now: 1 }
  const now = () => clock.now
  const sources: Source[] = []
  const buffer = (data: Float32Array) => ({
    duration: data.length / rate, sampleRate: rate, length: data.length, getChannelData: () => data, copyToChannel: (from: Float32Array) => data.set(from),
  })
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('AudioContext', class {
    state = 'running'
    destination = {}
    // Starting up waits for the clock to move.
    get currentTime() { return clock.now === 1 ? clock.now += .03 : clock.now }
    resume() {}
    addEventListener() {}
    createGain = () => ({ context: { currentTime: clock.now }, gain: new Param(now), connect: (next: unknown) => next, disconnect() {} })
    createWaveShaper = () => ({ connect: (next: unknown) => next })
    createBuffer = (_channels: number, length: number) => buffer(new Float32Array(length))
    decodeAudioData = (data: Float32Array) => buffer(data)
    createBufferSource() {
      const source = {
        loop: false, loopStart: 0, loopEnd: 0, from: Infinity, to: Infinity, context: { get currentTime() { return clock.now } }, gain: undefined as Param | undefined,
        connect(envelope: { gain: Param }) {
          source.gain = envelope.gain
          return envelope
        },
        disconnect() {}, start(at: number) { source.from = at }, stop(at: number) { source.to = at },
      }
      sources.push(source as unknown as Source)
      return source
    }
  })
  vi.stubGlobal('fetch', async (url: string) => ({
    ok: true, arrayBuffer: async () => recording(url.split('/').at(-1)!.slice(0, -4)).slice(),
  }))
  const audio = new GardenAudio(() => {})
  await audio.activate()
  audio.synchronize()
  const heard = (from: number, to: number, only = sources) => Float32Array.from({ length: Math.round((to - from) * rate) }, (_, i) => {
    const time = from + i / rate
    return only.reduce((sum, { buffer, loop, loopStart, loopEnd, from, to, gain }) => {
      if (time < from || time >= to) return sum
      let sample = Math.round((time - from) * rate)
      const [start, end] = [Math.round(loopStart * rate), Math.round(loopEnd * rate)]
      if (loop && sample >= end) sample = start + (sample - start) % (end - start)
      return sum + (buffer.getChannelData(0)[sample] ?? 0) * gain!.at(time)
    }, 0)
  })
  return { audio, clock, sources, heard, silent: () => peak(heard(clock.now + .06, clock.now + .3)) === 0 }
}

afterEach(() => vi.unstubAllGlobals())

describe('the notes', () => {
  it('plays each key from C4 to C♯6 in tune, from a recording at most 2 semitones away', () => {
    for (const { voice, pitch } of all) {
      expect(Math.abs(nearest(voice, pitch).pitch - pitch), `${voice} ${pitch}`).toBeLessThanOrEqual(2)
      const data = note(voice, pitch)
      expect(Math.abs(cents(data, pitch)), `${voice} ${pitch}`).toBeLessThan(15)
      expect(jump(data), `${voice} ${pitch}`).toBeLessThan(1.6)
    }
  }, 30_000)

  it('measures a high note as well as a low one', () => {
    for (const pitch of [60, 72, 79, 84, 86]) {
      const wave = (off: number) => Float32Array.from({ length: 14_400 }, (_, i) => {
        const turn = 2 * Math.PI * 440 * 2 ** ((pitch - 69 + off / 100) / 12) * i / rate
        return Math.sin(turn) + .5 * Math.sin(2 * turn)
      })
      for (const off of [-20, 0, 20]) expect(Math.abs(cents(wave(off), pitch) - off), `${pitch} ${off}`).toBeLessThan(2)
    }
  })

  it('sounds equally loud on every key of an instrument', () => {
    for (const voice of players) {
      const levels = pitches.map(pitch => level(note(voice, pitch)))
      expect(Math.max(...levels) - Math.min(...levels), voice).toBeLessThanOrEqual(1)
    }
  }, 30_000)

  it('keeps the recording of every note that an earlier activity plays', () => {
    const before = {
      flute: { 60: 'c4', 62: 'e4', 64: 'e4', 67: 'a4', 69: 'a4', 72: 'c5' },
      clarinet: { 62: 'd4', 64: 'f4', 67: 'f4', 69: 'bb4', 72: 'bb4' },
      violin: { 60: 'c4', 62: 'e4', 64: 'e4', 67: 'g4', 69: 'a4', 72: 'c5' },
      trumpet: { 60: 'c4', 62: 'eb4', 64: 'eb4', 67: 'g4', 69: 'bb4', 72: 'bb4' },
    }
    for (const voice of players) {
      for (const [pitch, name] of Object.entries(before[voice])) expect(nearest(voice, Number(pitch)).name).toBe(`${voice}-${name}`)
    }
    expect(nearest('cello', 55).name).toBe('cello-a3')
  })

  it('uses the D6 of the clarinet only above C6', () => {
    expect([80, 81, 82, 83, 84].map(pitch => nearest('clarinet', pitch).name)).toEqual(Array(5).fill('clarinet-bb5'))
    expect(players.map(voice => nearest(voice, 85).name)).toEqual(['flute-c6', 'clarinet-d6', 'violin-c6', 'trumpet-c6'])
  })
})

describe('held notes', () => {
  it('sound until release, also after 5 seconds, without a jump at the join or at the end', async () => {
    const { audio, clock, sources, heard } = await desk()
    for (const { voice, pitch } of all) {
      const start = clock.now
      audio.hold({ voice, pitch })
      clock.now += 5
      audio.release(pitch)
      const source = sources.splice(0)
      // The first second holds several joins. All later ones repeat them.
      const early = heard(start, start + 1.2, source)
      expect(jump(early), `${voice} ${pitch}`).toBeLessThan(1.6)
      const end = heard(start + 4.7, start + 5.2, source)
      const whole = peak(early)
      expect(peak(end.subarray(.28 * rate, .3 * rate)), `${voice} ${pitch}`).toBeGreaterThan(.2 * whole)
      expect(jump(end.subarray(0, .35 * rate)), `${voice} ${pitch}`).toBeLessThan(1.6)
      // A quick fade: half the level at half the time, then nothing.
      expect(peak(end.subarray(Math.round(.345 * rate), Math.round(.35 * rate)))).toBeLessThan(.15 * whole)
      expect(peak(end.subarray(Math.round(.351 * rate)))).toBe(0)
      clock.now += 1
    }
  }, 60_000)

  it('start and stop independently', async () => {
    const { audio, clock, sources, heard } = await desk()
    audio.hold({ voice: 'flute', pitch: 60 })
    clock.now += .5
    audio.hold({ voice: 'flute', pitch: 64 })
    clock.now += .5
    audio.release(60)
    clock.now += .5
    const [one, two] = sources as [Source, Source]
    expect(peak(heard(clock.now - .2, clock.now, [one]))).toBe(0)
    expect(peak(heard(clock.now - .2, clock.now, [two]))).toBeGreaterThan(.01)
    // The key can sound again.
    audio.hold({ voice: 'flute', pitch: 60 })
    expect(sources).toHaveLength(3)
  })

  it.each(players)('any four of the %s stay below the limit, and one more key leaves the others alone', async voice => {
    const peaks = pitches.map(pitch => peak(note(voice, pitch))).sort((a, b) => b - a)
    // Even if all four peaks fell on the same moment.
    expect(peaks.slice(0, 4).reduce((sum, value) => sum + value, 0) * keyGain).toBeLessThan(.9)
    const { audio, clock, sources, heard } = await desk()
    for (const pitch of [60, 64, 67]) audio.hold({ voice, pitch })
    const first = sources.slice()
    clock.now += .3
    const alone = heard(clock.now, clock.now + .5, first)
    audio.hold({ voice, pitch: 72 })
    expect(heard(clock.now, clock.now + .5, first)).toEqual(alone)
    const together = heard(clock.now, clock.now + .5)
    const last = heard(clock.now, clock.now + .5, sources.slice(3))
    expect(peak(together)).toBeLessThan(.9)
    together.forEach((value, i) => { if (i % 97 === 0) expect(value).toBeCloseTo(alone[i]! + last[i]!, 5) })
  })

  it('stop on pause and when a window opens, and none starts while muted or paused', async () => {
    for (const stop of ['pause', 'cancel'] as const) {
      const { audio, clock, sources, silent } = await desk()
      audio.hold({ voice: 'violin', pitch: 60 })
      audio.hold({ voice: 'violin', pitch: 67 })
      clock.now += 1
      expect(silent()).toBe(false)
      audio[stop]()
      expect(silent()).toBe(true)
      if (stop === 'pause') audio.hold({ voice: 'violin', pitch: 60 })
      audio.level(.1, true)
      audio.hold({ voice: 'violin', pitch: 64 })
      expect(sources).toHaveLength(2)
    }
  })
})

describe('the piano on the page', () => {
  class Key extends EventTarget {
    disabled = false
    tabIndex = -1
    focused = 0
    closest() { return null }
    matches() { return false }
    focus() { this.focused++ }
  }
  let buttons: Key[]
  let sounding: Set<number>
  let starts: number[]
  let piano: ReturnType<typeof bindPiano>
  const send = (target: EventTarget, type: string, detail: object = {}) => {
    const event = Object.assign(new Event(type, { cancelable: true }), detail)
    // Events of a button reach the document too.
    if (target !== page) Object.defineProperty(event, 'target', { value: target })
    if (target instanceof Key && type.startsWith('key')) page.dispatchEvent(event)
    else target.dispatchEvent(event)
    return event
  }
  let page: EventTarget & { open: boolean, querySelector(): boolean }
  const key = (type: 'keydown' | 'keyup', code: string, more: object = {}) => send(buttons[0]!, type, { code, key: 'x', ...more })
  const touch = (at: number, pointerId: number) => send(buttons[at]!, 'pointerdown', { button: 0, pointerId })

  beforeEach(() => {
    page = Object.assign(new EventTarget(), { open: false, querySelector() { return page.open } })
    vi.stubGlobal('document', page)
    vi.stubGlobal('window', new EventTarget())
    buttons = keys.map(() => new Key())
    sounding = new Set()
    starts = []
    piano = bindPiano(buttons as unknown as HTMLButtonElement[], at => {
      sounding.add(at)
      starts.push(at)
    }, at => sounding.delete(at))
    piano.focusable(0)
  })

  it('has 8 white and 5 black keys with neutral places, played by 13 letters from left to right', () => {
    expect(keys.map(({ black }) => black ? 'b' : 'w').join('')).toBe('wbwbwwbwbwbww')
    expect(keys.filter(({ black }) => !black).map(({ place }) => en.garden.whiteKey(place))).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map(i => `White key ${i}`))
    expect(letters.map(code => code.slice(3)).join(' ')).toBe('A W S E D F T G Y H U J K')
    letters.forEach((code, i) => {
      key('keydown', code, { key: 'ф' })
      expect([...sounding]).toEqual([i])
      key('keyup', code)
      expect(sounding.size).toBe(0)
    })
  })

  it('gives C♯5 and D5 to O and L on the tune keyboard only', () => {
    for (const code of ['KeyO', 'KeyL']) key('keydown', code)
    expect(starts).toEqual([])
    buttons = keysFrom(60, 15).keys.map(() => new Key())
    // Another page, so the first piano does not hear these letters.
    page = Object.assign(new EventTarget(), { open: false, querySelector() { return page.open } })
    vi.stubGlobal('document', page)
    bindPiano(buttons as unknown as HTMLButtonElement[], at => { starts.push(at) }, () => {}, () => tuneLetters)
    for (const code of tuneLetters) key('keydown', code)
    expect(starts.map(at => 60 + at)).toEqual(Array.from({ length: 15 }, (_, i) => 60 + i))
    expect(tuneLetters.slice(13)).toEqual(['KeyO', 'KeyL'])
    expect(keysFrom(60, 15).keys.filter(({ black }) => !black)).toHaveLength(9)
  })

  it('can start on any note, white or black, with the letters still from left to right', () => {
    for (let low = 60; low < 72; low++) {
      const { keys: all, width } = keysFrom(low)
      expect(all.map(({ code }) => code)).toEqual(letters)
      expect(all.map(({ black }) => black)).toEqual(letters.map((_, i) => isBlack(low + i)))
      // Every key lies on the board. A black key is about .67 white keys wide.
      for (const { black, left } of all) {
        expect(left - (black ? .336 : 0)).toBeGreaterThanOrEqual(0)
        expect(left + (black ? .336 : 1)).toBeLessThanOrEqual(width + 1e-9)
      }
      const more = keysFrom(low, 15).keys
      expect(more).toHaveLength(15)
      expect(more.slice(13).map(({ code }) => code)).toEqual([undefined, undefined])
    }
    expect(keysFrom(60)).toEqual({ keys, width: 8 })
  })

  it('sounds a key held by touch and by a letter once, until both let go', () => {
    touch(2, 1)
    key('keydown', 'KeyS')
    expect(starts).toEqual([2])
    send(page, 'pointerup', { pointerId: 1 })
    expect([...sounding]).toEqual([2])
    key('keyup', 'KeyS')
    expect(sounding.size).toBe(0)
    const log: string[] = []
    const holds = new Holds(at => log.push(`start ${at}`), at => log.push(`stop ${at}`))
    holds.down('a', 1)
    holds.down('b', 1)
    holds.up('a')
    holds.up('b')
    holds.up('b')
    expect(log).toEqual(['start 1', 'stop 1'])
  })

  it('holds several fingers and letters, and ignores key repeat', () => {
    touch(0, 1)
    touch(4, 2)
    key('keydown', 'KeyG')
    key('keydown', 'KeyG', { repeat: true })
    expect([...sounding]).toEqual([0, 4, 7])
    expect(starts).toHaveLength(3)
    send(page, 'pointercancel', { pointerId: 1 })
    expect([...sounding]).toEqual([4, 7])
  })

  it('moves the focus with the arrows past keys that are off, and holds the focused key with Space', () => {
    for (const at of [1, 3]) buttons[at]!.disabled = true
    send(buttons[0]!, 'keydown', { key: 'ArrowRight', code: 'ArrowRight' })
    expect([piano.current(), buttons[2]!.focused]).toEqual([2, 1])
    expect(send(buttons[2]!, 'keydown', { key: ' ', code: 'Space' }).defaultPrevented).toBe(true)
    send(buttons[2]!, 'keydown', { key: ' ', code: 'Space', repeat: true })
    expect(starts).toEqual([2])
    expect(sounding.size).toBe(1)
    send(buttons[2]!, 'keyup', { key: ' ', code: 'Space' })
    expect(sounding.size).toBe(0)
    send(buttons[2]!, 'keydown', { key: 'ArrowLeft', code: 'ArrowLeft' })
    send(buttons[0]!, 'keydown', { key: 'ArrowLeft', code: 'ArrowLeft' })
    expect(piano.current()).toBe(0)
  })

  it('leaves Shift+S, browser shortcuts, disabled keys and open windows alone', () => {
    key('keydown', 'KeyS', { shiftKey: true })
    key('keydown', 'KeyA', { ctrlKey: true })
    buttons[1]!.disabled = true
    key('keydown', 'KeyW')
    page.open = true
    key('keydown', 'KeyA')
    touch(0, 1)
    expect(starts).toEqual([])
  })

  it('stops every key on lost focus and on request, and a late release changes nothing', () => {
    for (const stop of [() => send(window, 'blur'), () => piano.clear()]) {
      touch(0, 1)
      key('keydown', 'KeyG')
      expect(sounding.size).toBe(2)
      stop()
      expect(sounding.size).toBe(0)
      key('keyup', 'KeyG')
      send(page, 'pointerup', { pointerId: 1 })
      expect(sounding.size).toBe(0)
    }
  })
})
