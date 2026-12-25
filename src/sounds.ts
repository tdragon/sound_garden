export const names = ['preview', 'whistle', 'buzz', 'rattle', 'flute', 'step', 'knock', 'click'] as const
export type Voice = 'whistle' | 'buzz' | 'rattle' | 'flute' | 'husky' | 'faint husky'
type Sample = typeof names[number]
export type Sound = Sample | Voice | 'low buzz' | { voice: Voice, take: number }

export function callLength(take = 0) { return 600 - 25 * (take % 5) }

// Semitones from the recorded C5. Neighbours in this order are at least 3 semitones apart.
const notes = [
  { name: 'D', semitones: -10 }, { name: 'G', semitones: -5 }, { name: 'E', semitones: -8 },
  { name: 'A', semitones: -3 }, { name: 'C', semitones: 0 },
] as const

// Moves on one more note every five takes, so 25 takes hold every pair of note and length.
export function noteOf(take: number) { return notes[(take + Math.floor(take / 5)) % 5]! }

// Edit the same way on both sides of a comparison. The take changes the
// recording's pitch and length, never the playback rate of the audio clock.
export function birdSamples(source: Float32Array, rate: number, take: number) {
  return retuned(source, rate, 2 ** (noteOf(take).semitones / 12), callLength(take))
}

// The concert buzz sits a fourth below the whistle.
export function lowBuzz(source: Float32Array, rate: number) {
  return retuned(source, rate, 2 ** (-5 / 12), callLength())
}

// A whistle with a little of the buzz's overtones, for telling two similar voices apart.
export function husky(whistle: Float32Array, buzz: Float32Array, share = .4) {
  return Float32Array.from(whistle, (sample, i) => (1 - share) * sample + share * buzz[i]!)
}
export const faintShare = .2

function retuned(source: Float32Array, rate: number, ratio: number, ms: number) {
  const length = Math.round(rate * ms / 1000)
  const data = new Float32Array(length)
  const read = (index: number) => {
    const low = Math.floor(index)
    const fraction = index - low
    return (source[low] ?? 0) * (1 - fraction) + (source[low + 1] ?? 0) * fraction
  }
  let energy = 0
  for (let i = 0; i < length; i++) {
    const sample = read(i * ratio) * Math.min(1, i / (.005 * rate), (length - i - 1) / (.04 * rate))
    data[i] = sample
    energy += sample * sample
  }
  const gain = .14 / Math.sqrt(energy / length)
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
  // The lowest call, D4, repeats every 3.4 ms, so each phase of its wave is tried as a start.
  for (let start = from; start < from + .0035 * rate; start++) {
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
  const buffers = new Map<Sample | Voice | 'low buzz', AudioBuffer>()
  await Promise.all(names.map(async name => {
    const response = await fetch(`${import.meta.env.BASE_URL}audio/${name}.wav`)
    if (!response.ok) throw new Error(`Missing sound: ${name}`)
    buffers.set(name, await context.decodeAudioData(await response.arrayBuffer()))
  }))
  function build(data: Float32Array<ArrayBuffer>, rate: number) {
    const buffer = context.createBuffer(1, data.length, rate)
    buffer.copyToChannel(data, 0)
    return buffer
  }
  const buzz = buffers.get('buzz')!
  buffers.set('low buzz', build(lowBuzz(buzz.getChannelData(0), buzz.sampleRate), buzz.sampleRate))
  const whistle = buffers.get('whistle')!.getChannelData(0)
  buffers.set('husky', build(husky(whistle, buzz.getChannelData(0)), buzz.sampleRate))
  buffers.set('faint husky', build(husky(whistle, buzz.getChannelData(0), faintShare), buzz.sampleRate))
  const edited = new Map<Voice, AudioBuffer>()
  let current: number | undefined
  return {
    get(sound: Sound) {
      if (typeof sound === 'string') return buffers.get(sound)!
      const { voice, take } = sound
      if (current !== take) {
        edited.clear()
        current = take
      }
      const cached = edited.get(voice)
      if (cached) return cached
      const source = buffers.get(voice)!
      const buffer = build(birdSamples(source.getChannelData(0), source.sampleRate, take), source.sampleRate)
      edited.set(voice, buffer)
      return buffer
    },
  }
}
