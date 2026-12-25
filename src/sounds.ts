// Each recording by its note, as a MIDI number: C4 is 60. The file name is the voice and the note.
export const recordings = {
  flute: { c4: 60, e4: 64, a4: 69, c5: 72 },
  clarinet: { d4: 62, f4: 65, bb4: 70 },
  violin: { c4: 60, e4: 64, g4: 67, a4: 69, c5: 72 },
  trumpet: { c4: 60, eb4: 63, g4: 67, bb4: 70 },
  cello: { a3: 57 },
} as const
export type Instrument = keyof typeof recordings
export type Voice = Exclude<Instrument, 'cello'> | 'maraca'
const effects = ['preview', 'step', 'knock', 'click', 'maraca'] as const
type Effect = typeof effects[number]
type Concert = 'concert flute' | 'concert cello'
export type Sound = Effect | Concert | { voice: Voice, take: number }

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

// Between two equally near recordings it takes the higher one.
export function nearest(instrument: Instrument, pitch: number) {
  return files.filter(file => file.instrument === instrument)
    .reduce((best, file) => Math.abs(file.pitch - pitch) <= Math.abs(best.pitch - pitch) ? file : best)
}

interface Recording { data: Float32Array, rate: number }

// Edits the nearest recording to a pitch and length. Every instrument gets the same edits
// and level, and the playback rate of the audio clock never changes.
export function sing(read: (name: string) => Recording, instrument: Instrument, pitch: number, ms: number) {
  const { name, pitch: recorded } = nearest(instrument, pitch)
  const { data, rate } = read(name)
  return retuned(data, rate, 2 ** ((pitch - recorded) / 12), ms)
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

function loudness(data: Float32Array, rate: number) {
  let heard: ArrayLike<number> = data
  for (const [b0, b1, b2, a1, a2] of weighting(rate)) {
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

function retuned(source: Float32Array, rate: number, ratio: number, ms: number) {
  const length = Math.round(rate * ms / 1000)
  const data = new Float32Array(length)
  for (let i = 0; i < length; i++) {
    const low = Math.floor(i * ratio)
    const fraction = i * ratio - low
    const sample = (source[low] ?? 0) * (1 - fraction) + (source[low + 1] ?? 0) * fraction
    // The recording brings its own attack. Only the end fades.
    data[i] = sample * Math.min(1, (length - i - 1) / (.04 * rate))
  }
  const gain = .14 / loudness(data, rate)
  for (let i = 0; i < length; i++) data[i] = data[i]! * gain
  return data
}

// Samples to repeat for a longer call, about 200 to 400 ms. The end leads into the
// start: the wave around both matches, and the step across the join is small.
export function sustainLoop(data: Float32Array, rate: number) {
  const width = Math.round(.002 * rate)
  const hop = Math.max(1, Math.round(rate / 12000))
  const from = Math.round(.2 * rate)
  let best = { start: from, end: Math.round(.4 * rate) }
  let least = Infinity
  // The lowest call, G3, repeats every 5.1 ms, so each phase of its wave is tried as a start.
  for (let start = from; start < from + .0055 * rate; start++) {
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

export async function loadSounds(context: AudioContext) {
  const buffers = new Map<string, AudioBuffer>()
  await Promise.all(names.map(async name => {
    const response = await fetch(`${import.meta.env.BASE_URL}audio/${name}.wav`)
    if (!response.ok) throw new Error(`Missing sound: ${name}`)
    buffers.set(name, await context.decodeAudioData(await response.arrayBuffer()))
  }))
  function build(instrument: Instrument, pitch: number, ms: number) {
    let rate = 0
    const data = sing(name => {
      const recording = buffers.get(name)!
      rate = recording.sampleRate
      return { data: recording.getChannelData(0), rate }
    }, instrument, pitch, ms)
    const buffer = context.createBuffer(1, data.length, rate)
    buffer.copyToChannel(data, 0)
    return buffer
  }
  for (const [name, [instrument, pitch]] of Object.entries(concert)) buffers.set(name, build(instrument, pitch, callLength()))
  const edited = new Map<Voice, AudioBuffer>()
  let current: number | undefined
  return {
    get(sound: Sound) {
      if (typeof sound === 'string') return buffers.get(sound)!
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
