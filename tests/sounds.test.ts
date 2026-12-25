import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { GardenAudio } from '../src/audio'
import { birdSamples, callLength, faintShare, husky, noteOf, type Sound } from '../src/sounds'

function recording(name: string) {
  const wav = readFileSync(new URL(`../public/audio/${name}.wav`, import.meta.url))
  expect(wav.toString('ascii', 8, 16)).toBe('WAVEfmt ')
  expect(wav.readUInt16LE(20)).toBe(1) // PCM
  expect(wav.readUInt16LE(22)).toBe(1) // mono
  expect(wav.readUInt32LE(24)).toBe(24000)
  expect(wav.readUInt16LE(34)).toBe(16)
  expect(wav.toString('ascii', 36, 40)).toBe('data')
  const samples = new Int16Array(wav.buffer, wav.byteOffset + 44, wav.readUInt32LE(40) / 2)
  const rms = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length)
  return { samples, rms }
}

// The second harmonic can be louder than the fundamental. Find the strongest
// repeating period across both candidate octaves, then interpolate its peak.
function fundamental(samples: Int16Array) {
  const correlation = (lag: number) => {
    let sum = 0
    for (let i = lag; i < samples.length; i++) sum += samples[i]! * samples[i - lag]!
    return sum
  }
  let period = 0
  let best = 0
  for (let lag = 30; lag <= 120; lag++) {
    const score = correlation(lag)
    if (score > best) {
      best = score
      period = lag
    }
  }
  const left = correlation(period - 1)
  const right = correlation(period + 1)
  return 24000 / (period + .5 * (right - left) / (2 * best - left - right))
}

function amplitude(samples: Int16Array, hz: number) {
  let real = 0
  let imaginary = 0
  samples.forEach((value, i) => {
    const angle = 2 * Math.PI * hz * i / 24000
    real += value * Math.cos(angle)
    imaginary += value * Math.sin(angle)
  })
  return Math.hypot(real, imaginary)
}
const takes = Array.from({ length: 60 }, (_, take) => take)

it('matches the whistle pitch, duration and RMS without a strong lower octave', () => {
  const whistle = recording('whistle')
  const buzz = recording('buzz')
  const pitch = fundamental(whistle.samples)
  expect(pitch).toBeCloseTo(523, 0)
  expect(fundamental(buzz.samples)).toBeCloseTo(pitch, 0)
  const tone = amplitude(buzz.samples, pitch)
  expect(amplitude(buzz.samples, pitch / 2)).toBeLessThan(.05 * tone)
  // Keep the buzz's strong upper harmonics distinct from the pure whistle.
  expect(amplitude(buzz.samples, pitch * 3)).toBeGreaterThan(.05 * tone)
  expect(buzz.samples.length).toBe(whistle.samples.length)
  expect(Math.abs(20 * Math.log10(buzz.rms / whistle.rms))).toBeLessThan(.5)
})

it('makes the fainter husky voice closer to the whistle at the same pitch, length and level', () => {
  const [whistle, buzz] = ['whistle', 'buzz'].map(name =>
    Float32Array.from(recording(name).samples, value => value / 32768)) as [Float32Array, Float32Array]
  const rms = (data: Float32Array) => Math.sqrt(data.reduce((sum, value) => sum + value * value, 0) / data.length)
  for (const take of takes) {
    const [clear, strong, faint] = [whistle, husky(whistle, buzz), husky(whistle, buzz, faintShare)]
      .map(data => birdSamples(data, 24000, take)) as [Float32Array, Float32Array, Float32Array]
    const apart = (data: Float32Array) => rms(data.map((value, i) => value - clear[i]!))
    expect(apart(faint)).toBeLessThan(.75 * apart(strong))
    expect(apart(faint)).toBeGreaterThan(.02 * rms(clear))
    const pitch = (data: Float32Array) => fundamental(Int16Array.from(data, value => value * 32767))
    for (const data of [strong, faint]) {
      expect(data.length).toBe(clear.length)
      expect(rms(data)).toBeCloseTo(rms(clear), 4)
      expect(pitch(data) / pitch(clear)).toBeCloseTo(1, 2)
    }
  }
})

