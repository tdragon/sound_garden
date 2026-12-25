import { readFileSync } from 'node:fs'
import { expect, vi } from 'vitest'
import { GardenAudio } from '../src/audio'
import { callLength, pitchOf, sing, type Instrument, type Sound } from '../src/sounds'

export const rate = 24000
export const birds = ['flute', 'clarinet', 'violin', 'trumpet'] as const
export const takes = Array.from({ length: 60 }, (_, take) => take)
export const hertz = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12)

const cache = new Map<string, Float32Array>()
export function recording(name: string) {
  let data = cache.get(name)
  if (!data) {
    const wav = readFileSync(new URL(`../public/audio/${name}.wav`, import.meta.url))
    expect(wav.toString('ascii', 8, 16)).toBe('WAVEfmt ')
    expect(wav.readUInt16LE(20)).toBe(1) // PCM
    expect(wav.readUInt16LE(22)).toBe(1) // mono
    expect(wav.readUInt32LE(24)).toBe(rate)
    expect(wav.readUInt16LE(34)).toBe(16)
    expect(wav.toString('ascii', 36, 40)).toBe('data')
    data = Float32Array.from(new Int16Array(wav.buffer, wav.byteOffset + 44, wav.readUInt32LE(40) / 2), value => value / 32768)
    cache.set(name, data)
  }
  return data
}

export const sung = (instrument: Instrument, pitch: number, ms: number, even = false) =>
  sing(name => ({ data: recording(name), rate }), instrument, pitch, ms, even)
export const taken = (instrument: Instrument, take: number) => sung(instrument, pitchOf(take), callLength(take))

export const peak = (data: Float32Array) => data.reduce((most, value) => Math.max(most, Math.abs(value)), 0)
export const steps = (data: Float32Array) => Array.from(data.subarray(1), (value, i) => Math.abs(value - data[i]!))

// Every step between two samples against the largest one from 1 to 12 ms around it. The wave
// repeats within that time, so a natural sound has equally large steps there and a click does not.
export function jump(data: Float32Array) {
  const all = steps(data)
  const floor = .05 * Math.max(...all)
  let worst = 0
  all.forEach((step, i) => {
    if (step < floor || step < worst * floor) return
    let near = floor
    for (let away = .001 * rate; away <= .012 * rate; away++) near = Math.max(near, all[i - away] ?? 0, all[i + away] ?? 0)
    worst = Math.max(worst, step / near)
  })
  return worst
}

// The first lag that repeats nearly as well as the best one, so an octave below never wins.
function fundamental(data: Float32Array) {
  const correlation = (lag: number) => {
    let sum = 0
    for (let i = lag; i < data.length; i++) sum += data[i]! * data[i - lag]!
    return sum / (data.length - lag)
  }
  // 160 to 16 samples are 150 to 1500 Hz. The first one is never picked, so D6 at 20.4 samples is well inside.
  const scores = Array.from({ length: 145 }, (_, i) => correlation(16 + i))
  const best = Math.max(...scores)
  const first = scores.findIndex((score, i) => i > 0 && score > .9 * best && score >= scores[i - 1]! && score >= scores[i + 1]!)
  const [left, top, right] = [scores[first - 1]!, scores[first]!, scores[first + 1]!]
  return rate / (16 + first + .5 * (right - left) / (2 * top - left - right))
}
export const cents = (data: Float32Array, pitch: number) => 1200 * Math.log2(fundamental(data) / hertz(pitch))

// Energy at each frequency above 0, from a Fourier transform with 1.5 Hz between lines.
export function spectrum(data: Float32Array) {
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
  return Array.from({ length: size / 2 - 1 }, (_, i) => ({ hz: (i + 1) * rate / size, energy: real[i + 1]! ** 2 + imaginary[i + 1]! ** 2 }))
}

// The A curve of IEC 61672 on the energy of each frequency, in dB.
export function level(data: Float32Array) {
  const weigh = (hz: number) => {
    const f = hz * hz
    return 12194 ** 2 * f * f / ((f + 20.6 ** 2) * Math.sqrt((f + 107.7 ** 2) * (f + 737.9 ** 2)) * (f + 12194 ** 2))
  }
  return 10 * Math.log10(spectrum(data).reduce((sum, { hz, energy }) => sum + energy * weigh(hz) ** 2, 0))
}

// Records the buffer sources that GardenAudio starts.
export async function player() {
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

// The slowed sound lasts twice the length, and its repeated section joins without a jump.
export function joins({ source, changes }: ReturnType<Awaited<ReturnType<typeof player>>>, length: number, pitch: number, name: string) {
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
  expect(same / Math.sqrt(ending * starting), name).toBeGreaterThan(.75)
  // What the player hears: the start, then the section again and again.
  const heard = Float32Array.from({ length: 2 * data.length }, (_, i) => data[i < end ? i : start + (i - start) % (end - start)]!)
  expect(jump(heard), name).toBeLessThan(1.6)
  expect(Math.abs(cents(heard, pitch)), name).toBeLessThan(15)
}
