import { readdirSync, readFileSync, statSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { GardenAudio } from '../src/audio'
import { callLength, names, nearest, noteOf, pitchOf, recordings, weighting, type Instrument, type Sound } from '../src/sounds'
import { birds, hertz, jump, peak, rate, recording, steps, sung, taken, takes } from './recordings'

const folder = new URL('../public/audio/', import.meta.url)

// The first lag that repeats nearly as well as the best one, so an octave below never wins.
function fundamental(data: Float32Array) {
  const correlation = (lag: number) => {
    let sum = 0
    for (let i = lag; i < data.length; i++) sum += data[i]! * data[i - lag]!
    return sum / (data.length - lag)
  }
  const scores = Array.from({ length: 130 }, (_, i) => correlation(30 + i))
  const best = Math.max(...scores)
  const first = scores.findIndex((score, i) => i > 0 && score > .9 * best && score >= scores[i - 1]! && score >= scores[i + 1]!)
  const [left, top, right] = [scores[first - 1]!, scores[first]!, scores[first + 1]!]
  return rate / (30 + first + .5 * (right - left) / (2 * top - left - right))
}
const cents = (data: Float32Array, pitch: number) => 1200 * Math.log2(fundamental(data) / hertz(pitch))

// ITU-R BS.1770 loudness of a whole short call, in LUFS.
function loudness(data: Float32Array) {
  let heard = Array.from(data)
  for (const [b0, b1, b2, a1, a2] of weighting(rate)) {
    const out: number[] = []
    heard.forEach((x, i) => out.push(b0 * x + b1 * (heard[i - 1] ?? 0) + b2 * (heard[i - 2] ?? 0) -
      a1 * (out[i - 1] ?? 0) - a2 * (out[i - 2] ?? 0)))
    heard = out
  }
  return -.691 + 10 * Math.log10(heard.reduce((sum, value) => sum + value * value, 0) / heard.length)
}

// Power-weighted mean frequency up to 8 kHz, from a Fourier transform with 1.5 Hz between lines.
// The 50 Hz lines of tests/mixer.test.ts fall between the harmonics of a steady note.
function brightness(data: Float32Array) {
  const size = 16384
  const real = new Float64Array(size)
  const imaginary = new Float64Array(size)
  data.forEach((value, i) => { real[parseInt(i.toString(2).padStart(14, '0').split('').reverse().join(''), 2)] = value })
  for (let span = 2; span <= size; span *= 2) {
    for (let k = 0; k < span / 2; k++) {
      const [x, y] = [Math.cos(2 * Math.PI * k / span), -Math.sin(2 * Math.PI * k / span)]
      for (let low = k; low < size; low += span) {
        const high = low + span / 2
        const [a, b] = [real[high]! * x - imaginary[high]! * y, real[high]! * y + imaginary[high]! * x]
        real[high] = real[low]! - a
        imaginary[high] = imaginary[low]! - b
        real[low]! += a
        imaginary[low]! += b
      }
    }
  }
  let [sum, power] = [0, 0]
  for (let line = 1; line * rate / size <= 8000; line++) {
    const energy = real[line]! ** 2 + imaginary[line]! ** 2
    sum += line * rate / size * energy
    power += energy
  }
  return sum / power
}

it('ships exactly the listed files, under 1 MB, each with source, licence and edits', () => {
  const files = readdirSync(folder).filter(name => name.endsWith('.wav')).sort()
  expect(names.map(name => name + '.wav').sort()).toEqual(files)
  expect(files.reduce((sum, name) => sum + statSync(new URL(name, folder)).size, 0)).toBeLessThan(1_000_000)
  const rows = readFileSync(new URL('SOURCES.md', folder), 'utf8').split('\n')
    .filter(line => line.startsWith('| `')).map(line => line.slice(1, -1).split('|').map(cell => cell.trim()))
  expect(rows.map(([name]) => name!.replaceAll('`', '')).sort()).toEqual(files)
  for (const row of rows) {
    expect(row).toHaveLength(4)
    for (const cell of row) expect(cell).not.toBe('')
  }
})

it('has a recording at most 2 semitones from every note between C4 and C5 for each bird, in tune with its name', () => {
  for (const bird of birds) {
    for (let pitch = 60; pitch <= 72; pitch++) {
      const { name, pitch: recorded } = nearest(bird, pitch)
      expect(Math.abs(recorded - pitch), `${bird} ${pitch}`).toBeLessThanOrEqual(2)
      for (const other of Object.values(recordings[bird])) {
        expect(Math.abs(recorded - pitch)).toBeLessThanOrEqual(Math.abs(other - pitch))
      }
      expect(names).toContain(name)
    }
  }
  const letters = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }
  for (const instrument of Object.keys(recordings) as Instrument[]) {
    for (const [note, pitch] of Object.entries(recordings[instrument])) {
      expect(letters[note[0] as 'c'] - (note.length > 2 ? 1 : 0) + 12 * (Number(note.at(-1)) + 1)).toBe(pitch)
      expect(Math.abs(cents(recording(`${instrument}-${note}`).subarray(0, 14400), pitch)), instrument + note).toBeLessThan(5)
    }
  }
})

