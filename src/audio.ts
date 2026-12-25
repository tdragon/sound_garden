import { loadSounds, sustainLoop, type Note, type Sound } from './sounds'
import { ClockWatch, readClock } from './timing'

export interface Cue {
  at: number
  sound?: Sound
  gain?: number
  sustain?: number
  draw?: () => void
  part?: string
  // Called with its audio time as this cue enters the 100 ms lookahead. Returns cues relative to it.
  plan?: (at: number) => Cue[]
}

export function timeline(cues: readonly Cue[], start: number, slow: boolean): Cue[] {
  const scale = slow ? 2 : 1
  return cues.map(cue => {
    const { plan } = cue
    return {
      ...cue, at: start + cue.at * scale,
      sustain: cue.sustain === undefined ? undefined : cue.sustain * scale,
      plan: plan && ((at: number) => timeline(plan(at), at, slow)),
    }
  }).sort((a, b) => a.at - b.at)
}

export class Schedule {
  private next = 0
  private visual = 0
  constructor(private events: Cue[]) {}

  enqueue(now: number, play: (cue: Cue) => void) {
    while (this.next < this.events.length && this.events[this.next]!.at <= now + 100) {
      const cue = this.events[this.next++]!
      if (cue.sound) play(cue)
      if (cue.plan) this.events.splice(this.next, 0, ...cue.plan(cue.at))
    }
  }

  draw(now: number) {
    // A late scheduler may still add the next bar.
    while (this.visual < this.next && this.events[this.visual]!.at <= now) {
      this.events[this.visual++]!.draw?.()
    }
    return this.visual === this.events.length
  }

  cancel() {
    this.events = []
    this.next = this.visual = 0
  }
}

export function fade(param: AudioParam, now: number, value: number, seconds = .008) {
  const current = param.value
  param.cancelScheduledValues(now)
  // A value set at `now` can come one sample late. Until then the value from before an unfinished
  // change sounds, and that is a click. A ramp up to `now` leaves no such gap.
  param.linearRampToValueAtTime(current, now).linearRampToValueAtTime(value, now + seconds)
}

// The level of every note of the piano activities. The four loudest notes of an instrument add up
// to at most 2.13 before it, so any four keys together stay below the limit of .9.
export const keyGain = .4
// The level of both notes of a pair. The staying note and any four keys together stay below .9 too.
export const pairGain = .32
// The level of the three notes of a chord. With its factor a chord sounds as loud as a pair.
export const chordGain = .26
// The level of each steady tone.
const toneGain = .08
// How strongly the ear hears a pitch: the A curve of IEC 61672.
const weight = (hz: number) => {
  const f = hz * hz
  return 12194 ** 2 * f * f / ((f + 20.6 ** 2) * Math.sqrt((f + 107.7 ** 2) * (f + 737.9 ** 2)) * (f + 12194 ** 2))
}
// How long a released key fades.
const release = .05

export class GardenAudio {
  private context?: AudioContext
  private mix?: WaveShaperNode
  private master?: GainNode
  private buffers?: Awaited<ReturnType<typeof loadSounds>>
  private loops = new WeakMap<AudioBuffer, ReturnType<typeof sustainLoop>>()
  private sources = new Map<AudioScheduledSourceNode, GainNode>()
  private parts = new Map<string, { gain: GainNode, open: boolean }>()
  // The sounding piano keys by pitch.
  private held = new Map<number, AudioBufferSourceNode>()
  // The pitch that sounds with every key while one is held.
  private beside?: number
  // The second steady tone, and what shows the sum of both.
  private second?: { tone: OscillatorNode, envelope: GainNode }
  private scope?: AnalyserNode
  private preparing?: ReturnType<typeof setTimeout>
  private timer?: number
  private frame?: number
  private schedule?: Schedule
  private watch = new ClockWatch()
  private lastLatency = 0
  private volume = .1
  private muted = false
  private active = false

  constructor(private interrupt: (reason: 'stall' | 'latency' | 'interrupted' | 'route') => void) {}

  async activate() {
    if (!this.context) {
      const ctx = this.context = new AudioContext()
      this.master = ctx.createGain()
      this.master.gain.value = 0
      this.mix = ctx.createWaveShaper()
      // The preview reaches this ceiling. Bound even overlapping user taps before master gain.
      this.mix.curve = Float32Array.from({ length: 201 }, (_, i) => Math.max(-.9, Math.min(.9, (i - 100) / 100)))
      this.mix.connect(this.master).connect(ctx.destination)
      ctx.onstatechange = () => {
        if (ctx.state !== 'running' && this.active) this.interrupt('interrupted')
      }
      ctx.addEventListener('sinkchange', () => this.interrupt('route'))
    }
    const ctx = this.context
    await ctx.resume()
    this.buffers ??= await loadSounds(ctx)
    // A resumed device can take a moment to deliver its first render quanta.
    const first = ctx.currentTime
    const deadline = performance.now() + 1800
    while (ctx.state === 'running' && ctx.currentTime - first < .025 && performance.now() < deadline) {
      await new Promise(resolve => window.setTimeout(resolve, 10))
    }
    if (ctx.state !== 'running') throw new Error('Audio interrupted')
  }

