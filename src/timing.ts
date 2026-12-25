export type Input = 'pointer' | 'keyboard'

export const beatMs = (bpm: number) => 60_000 / bpm
export const tolerance = (beat: number) => beat * .15

export function captureEnd(last: number, beat: number, delay: number) {
  return last + tolerance(beat) + Math.max(0, delay)
}

export interface Reading {
  monotonic: number
  audio: number
}

export function audioTime(timestamp: number, reading: Reading) {
  return reading.audio + (timestamp - reading.monotonic)
}

export function readClock(clock: BaseAudioContext): Reading {
  const before = performance.now()
  const audio = clock.currentTime * 1000
  return { audio, monotonic: (before + performance.now()) / 2 }
}

// Delays in ms. A browser reports 0 while it does not know the delay.
export const latencyChanged = (before: number, now: number) => before > 0 && now > 0 && Math.abs(now - before) > 55

export class ClockWatch {
  private anchor?: Reading
  private latency?: number

  check(now: Reading, latency: number) {
    this.anchor ??= now
    if (latency > 0) this.latency ??= latency
    if (latencyChanged(this.latency ?? 0, latency)) return 'latency'
    const elapsed = now.monotonic - this.anchor.monotonic
    const advanced = now.audio - this.anchor.audio
    if (advanced < 0 || (elapsed >= 100 && Math.abs(elapsed - advanced) > 55)) return 'stall'
    if (elapsed >= 1000) this.anchor = now
  }
}
