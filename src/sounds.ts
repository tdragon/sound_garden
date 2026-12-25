// Each recording by its note, as a MIDI number: C4 is 60. The file name is the voice and the note.
export const recordings = {
  flute: { c4: 60, e4: 64, a4: 69, c5: 72, e5: 76, a5: 81, c6: 84 },
  clarinet: { d4: 62, f4: 65, bb4: 70, d5: 74, f5: 77, bb5: 82, d6: 86 },
  violin: { c4: 60, e4: 64, g4: 67, a4: 69, c5: 72, e5: 76, g5: 79, a5: 81, c6: 84 },
  trumpet: { c4: 60, eb4: 63, g4: 67, bb4: 70, d5: 74, f5: 77, a5: 81, c6: 84 },
  // A3 stands last, so the G3 of the concert keeps it.
  cello: { d3: 50, f3: 53, a3: 57 },
} as const
export type Instrument = keyof typeof recordings
export type Voice = Exclude<Instrument, 'cello'> | 'maraca'
const effects = ['preview', 'step', 'knock', 'click', 'maraca'] as const
type Effect = typeof effects[number]
type Concert = 'concert flute' | 'concert cello'
// A generated tone: sine waves with these pitches in Hz and levels.
export interface Waves { voice: 'generated', waves: readonly { hz: number, gain: number }[], ms: number }
export type Sound = Effect | Concert | { voice: Voice, take: number } | Note | Waves

const files = (Object.keys(recordings) as Instrument[]).flatMap(instrument =>
  Object.entries(recordings[instrument]).map(([note, pitch]) => ({ name: `${instrument}-${note}`, instrument, pitch })))
export const names: readonly string[] = [...effects, ...files.map(file => file.name)]

export function callLength(take = 0) { return 600 - 25 * (take % 5) }

// Semitones from C5. Neighbours in this order are at least 3 semitones apart.
const notes = [
  { name: 'D', semitones: -10 }, { name: 'G', semitones: -5 }, { name: 'E', semitones: -8 },
  { name: 'A', semitones: -3 }, { name: 'C', semitones: 0 },
] as const

// Moves on one more note every five takes, so 25 takes hold every pair of note and length.
export function noteOf(take: number) { return notes[(take + Math.floor(take / 5)) % 5]! }

export const pitchOf = (take: number) => 72 + noteOf(take).semitones

// The notes of the pitch games. Their voices leave out the maraca, which has no pitch.
export const pitches = [60, 62, 64, 67, 69, 72] as const
export type Pitch = typeof pitches[number]
export const pitchNames: Record<Pitch, string> = { 60: 'low C', 62: 'D', 64: 'E', 67: 'G', 69: 'A', 72: 'high C' }
export const singers = ['flute', 'violin', 'trumpet'] as const
export type Singer = typeof singers[number]
// The instruments of the piano keys, on every note from C4 to C♯6.
export const players = ['flute', 'clarinet', 'violin', 'trumpet'] as const
export type Player = typeof players[number]
// `beside` is the pitch of the other note when two sound as a pair, or of both others in a chord of three.
// The cello plays the bass of the tune games.
export interface Note { voice: Player | 'cello', pitch: number, beside?: number | readonly number[] }

// Between two equally near recordings it takes the higher one. Notes up to C5 keep to the
// recordings up to C5, so the new D5 does not take C5 from the Bb4 of the clarinet and trumpet.
// In the same way the D6 of the clarinet only serves notes above C6.
export function nearest(instrument: Instrument, pitch: number) {
  return files.filter(file => file.instrument === instrument && [72, 84].every(top => pitch > top || file.pitch <= top))
    .reduce((best, file) => Math.abs(file.pitch - pitch) <= Math.abs(best.pitch - pitch) ? file : best)
}

interface Recording { data: Float32Array, rate: number }

