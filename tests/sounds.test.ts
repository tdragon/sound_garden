import { readdirSync, readFileSync, statSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { callLength, names, nearest, noteOf, pitchOf, recordings, weighting, type Instrument } from '../src/sounds'
import { birds, cents, joins, jump, peak, player, rate, recording, spectrum, sung, taken, takes } from './recordings'

const folder = new URL('../public/audio/', import.meta.url)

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

// Power-weighted mean frequency up to 8 kHz.
// The 50 Hz lines of tests/mixer.test.ts fall between the harmonics of a steady note.
function brightness(data: Float32Array) {
  let [sum, power] = [0, 0]
  for (const { hz, energy } of spectrum(data)) {
    if (hz > 8000) break
    sum += hz * energy
    power += energy
  }
  return sum / power
}

it('ships exactly the listed files, under 1.5 MB, each with source, licence and edits', () => {
  const files = readdirSync(folder).filter(name => name.endsWith('.wav')).sort()
  expect(names.map(name => name + '.wav').sort()).toEqual(files)
  expect(files.reduce((sum, name) => sum + statSync(new URL(name, folder)).size, 0)).toBeLessThan(1_500_000)
  const cellos = files.filter(name => name.startsWith('cello-') && name !== 'cello-a3.wav')
  expect(cellos.reduce((sum, name) => sum + statSync(new URL(name, folder)).size, 0)).toBeLessThanOrEqual(200_000)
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
}, 30_000)

it('keeps each step 1 pair further apart in brightness than the step 3 pair', () => {
  for (const take of takes.slice(0, 25)) {
    const [flute, clarinet, violin, trumpet] = birds.map(bird => brightness(taken(bird, take))) as [number, number, number, number]
    for (const other of [violin, trumpet]) {
      expect(Math.abs(other - flute), `take ${take}`).toBeGreaterThan(Math.abs(clarinet - flute))
    }
  }
})

afterEach(() => vi.unstubAllGlobals())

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
    const pitch = voice === 'concert flute' ? 72 : voice === 'concert cello' ? 55 : pitchOf(take)
    joins(play(concert ? voice : { voice, take }, 2 * length), length, pitch, `take ${take}`)
  }
})
