import { readFileSync } from 'node:fs'
import { expect } from 'vitest'
import { callLength, pitchOf, sing, type Instrument } from '../src/sounds'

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

export const sung = (instrument: Instrument, pitch: number, ms: number) =>
  sing(name => ({ data: recording(name), rate }), instrument, pitch, ms)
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
