import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Schedule, timeline, type Cue } from '../src/audio'
import { names } from '../src/sounds'

describe('audio clock', () => {
  it('enqueues 100 ms ahead at absolute times, draws on time and cancels pending cues', () => {
    const sounds: number[] = []
    const visuals: number[] = []
    const cues = [0, 25, 50, 750].map(at => ({
      at, sound: 'step' as const, draw: () => visuals.push(at),
    }))
    const schedule = new Schedule(timeline(cues, 1000, false))
    const play = (cue: Cue) => sounds.push(cue.at)
    schedule.enqueue(900, play)
    expect(sounds).toEqual([1000])
    schedule.enqueue(925, play)
    schedule.enqueue(950, play)
    expect(sounds).toEqual([1000,1025,1050])
    schedule.draw(999)
    expect(visuals).toEqual([])
    schedule.draw(1025)
    expect(visuals).toEqual([0,25])
    schedule.cancel()
    schedule.enqueue(2000, play)
    schedule.draw(2000)
    expect(sounds).toHaveLength(3)
    expect(visuals).toHaveLength(2)
  })

  it('doubles spacing through gaps and extends only sustain envelopes', () => {
    const events = timeline([{ at: 0, sound: 'step' }, { at: 1500, sound: 'buzz', sustain: 600 }], 10, true)
    expect(events.map(e => [e.at, e.sustain])).toEqual([[10, undefined], [3010,1200]])
  })

  it('ships eight non-silent local PCM effects with prompt attacks and matched bird levels', () => {
    expect(names).toHaveLength(8)
    const levels: number[] = []
    for (const name of names) {
      const file = readFileSync('public/audio/' + name + '.wav')
      expect(file.toString('ascii', 0, 4)).toBe('RIFF')
      expect(file.readUInt32LE(24)).toBe(24000)
      const pcm = new Int16Array(file.buffer,file.byteOffset + 44, (file.length - 44) / 2)
      const attack = pcm.findIndex(v => Math.abs(v) > 400)
      expect(attack).toBeGreaterThanOrEqual(0)
      expect(attack).toBeLessThan(360)
      if (['whistle','buzz','flute'].includes(name)) {
        expect(pcm.length).toBe(14400)
        levels.push(Math.sqrt(pcm.reduce((sum,v) => sum + v*v, 0) / pcm.length))
      }
    }
    expect(Math.max(...levels) / Math.min(...levels)).toBeLessThan(1.1)
  })
})
