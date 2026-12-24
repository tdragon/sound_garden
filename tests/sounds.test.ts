import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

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