it('sings five real notes, each at every length', () => {
  expect(new Set(takes.map(take => `${noteOf(take).name} ${callLength(take)}`)).size).toBe(25)
  expect(Object.fromEntries(takes.map(take => [noteOf(take).name, pitchOf(take)]))).toEqual({ D: 62, E: 64, G: 67, A: 69, C: 72 })
})

it('uses the K-weighting filters that ITU-R BS.1770 lists for 48 kHz', () => {
  const listed = [
    [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, .73248077421585],
    [1, -2, 1, -1.99004745483398, .99007225036621],
  ]
  weighting(48000).forEach((filter, i) => filter.forEach((value, j) => expect(value).toBeCloseTo(listed[i]![j]!, 6)))
})

it('matches the pitch, length and loudness of all four birds in all 60 takes, with no delay, jump or hard end', () => {
  for (const take of takes) {
    const calls = birds.map(bird => taken(bird, take))
    const pitches = calls.map(call => cents(call, pitchOf(take)))
    const levels = calls.map(loudness)
    expect(Math.max(...pitches) - Math.min(...pitches), `take ${take}: ${pitches}`).toBeLessThan(15)
    expect(Math.max(...pitches.map(Math.abs)), `take ${take}: ${pitches}`).toBeLessThan(15)
    expect(Math.max(...levels) - Math.min(...levels), `take ${take}: ${levels}`).toBeLessThan(1)
    for (const call of calls) {
      expect(call.length).toBe(24 * callLength(take))
      expect(call.findIndex(value => Math.abs(value) > 400 / 32768)).toBeLessThan(.015 * rate)
      expect(peak(call)).toBeLessThan(.9)
      // The fade leaves under a fifth of the level in the last 5 ms.
      expect(peak(call.subarray(-120))).toBeLessThan(.2 * peak(call))
      expect(Math.abs(call.at(-1)!)).toBeLessThan(.001)
    }
  }
})

it('has no sudden jump in a recording or a take', () => {
  // The check itself sees a jump in the middle of every instrument.
  for (const bird of birds) {
    expect(jump(taken(bird, 0).map((value, i) => i < 6000 ? value : value + .5)), bird).toBeGreaterThan(1.6)
  }
  const kept = ['preview', 'step', 'click']
  for (const name of names.filter(name => !kept.includes(name))) {
    const data = recording(name)
    expect(jump(data), name).toBeLessThan(1.6)
    for (const edge of [data[0]!, data.at(-1)!]) expect(Math.abs(edge), name).toBeLessThan(.005)
  }
  // Takes from 25 on repeat the notes and lengths of the first 25.
  for (const bird of birds) for (const take of takes.slice(0, 25)) expect(jump(taken(bird, take)), `${bird} ${take}`).toBeLessThan(1.6)
  for (const call of [sung('flute', 72, callLength()), sung('cello', 55, callLength())]) expect(jump(call)).toBeLessThan(1.6)
})

it('keeps each step 1 pair further apart in brightness than the step 3 pair', () => {
  for (const take of takes.slice(0, 25)) {
    const [flute, clarinet, violin, trumpet] = birds.map(bird => brightness(taken(bird, take))) as [number, number, number, number]
    for (const other of [violin, trumpet]) {
      expect(Math.abs(other - flute), `take ${take}`).toBeGreaterThan(Math.abs(clarinet - flute))
    }
  }
})

afterEach(() => vi.unstubAllGlobals())

