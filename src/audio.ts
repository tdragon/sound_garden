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

function fade(param: AudioParam, now: number, value: number, seconds = .008) {
  const current = param.value
  param.cancelScheduledValues(now)
  param.setValueAtTime(current, now).linearRampToValueAtTime(value, now + seconds)
}

// The level of every note of the piano activities. The four loudest notes of an instrument add up
// to at most 2.13 before it, so any four keys together stay below the limit of .9.
export const keyGain = .4
// How long a released key fades.
const release = .05

export class GardenAudio {
  private context?: AudioContext
  private mix?: WaveShaperNode
  private master?: GainNode
  private buffers?: Awaited<ReturnType<typeof loadSounds>>
  private loops = new WeakMap<AudioBuffer, ReturnType<typeof sustainLoop>>()
  private sources = new Map<AudioBufferSourceNode, GainNode>()
  private parts = new Map<string, { gain: GainNode, open: boolean }>()
  // The sounding piano keys by pitch.
  private held = new Map<number, AudioBufferSourceNode>()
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

  private loop(buffer: AudioBuffer) {
    let loop = this.loops.get(buffer)
    if (!loop) this.loops.set(buffer, loop = sustainLoop(buffer.getChannelData(0), buffer.sampleRate))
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

  private repeat(source: AudioBufferSourceNode, buffer: AudioBuffer) {
    const loop = this.loop(buffer)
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
      this.loop(this.buffers!.get(note))
      this.prepare(rest)
    })
  }

  // A piano key sounds until it is released or everything is cancelled.
  hold(note: Note) {
    if (!this.active || this.muted || this.held.has(note.pitch)) return
    const { source, buffer, envelope } = this.source(note, this.mix!)
    this.repeat(source, buffer)
    const now = this.context!.currentTime
    envelope.gain.setValueAtTime(0, now).linearRampToValueAtTime(keyGain, now + .001)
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
  }

  sound({ sound, at, gain = 1, sustain, part }: Cue) {
    if (!sound || !this.active || this.muted) return
    const { source, buffer, envelope } = this.source(sound, part === undefined ? this.mix! : this.part(part).gain)
    const start = at / 1000
    const end = start + (sustain === undefined ? buffer.duration : sustain / 1000)
    const shortened = sustain !== undefined && sustain < buffer.duration * 1000 - 1
    if (sustain && sustain > buffer.duration * 1000) this.repeat(source, buffer)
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
  }

  pause() {
    this.active = false
    this.cancel()
    this.level(this.volume, this.muted)
  }
}