// Edits the nearest recording to a pitch and length. Every instrument gets the same edits
// and level, and the playback rate of the audio clock never changes. In a pitch game one voice
// sings low and high notes. There the level is A-weighted, as the ear hears low notes weaker.
export function sing(read: (name: string) => Recording, instrument: Instrument, pitch: number, ms: number, even = false) {
  const { name, pitch: recorded } = nearest(instrument, pitch)
  const { data, rate } = read(name)
  return retuned(data, rate, 2 ** ((pitch - recorded) / 12), ms, even)
}

const concert = { 'concert flute': ['flute', 72], 'concert cello': ['cello', 55] } as const

// The two K-weighting filters of ITU-R BS.1770 as [b0, b1, b2, a1, a2]: a high shelf, then a
// high pass. The standard lists them for 48 kHz only. These formulas give the same filters at any rate.
export function weighting(rate: number) {
  const design = (hz: number, q: number) => {
    const k = Math.tan(Math.PI * hz / rate)
    const scale = 1 + k / q + k * k
    return { k, scale, poles: [2 * (k * k - 1) / scale, (1 - k / q + k * k) / scale] as const }
  }
  const shelf = design(1681.974450955533, .7071752369554196)
  const pass = design(38.13547087602444, .5003270373238773)
  const { k, scale } = shelf
  const [high, band] = [1.584864701130855, 1.258720930232562 / .7071752369554196 * k]
  return [
    [(high + band + k * k) / scale, 2 * (k * k - high) / scale, (high - band + k * k) / scale, ...shelf.poles],
    [1, -2, 1, ...pass.poles],
  ] as const
}

// The A curve of IEC 61672 as first-order sections in the same form: four high passes, then two
// low passes. It leaves out the constant gain, so it only compares levels.
function aWeighting(rate: number) {
  const section = (hz: number, high: boolean) => {
    const c = Math.PI * hz / rate
    const b = (high ? 1 : c) / (1 + c)
    return [b, high ? -b : b, 0, (c - 1) / (c + 1), 0] as const
  }
  return [...[20.6, 20.6, 107.7, 737.9].map(hz => section(hz, true)), ...[12194, 12194].map(hz => section(hz, false))]
}

function loudness(data: Float32Array, filters: ReturnType<typeof aWeighting> | ReturnType<typeof weighting>) {
  let heard: ArrayLike<number> = data
  for (const [b0, b1, b2, a1, a2] of filters) {
    let [x1, x2, y1, y2] = [0, 0, 0, 0]
    heard = Float64Array.from(heard, x => {
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
      ;[x2, x1, y2, y1] = [x1, x, y1, y]
      return y
    })
  }
  let energy = 0
  for (let i = 0; i < heard.length; i++) energy += heard[i]! ** 2
  return Math.sqrt(energy / heard.length)
}

function retuned(source: Float32Array, rate: number, ratio: number, ms: number, even: boolean) {
  const length = Math.round(rate * ms / 1000)
  const data = new Float32Array(length)
  for (let i = 0; i < length; i++) {
    const low = Math.floor(i * ratio)
    const fraction = i * ratio - low
    const sample = (source[low] ?? 0) * (1 - fraction) + (source[low + 1] ?? 0) * fraction
    // The recording brings its own attack. Only the end fades.
    data[i] = sample * Math.min(1, (length - i - 1) / (.04 * rate))
  }
  const gain = even ? .08 / loudness(data, aWeighting(rate)) : .14 / loudness(data, weighting(rate))
  for (let i = 0; i < length; i++) data[i] = data[i]! * gain
  return data
}

// Samples to repeat for a longer call, about 200 to 400 ms. The end leads into the
// start: the wave around both matches, and the step across the join is small.
// `span` is how far from .2 s a start is tried, in seconds.
export function sustainLoop(data: Float32Array, rate: number, span = .0055) {
  const width = Math.round(.002 * rate)
  const hop = Math.max(1, Math.round(rate / 12000))
  const from = Math.round(.2 * rate)
  let best = { start: from, end: Math.round(.4 * rate) }
  let least = Infinity
  // G3 repeats every 5.1 ms, so each phase of its wave is tried as a start.
  for (let start = from; start < from + span * rate; start++) {
    for (let end = Math.round(.35 * rate); end < .45 * rate; end++) {
      let difference = width * (data[start]! - data[end - 1]!) ** 2
      for (let i = -width; i < width && difference < least; i += hop) {
        difference += (data[end + i]! - data[start + i]!) ** 2
      }
      if (difference < least) {
        least = difference
        best = { start, end }
      }
    }
  }
  return best
}