// Records the buffer sources that GardenAudio starts.
async function player() {
  const started: AudioBufferSourceNode[] = []
  // Every gain change as [value, time in seconds].
  const changes: [number, number][] = []
  const param = () => ({
    value: 0, cancelScheduledValues() {},
    setValueAtTime(value: number, at: number) {
      changes.push([value, at])
      return this
    },
    linearRampToValueAtTime(value: number, at: number) {
      changes.push([value, at])
      return this
    },
  })
  const node = () => ({ context: { currentTime: 0 }, gain: param(), connect: (next: unknown) => next })
  const buffer = (data: Float32Array) => ({
    duration: data.length / 24000, sampleRate: 24000, length: data.length,
    getChannelData: () => data, copyToChannel: (from: Float32Array) => data.set(from),
  })
  let now = 0
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('AudioContext', class {
    state = 'running'
    destination = {}
    get currentTime() { return now += .03 }
    resume() {}
    addEventListener() {}
    createGain = node
    createWaveShaper = node
    createBuffer = (_channels: number, length: number) => buffer(new Float32Array(length))
    decodeAudioData = (data: Float32Array) => buffer(data)
    createBufferSource() {
      const source = { ...node(), loop: false, playbackRate: { value: 1 }, start() {}, stop() {} }
      started.push(source as unknown as AudioBufferSourceNode)
      return source
    }
  })
  vi.stubGlobal('fetch', async (url: string) => ({
    ok: true,
    arrayBuffer: async () => recording(url.split('/').at(-1)!.slice(0, -4)).slice(),
  }))
  const audio = new GardenAudio(() => {})
  await audio.activate()
  audio.synchronize()
  return (sound: Sound, sustain: number) => {
    changes.length = 0
    audio.sound({ sound, at: 0, sustain })
    return { source: started.at(-1)!, changes: [...changes] }
  }
}

it('ends a call that is shortened to 250 ms in a soft fade, and leaves a whole one alone', async () => {
  const play = await player()
  for (const voice of birds) {
    for (const take of takes.slice(0, 5)) {
      const short = play({ voice, take }, 250)
      expect(short.source.loop).toBe(false)
      expect(short.changes.slice(-2)).toEqual([[1, .175], [0, .25]])
      expect(short.changes.slice(0, 2)).toEqual([[0, 0], [1, .001]])
      const ms = callLength(take)
      expect(play({ voice, take }, ms).changes.at(-2)![1]).toBeCloseTo(ms / 1000 - .008)
    }
  }
})

it.each([...birds, 'concert flute', 'concert cello'] as const)('slows a %s to twice the length at the same pitch, without a jump', async voice => {
  const play = await player()
  const concert = voice === 'concert flute' || voice === 'concert cello'
  for (const take of concert ? [0] : takes.slice(0, 25)) {
    const length = concert ? callLength() : callLength(take)
    const { source, changes } = play(concert ? voice : { voice, take }, 2 * length)
    expect(changes.at(-1)).toEqual([0, 2 * length / 1000])
    const data = source.buffer!.getChannelData(0)
    const start = Math.round(source.loopStart * rate)
    const end = Math.round(source.loopEnd * rate)
    expect(source.loop).toBe(true)
    expect(source.playbackRate.value).toBe(1)
    expect(end - start).toBeGreaterThan(.14 * rate)
    expect(Math.abs(data[start]! - data[end - 1]!)).toBeLessThanOrEqual(steps(data).sort((a, b) => a - b)[data.length >> 1]!)
    // The section holds whole periods, so the wave runs on in the same direction.
    let same = 0
    let ending = 0
    let starting = 0
    for (let i = -48; i < 48; i++) {
      same += data[end + i]! * data[start + i]!
      ending += data[end + i]! ** 2
      starting += data[start + i]! ** 2
    }
    expect(same / Math.sqrt(ending * starting), `take ${take}`).toBeGreaterThan(.75)
    // What the player hears: the start, then the section again and again.
    const heard = Float32Array.from({ length: 2 * data.length }, (_, i) => data[i < end ? i : start + (i - start) % (end - start)]!)
    expect(jump(heard), `take ${take}`).toBeLessThan(1.6)
    const pitch = voice === 'concert flute' ? 72 : voice === 'concert cello' ? 55 : pitchOf(take)
    expect(Math.abs(cents(heard, pitch)), `take ${take}`).toBeLessThan(15)
  }
})
