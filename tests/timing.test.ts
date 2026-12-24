import { describe, expect, it } from 'vitest'
import { audioTime, beatMs, ClockWatch, tolerance } from '../src/timing'
import { scoreTaps, Take } from '../src/scoring'

describe('timestamped taps', () => {
  it('uses the paired reading even with late delivery and a different time origin', () => {
    expect(audioTime(1200, { monotonic: 1350, audio: 7000 })).toBe(6850)
  })

  it('detects stalled clocks and output latency changes', () => {
    const watch = new ClockWatch()
    expect(watch.check({ monotonic: 0, audio: 200 }, 80)).toBeUndefined()
    expect(watch.check({ monotonic: 100, audio: 300 }, 135)).toBeUndefined()
    expect(watch.check({ monotonic: 200, audio: 400 }, 136)).toBe('latency')
    expect(watch.check({ monotonic: 300, audio: 400 }, 80)).toBe('stall')
  })

  it('accepts inclusive ±15% at different tempos and preserves raw offsets', () => {
    for (const bpm of [80, 100]) {
      const beat = beatMs(bpm)
      const edge = tolerance(beat)
      const result = scoreTaps([0,beat], [140-edge, 140+beat+edge], beat, 140)
      expect(result.misses).toEqual([])
      expect(result.hits.map(hit => hit.offset)).toEqual([-edge,edge])
      expect(result.hits[1]?.rawOffset).toBe(140+edge)
      expect(scoreTaps([0],[-edge-.001, edge+.001],beat,0).extras).toHaveLength(2)
    }
  })

  it('matches the nearest available onset once and retains extras and misses', () => {
    const result = scoreTaps([0,100,750], [85,90,120], 750, 0)
    expect(result.hits.map(hit => hit.onset)).toEqual([100,0,undefined])
    expect(result.extras[0]?.raw).toBe(120)
    expect(result.misses).toEqual([750])
  })

  it('captures through the last window plus delay and replays every tap corrected once', () => {
    const take = new Take([1000,1750],750,140)
    for (const time of [1110,1500,2002.5,2003]) take.tap(time)
    expect(take.finish(2002.5)).toBeUndefined()
    const result = take.finish(2003)!
    expect(result.comparison.map(cue => cue.at)).toEqual([-30,360,862.5])
    expect(result.score?.extras).toHaveLength(1)
    expect(result.score?.misses).toEqual([])
    const practice = new Take([0],750,undefined)
    practice.tap(31)
    expect(practice.finish(800)).toEqual({ comparison: [{ at: 31, sound: 'click' }], score: undefined })
  })
})