  synchronize() {
    const latency = this.context!.outputLatency || 0
    const changed = latency > 0 && this.lastLatency > 0 && Math.abs(latency - this.lastLatency) > .055
    this.active = true
    this.watch = new ClockWatch()
    this.check()
    this.level(this.volume, this.muted)
    return changed
  }

  level(volume: number, muted: boolean) {
    this.volume = volume
    this.muted = muted
    if (this.master) fade(this.master.gain, this.master.context.currentTime, muted || !this.active ? 0 : volume)
  }

  private part(name: string) {
    let part = this.parts.get(name)
    if (!part) {
      part = { gain: this.context!.createGain(), open: true }
      part.gain.connect(this.mix!)
      this.parts.set(name, part)
    }
    return part
  }

  // Closed parts keep playing in silence, so they never lose their place.
  // A time in ms opens or closes them on that downbeat, otherwise at once.
  open(parts: Readonly<Record<string, boolean>>, at?: number) {
    for (const [name, open] of Object.entries(parts)) {
      const part = this.part(name)
      const { gain } = part.gain
      if (at === undefined) fade(gain, this.context!.currentTime, Number(open))
      else if (open !== part.open) {
        gain.setValueAtTime(Number(part.open), at / 1000 - .008).linearRampToValueAtTime(Number(open), at / 1000)
      }
      part.open = open
    }
  }

  duration(sound: Sound) { return this.buffers!.get(sound)!.duration * 1000 }

  reading() { return readClock(this.context!) }

  // The reported output delay in ms.
  get latency() { return (this.context!.outputLatency || 0) * 1000 }

  check() {
    if (!this.active) return false
    const ctx = this.context!
    if (ctx.outputLatency) this.lastLatency = ctx.outputLatency
    const problem = this.watch.check(this.reading(), (ctx.outputLatency || 0) * 1000)
    if (problem) {
      this.interrupt(problem)
      if (!this.active) return false
      this.watch = new ClockWatch()
    }
    return true
  }

  play(cues: readonly Cue[], slow = false, start = this.reading().audio + 50) {
    this.cancel()
    const events = timeline(cues, start, slow)
    const schedule = this.schedule = new Schedule(events)
    const tick = () => {
      if (!this.check()) return
      schedule.enqueue(this.reading().audio, cue => this.sound(cue))
    }
    const draw = () => {
      if (this.schedule !== schedule) return
      if (!this.check()) return
      if (schedule.draw(this.reading().audio)) {
        if (this.schedule === schedule) window.clearInterval(this.timer)
      } else this.frame = requestAnimationFrame(draw)
    }
    this.timer = window.setInterval(tick, 25)
    tick()
    this.frame = requestAnimationFrame(draw)
    return start
  }

  // The bass goes down to C3, which repeats every 7.6 ms.
  private loop(buffer: AudioBuffer, sound: Sound) {
    let loop = this.loops.get(buffer)
    const bass = typeof sound !== 'string' && 'voice' in sound && sound.voice === 'cello'
    if (!loop) this.loops.set(buffer, loop = sustainLoop(buffer.getChannelData(0), buffer.sampleRate, bass ? .008 : undefined))
    return loop
  }

  private source(sound: Sound, output: AudioNode) {
    const ctx = this.context!
    const source = ctx.createBufferSource()
    const envelope = ctx.createGain()
    source.buffer = this.buffers!.get(sound)!
    envelope.gain.value = 0
    source.connect(envelope).connect(output)
    source.onended = () => {
      this.sources.delete(source)
      source.disconnect()
      envelope.disconnect()
    }
    this.sources.set(source, envelope)
    return { source, buffer: source.buffer, envelope }
  }

  private repeat(source: AudioBufferSourceNode, buffer: AudioBuffer, sound: Sound) {
    const loop = this.loop(buffer, sound)
    source.loop = true
    source.loopStart = loop.start / buffer.sampleRate
    // A hair early: at 44.1 kHz rounding could otherwise play one sample past the end.
    source.loopEnd = loop.end / buffer.sampleRate - 1e-9
  }

  // Builds these notes one at a time, so the page stays responsive and a key answers at once.
  prepare([note, ...rest]: readonly Note[]) {
    clearTimeout(this.preparing)
    if (!note) return
    this.preparing = setTimeout(() => {
      this.loop(this.buffers!.get(note), note)
      this.prepare(rest)
    })
  }