it('sings five real notes, each at every length and with the same pitch, length and level in every voice', () => {
  const hertz = { D: 293.66, E: 329.63, G: 392, A: 440, C: 523.25 }
  const pairs = takes.map(take => `${noteOf(take).name} ${callLength(take)}`)
  expect(new Set(pairs).size).toBe(25)
  expect(new Set(takes.map(take => noteOf(take).name))).toEqual(new Set(Object.keys(hertz)))
  const [whistle, flute, buzz] = ['whistle', 'flute', 'buzz'].map(name =>
    Float32Array.from(recording(name).samples, value => value / 32768)) as [Float32Array, Float32Array, Float32Array]
  for (const take of takes.slice(0, 25)) {
    for (const voice of [whistle, flute, buzz, husky(whistle, buzz), husky(whistle, buzz, faintShare)]) {
      const data = birdSamples(voice, 24000, take)
      expect(Math.abs(fundamental(Int16Array.from(data, value => value * 32767)) / hertz[noteOf(take).name] - 1)).toBeLessThan(.01)
      expect(data.length).toBe(24 * callLength(take))
      expect(Math.sqrt(data.reduce((sum, value) => sum + value * value, 0) / data.length)).toBeCloseTo(.14, 4)
    }
  }
})

const steps = (data: Float32Array) => Array.from(data.subarray(1), (value, i) => Math.abs(value - data[i]!))
const usual = (data: Float32Array) => steps(data).sort((a, b) => a - b)[data.length >> 1]!

it('has no sudden jump in the flute or its edited takes', () => {
  const flute = Float32Array.from(recording('flute').samples, value => value / 32768)
  // The largest step of a pure tone is 1.4 times its median step.
  const jump = (data: Float32Array) => Math.max(...steps(data)) / usual(data)
  expect(jump(flute)).toBeLessThan(3)
  for (const take of takes) expect(jump(birdSamples(flute, 24000, take))).toBeLessThan(3)
})

afterEach(() => vi.unstubAllGlobals())

// Records the buffer sources that GardenAudio starts.
async function player() {
  const started: AudioBufferSourceNode[] = []
  const param = () => ({ value: 0, setValueAtTime() { return this }, linearRampToValueAtTime() { return this }, cancelScheduledValues() {} })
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
    arrayBuffer: async () => Float32Array.from(recording(url.split('/').at(-1)!.slice(0, -4)).samples, value => value / 32768),
  }))
  const audio = new GardenAudio(() => {})
  await audio.activate()
  audio.synchronize()
  return (sound: Sound) => {
    audio.sound({ sound, at: 0, sustain: 1200 })
    return started.at(-1)!
  }
}

it.each(['whistle', 'flute', 'buzz', 'husky', 'faint husky', 'low buzz'] as const)('repeats the middle of a slowed %s without a jump', async voice => {
  const play = await player()
  for (const sound of [voice, ...(voice === 'low buzz' ? [] : takes.map(take => ({ voice, take })))]) {
    const source = play(sound)
    const data = source.buffer!.getChannelData(0)
    const start = Math.round(source.loopStart * 24000)
    const end = Math.round(source.loopEnd * 24000)
    expect(source.loop).toBe(true)
    expect(source.playbackRate.value).toBe(1)
    expect(end - start).toBeGreaterThan(.14 * 24000)
    expect(Math.abs(data[start]! - data[end - 1]!)).toBeLessThanOrEqual(usual(data))
    // The section holds whole periods, so the wave runs on in the same direction.
    let same = 0
    let ending = 0
    let starting = 0
    for (let i = -48; i < 48; i++) {
      same += data[end + i]! * data[start + i]!
      ending += data[end + i]! ** 2
      starting += data[start + i]! ** 2
    }
    expect(same / Math.sqrt(ending * starting)).toBeGreaterThan(.75)
  }
})