// The shared overtones of notes add up or cancel out. This factor on all notes of a pair or a chord
// evens that, so each one is as loud as the same number of notes without shared overtones.
export function balance(one: Float32Array, two: Float32Array, rate: number, three?: Float32Array) {
  return Math.sqrt(three ? 3 : 2) * .08 / loudness(one.map((value, i) => value + two[i]! + (three?.[i] ?? 0)), aWeighting(rate))
}

export function generate({ waves, ms }: Waves, rate: number) {
  const length = Math.round(rate * ms / 1000)
  const edge = .02 * rate
  return Float32Array.from({ length }, (_, i) => Math.min(1, i / edge, (length - 1 - i) / edge) *
    waves.reduce((sum, { hz, gain }) => sum + gain * Math.sin(2 * Math.PI * hz * i / rate), 0))
}

export async function loadSounds(context: AudioContext) {
  const buffers = new Map<string, AudioBuffer>()
  await Promise.all(names.map(async name => {
    const response = await fetch(`${import.meta.env.BASE_URL}audio/${name}.wav`)
    if (!response.ok) throw new Error(`Missing sound: ${name}`)
    buffers.set(name, await context.decodeAudioData(await response.arrayBuffer()))
  }))
  function build(instrument: Instrument, pitch: number, ms: number, even = false) {
    let rate = 0
    const data = sing(name => {
      const recording = buffers.get(name)!
      rate = recording.sampleRate
      return { data: recording.getChannelData(0), rate }
    }, instrument, pitch, ms, even)
    const buffer = context.createBuffer(1, data.length, rate)
    buffer.copyToChannel(data, 0)
    return buffer
  }
  for (const [name, [instrument, pitch]] of Object.entries(concert)) buffers.set(name, build(instrument, pitch, callLength()))
  const edited = new Map<Voice, AudioBuffer>()
  let current: number | undefined
  const sung = new Map<string, AudioBuffer>()
  const balances = new Map<string, number>()
  return {
    // The factor for the level of a note.
    balance(sound: Sound): number {
      if (typeof sound === 'string' || !('beside' in sound) || sound.beside === undefined) return 1
      const { voice, pitch, beside } = sound
      const pitches = [pitch, beside].flat().sort((a, b) => a - b)
      const name = [voice, ...pitches].join()
      let factor = balances.get(name)
      if (!factor) {
        const [one, two, three] = pitches.map(pitch => this.get({ voice, pitch })) as [AudioBuffer, AudioBuffer, AudioBuffer?]
        balances.set(name, factor = balance(one.getChannelData(0), two.getChannelData(0), one.sampleRate, three?.getChannelData(0)))
      }
      return factor
    },
    get(sound: Sound): AudioBuffer {
      if (typeof sound === 'string') return buffers.get(sound)!
      if ('waves' in sound) {
        const data = generate(sound, context.sampleRate)
        const buffer = context.createBuffer(1, data.length, context.sampleRate)
        buffer.copyToChannel(data, 0)
        return buffer
      }
      if ('pitch' in sound) {
        const { voice, pitch } = sound
        let note = sung.get(voice + pitch)
        // The A curve would lift the low bass far above the melody.
        if (!note) sung.set(voice + pitch, note = build(voice, pitch, callLength(), voice !== 'cello'))
        return note
      }
      const { voice, take } = sound
      if (voice === 'maraca') return buffers.get(voice)!
      if (current !== take) {
        edited.clear()
        current = take
      }
      let buffer = edited.get(voice)
      if (!buffer) edited.set(voice, buffer = build(voice, pitchOf(take), callLength(take)))
      return buffer
    },
  }
}