  // A piano key sounds until it is released or everything is cancelled. With `beside` that note
  // sounds along until the last key is released.
  hold(note: Note, beside?: number) {
    if (!this.active || this.muted || this.held.has(note.pitch)) return
    this.beside = beside
    if (beside === undefined) return this.strike(note, keyGain)
    this.strike({ ...note, beside }, pairGain)
    if (!this.held.has(beside)) this.strike({ ...note, pitch: beside, beside: note.pitch }, pairGain)
  }

  private strike(note: Note, gain: number) {
    const { source, buffer, envelope } = this.source(note, this.mix!)
    this.repeat(source, buffer, note)
    const now = this.context!.currentTime
    envelope.gain.setValueAtTime(0, now).linearRampToValueAtTime(gain * this.buffers!.balance(note), now + .001)
    source.start(now)
    this.held.set(note.pitch, source)
  }

  release(pitch: number) {
    const source = this.held.get(pitch)
    if (!source) return
    this.held.delete(pitch)
    const now = this.context!.currentTime
    fade(this.sources.get(source)!.gain, now, 0, release)
    source.stop(now + release)
    if (this.beside !== undefined && this.held.size === 1) this.release(this.beside)
  }

  // Two steady tones, equally loud and in step at the start, until everything is cancelled.
  // `draw` runs on every frame while they sound.
  steady(first: number, second: number, draw: () => void) {
    this.cancel()
    const ctx = this.context!
    const scope = this.scope = ctx.createAnalyser()
    scope.fftSize = 32768
    scope.connect(this.mix!)
    // Both tones are set before this time, so they start in the same sample.
    const start = ctx.currentTime + .05
    const [, two] = [first, second].map(hz => {
      const tone = ctx.createOscillator()
      const envelope = ctx.createGain()
      tone.frequency.value = hz
      envelope.gain.value = 0
      envelope.gain.setValueAtTime(0, start).linearRampToValueAtTime(this.loud(hz), start + .03)
      tone.connect(envelope).connect(scope)
      tone.onended = () => {
        this.sources.delete(tone)
        tone.disconnect()
        envelope.disconnect()
        scope.disconnect()
      }
      this.sources.set(tone, envelope)
      tone.start(start)
      return { tone, envelope }
    })
    this.second = two
    const frame = () => {
      if (this.scope !== scope || !this.check()) return
      draw()
      if (this.scope === scope) this.frame = requestAnimationFrame(frame)
    }
    this.frame = requestAnimationFrame(frame)
  }

  private loud(hz: number) { return toneGain * weight(440) / weight(hz) }

  // Moves the second steady tone without a click.
  tune(hz: number) {
    if (!this.second) return
    const { tone, envelope } = this.second
    const now = this.context!.currentTime
    fade(tone.frequency, now, hz, .02)
    fade(envelope.gain, now, this.loud(hz), .02)
  }

  // The last half second of both steady tones together, from -1 to 1.
  wave() {
    const { scope } = this
    if (!scope) return
    const data = new Float32Array(scope.fftSize)
    scope.getFloatTimeDomainData(data)
    return data.slice(-Math.round(scope.context.sampleRate / 2)).map(value => value / (2 * toneGain))
  }

  sound({ sound, at, gain: asked = 1, sustain, part }: Cue) {
    if (!sound || !this.active || this.muted) return
    const gain = asked * this.buffers!.balance(sound)
    const { source, buffer, envelope } = this.source(sound, part === undefined ? this.mix! : this.part(part).gain)
    const start = at / 1000
    const end = start + (sustain === undefined ? buffer.duration : sustain / 1000)
    const shortened = sustain !== undefined && sustain < buffer.duration * 1000 - 1
    if (sustain && sustain > buffer.duration * 1000) this.repeat(source, buffer, sound)
    envelope.gain.setValueAtTime(0, start)
      .linearRampToValueAtTime(gain, start + .001)
      .setValueAtTime(gain, end - (source.loop || shortened ? .075 : .008))
      .linearRampToValueAtTime(0, end)
    source.start(start)
    source.stop(end)
  }

  cancel() {
    window.clearInterval(this.timer)
    if (this.frame !== undefined) cancelAnimationFrame(this.frame)
    this.schedule?.cancel()
    this.schedule = undefined
    for (const [source, envelope] of this.sources) {
      const now = source.context.currentTime
      fade(envelope.gain, now, 0)
      source.stop(now + .008)
    }
    this.sources.clear()
    this.held.clear()
    this.second = undefined
    this.scope = undefined
  }

  pause() {
    this.active = false
    this.cancel()
    this.level(this.volume, this.muted)
  }
}
