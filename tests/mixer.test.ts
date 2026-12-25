import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Schedule, timeline, type Cue, type GardenAudio } from '../src/audio'
import { Concert, type ConcertFinish } from '../src/concert'
import { Interruption } from '../src/interruption'
import { Mix, Mixer, partGain, parts, patterns, type ConcertGarden, type Conductor, type MixChoices, type Part } from '../src/mixer'
import { lowBuzz } from '../src/sounds'

const names = { whistle: 'whistle', buzz: 'low buzz', woodpecker: 'knock' } as const

// Plays cues on a simulated clock with the real scheduler, in 25 ms steps.
function stage() {
  let schedule: Schedule | undefined
  let now = 0
  let slow = false
  const heard: { at: number, part: string, audible: boolean }[] = []
  const steps: number[] = []
  let gates: { at: number, open: Record<Part, boolean> }[] = []
  const state = { caption: '', phase: '', controls: '', next: '', shown: new Mix() }
  const garden: ConcertGarden = {
    showConcert(text, phase, controls) { Object.assign(state, { caption: text, phase, controls, next: '' }) },
    parts(mix) { state.shown = mix },
    beat() {},
    caption(text) { state.caption = text },
    result(text, next) { Object.assign(state, { caption: text, next, phase: 'confirmed' }) },
  }
  const conductor: Conductor = {
    play(cues) { schedule = new Schedule(timeline(cues, now, slow)) },
    open(open, at = now) { gates = [...gates.filter(gate => gate.at < at), { at, open: { ...open } }] },
  }
  const pending: { at: number, part: Part }[] = []
  function run(ms: number) {
    for (const end = now + ms; now < end;) {
      now = Math.min(end, now + 25)
      schedule?.enqueue(now, ({ at, part, sound }: Cue) => {
        if (part) {
          expect(sound).toBe(names[part as Part])
          pending.push({ at, part: part as Part })
        } else steps.push(at)
      })
      // A note is audible when its own gate is open at its start.
      while (pending.length && pending[0]!.at <= now) {
        const { at, part } = pending.shift()!
        heard.push({ at, part, audible: gates.filter(gate => gate.at <= at).at(-1)!.open[part] })
      }
      schedule?.draw(now)
    }
  }
  const audio: Pick<GardenAudio, 'pause'> = { pause() {
    schedule = undefined
    pending.length = 0
  } }
  const interruption = new Interruption(audio as GardenAudio)
  // Audible steps of each part in one bar that starts at this time.
  function bar(start: number, beat = 750) {
    return Object.fromEntries(parts.map(part => [part, heard
      .filter(note => note.audible && note.part === part && note.at >= start && note.at < start + 4 * beat)
      .map(note => (note.at - start) / beat)]))
  }
  return {
    garden, conductor, interruption, state, heard, steps, run, bar,
    get now() { return now },
    set slow(value: boolean) { slow = value },
  }
}

const everyone = { whistle: [0,3], buzz: [1,3], woodpecker: [0,1,3] }

function mixing(choices?: MixChoices) {
  const run = stage()
  const saves: MixChoices[] = []
  const mixer = new Mixer(run.garden, run.conductor, run.interruption, choices => saves.push(choices), choices)
  mixer.again()
  return Object.assign(run, { mixer, saves })
}

describe('patterns and sound', () => {
  it('keeps the six documented patterns', () => {
    expect(patterns).toEqual({
      whistle: [[0,3],[1,2]], buzz: [[1,3],[0,2]], woodpecker: [[0,1,3],[0,2]],
    })
  })

  const pcm = (name: string) => {
    const file = readFileSync('public/audio/' + name + '.wav')
    return Float32Array.from(new Int16Array(file.buffer, file.byteOffset + 44, (file.length - 44) / 2), n => n / 32768)
  }
  const samples: Record<Part, Float32Array> = {
    whistle: pcm('whistle'), buzz: lowBuzz(pcm('buzz'), 24000), woodpecker: pcm('knock'),
  }
  const tone = (data: Float32Array, hz: number) => {
    let real = 0
    let imaginary = 0
    data.forEach((v, i) => {
      real += v * Math.cos(2 * Math.PI * hz * i / 24000)
      imaginary += v * Math.sin(2 * Math.PI * hz * i / 24000)
    })
    return Math.hypot(real, imaginary)
  }
  const peak = (data: Float32Array) => data.reduce((most, v) => Math.max(most, Math.abs(v)), 0)
  const rms = (data: Float32Array) => Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length)

  it('plays C5 and G4 birds with matched levels and notes shorter than a beat', () => {
    const strongest = (data: Float32Array) => Array.from({ length: 300 }, (_, i) => 300 + i)
      .reduce((best, hz) => tone(data, hz) > tone(data, best) ? hz : best)
    expect(Math.abs(strongest(samples.whistle) - 523.25)).toBeLessThan(3)
    expect(Math.abs(strongest(samples.buzz) - 392)).toBeLessThan(3)
    expect(rms(samples.buzz) / rms(samples.whistle)).toBeCloseTo(1, 1)
    for (const data of Object.values(samples)) expect(data.length / 24).toBeLessThan(750)
  })

  it('separates the two bird voices by harmonics and the knock from the footstep by brightness', () => {
    // Energy above the first harmonic, relative to it.
    const edge = (data: Float32Array, hz: number) => Math.hypot(...[2,3,4,5].map(n => tone(data, hz * n))) / tone(data, hz)
    expect(edge(samples.buzz, 392)).toBeGreaterThan(5 * edge(samples.whistle, 523.25))
    const brightness = (data: Float32Array) => {
      const levels = Array.from({ length: 100 }, (_, i) => [50 * (i + 1), tone(data, 50 * (i + 1)) ** 2] as const)
      return levels.reduce((sum, [hz, power]) => sum + hz * power, 0) / levels.reduce((sum, [, power]) => sum + power, 0)
    }
    expect(brightness(samples.woodpecker)).toBeGreaterThan(2 * brightness(pcm('step')))
  })

  it('keeps every combination under the preview ceiling, with no jump between bars', () => {
    const render = (swaps: Part[], silent: Part[] = []) => {
      const mix = new Mix()
      for (const part of swaps) {
        mix.selected = part
        mix.swap()
      }
      mix.advance()
      const out = new Float32Array(24000 * 3)
      for (const { at, part, gain } of mix.cues()) {
        if (silent.includes(part as Part)) continue
        samples[part as Part].forEach((v, i) => { out[at * 24 + i]! += v * gain! })
      }
      return out
    }
    for (let set = 0; set < 8; set++) {
      const swaps = parts.filter((_, i) => set & 1 << i)
      expect(peak(render(swaps)), swaps.join()).toBeLessThan(.9)
    }
    const preview = pcm('preview').map(v => Math.max(-.9, Math.min(.9, v)))
    const full = render([])
    expect(rms(full)).toBeLessThan(rms(preview))
    // Compare with the birds alone, and with the footsteps of the count-in.
    expect(20 * Math.log10(rms(full) / rms(render([], ['woodpecker'])))).toBeLessThan(3)
    expect(20 * Math.log10(peak(full) / peak(pcm('step')))).toBeLessThan(6)
    expect(partGain).toBeLessThan(1)
  })
})

describe('mixer', () => {
  it('counts in, then loops on one clock through mutes and solos', () => {
    const run = mixing()
    run.run(5900)
    expect(run.steps).toEqual([0,750,1500,2250])
    run.mixer.conduct({ type: 'part-mute', part: 'whistle' })
    run.run(3000)
    expect(run.bar(3000)).toEqual(everyone)
    expect(run.bar(6000)).toEqual({ ...everyone, whistle: [] })
    // The muted whistle still keeps its place.
    expect(run.heard.filter(n => n.part === 'whistle' && n.at >= 6000).map(n => n.at)).toEqual([6000,8250])
    run.mixer.conduct({ type: 'part-solo', part: 'whistle' })
    run.run(3000)
    expect(run.bar(9000)).toEqual({ whistle: [0,3], buzz: [], woodpecker: [] })
    run.mixer.conduct({ type: 'part-solo', part: 'whistle' })
    run.run(3000)
    run.run(100)
    expect(run.bar(12_000)).toEqual({ ...everyone, whistle: [] })
    expect(run.steps).toHaveLength(4)
  })

  it('auditions for one bar, even a muted part, and swaps at the next downbeat', () => {
    const run = mixing()
    run.mixer.conduct({ type: 'part-mute', part: 'buzz' })
    run.mixer.conduct({ type: 'part-select', part: 'buzz' })
    run.run(4000)
    run.mixer.conduct({ type: 'try' })
    run.run(5000)
    expect(run.bar(3000)).toEqual({ ...everyone, buzz: [] })
    expect(run.bar(6000)).toEqual({ ...everyone, buzz: [0,2] })
    run.run(1000)
    run.mixer.conduct({ type: 'part-mute', part: 'buzz' })
    run.mixer.conduct({ type: 'swap' })
    run.run(5000)
    expect(run.bar(12_000)).toEqual({ ...everyone, buzz: [0,2] })
    // Its old pattern finished the bar in which Swap was pressed.
    expect(run.heard.filter(n => n.part === 'buzz' && n.at >= 9000 && n.at < 12_000).map(n => n.at)).toEqual([9750,11250])
  })

  it('keeps an auditioned pattern when Swap follows Try, and takes a swap back on a second press', () => {
    const run = mixing()
    for (const type of ['try','swap'] as const) run.mixer.conduct({ type })
    run.run(6000)
    expect(run.bar(3000).whistle).toEqual([1,2])
    for (let i = 0; i < 2; i++) run.mixer.conduct({ type: 'swap' })
    run.run(3000)
    expect(run.bar(6000).whistle).toEqual([1,2])
  })

  it('restores patterns, solo and mutes together on the downbeat', () => {
    const run = mixing()
    run.mixer.conduct({ type: 'swap' })
    run.mixer.conduct({ type: 'part-mute', part: 'woodpecker' })
    run.mixer.conduct({ type: 'part-solo', part: 'whistle' })
    run.run(4000)
    run.mixer.conduct({ type: 'restore' })
    run.run(5000)
    expect(run.bar(3000)).toEqual({ whistle: [1,2], buzz: [], woodpecker: [] })
    expect(run.bar(6000)).toEqual(everyone)
    expect(run.state.shown).toMatchObject({ solo: undefined, muted: new Set() })
  })

  it('returns after an interruption with a count-in and the same mix', () => {
    const run = mixing()
    run.mixer.conduct({ type: 'swap' })
    run.mixer.conduct({ type: 'part-mute', part: 'buzz' })
    run.run(4000)
    run.interruption.pause()
    run.run(10_000)
    const count = run.heard.length
    expect(run.steps).toHaveLength(4)
    run.interruption.resume()
    run.run(6000)
    expect(run.steps.slice(4)).toEqual([14_000,14_750,15_500,16_250])
    expect(run.heard.slice(count).every(n => n.at >= 17_000)).toBe(true)
    expect(run.bar(17_000)).toEqual({ ...everyone, whistle: [1,2], buzz: [] })
  })

  it('doubles the spacing of a slower replay', () => {
    const run = mixing()
    run.slow = true
    run.mixer.again()
    run.run(12_000)
    expect(run.steps).toEqual([0,1500,3000,4500])
    expect(run.bar(6000, 1500)).toEqual(everyone)
  })
})

describe('opening concert', () => {
  function opening() {
    const run = stage()
    const finishes: ConcertFinish[] = []
    const places: string[] = []
    const concert = new Concert(run.garden, run.conductor, run.interruption, f => finishes.push(f), p => places.push(p))
    concert.open()
    const mute = (part: Part) => concert.conduct({ type: 'part-mute', part })
    return Object.assign(run, { concert, finishes, places, mute })
  }

  it('waits at each boundary, plays five bars and finishes', () => {
    const run = opening()
    run.run(60_000)
    expect(run.steps).toEqual([])
    expect(run.state).toMatchObject({ caption: 'Bring everyone in!', next: 'Start' })
    run.concert.next()
    run.run(6000)
    expect(run.bar(63_000)).toEqual(everyone)
    expect(run.state).toMatchObject({ caption: 'Mute the woodpecker. What changes?', phase: 'waiting', controls: 'mute' })
    run.run(60_000)
    expect(run.heard).toHaveLength(7)
    run.mute('woodpecker')
    run.run(3000)
    expect(run.bar(126_000)).toEqual({ ...everyone, woodpecker: [] })
    expect(run.state.caption).toBe('Bring it back. Now press Replay to hear all three.')
    run.run(60_000)
    run.mute('woodpecker')
    run.run(1000)
    expect(run.state).toMatchObject({ caption: 'Now press Replay to hear all three.', phase: 'waiting' })
    expect(run.heard).toHaveLength(14)
    run.concert.again()
    run.run(6000)
    expect(run.bar(run.now - 3000)).toEqual(everyone)
    expect(run.steps).toHaveLength(8)
    expect(run.state).toMatchObject({ caption: "That's your garden!", next: 'Mix' })
    expect(run.finishes).toEqual([{ guided: false }])
    // Replay stays available and does not count again.
    run.concert.again()
    run.run(6000)
    expect(run.state.caption).toBe("That's your garden!")
    expect(run.finishes).toHaveLength(1)
    run.concert.next()
    expect(run.places).toEqual(['Mix'])
  })

  it('lets a wrong mute be heard, restored and tried again', () => {
    const run = opening()
    run.concert.next()
    run.run(6000)
    run.mute('whistle')
    run.run(3000)
    expect(run.bar(6000)).toEqual({ ...everyone, whistle: [] })
    expect(run.state.caption).toBe('That was the whistle. Unmute it, then mute the woodpecker.')
    run.mute('woodpecker')
    run.run(3000)
    expect(run.state.caption).toBe('That was the whistle. Unmute it to hear the birds alone.')
    run.mute('whistle')
    run.run(3000)
    expect(run.bar(12_000)).toEqual({ ...everyone, woodpecker: [] })
    expect(run.state.caption).toContain('Bring it back.')
  })

  it('plays a full bar of a choice that changed halfway through', () => {
    const run = opening()
    run.concert.next()
    run.run(6000)
    run.mute('buzz')
    run.run(1000)
    run.mute('buzz')
    run.mute('woodpecker')
    run.run(2000)
    expect(run.state.phase).toBe('playing')
    run.run(3000)
    expect(run.bar(9000)).toEqual({ ...everyone, woodpecker: [] })
    expect(run.state.caption).toContain('Bring it back.')
  })

  it.each([0, 1, 2])('guides the rest after %i independent actions without independent credit', done => {
    const run = opening()
    if (done > 0) {
      run.concert.next()
      run.run(6000)
    }
    if (done > 1) {
      run.mute('woodpecker')
      run.run(3000)
    }
    run.concert.assist()
    const captions = new Set<string>()
    for (let i = 0; i < 200; i++) {
      run.run(100)
      captions.add(run.state.caption)
    }
    expect([...captions]).toEqual([
      ...done < 1 ? ["I'll bring everyone in.", 'Everyone plays together.'] : [],
      ...done < 2 ? ['I mute the woodpecker.', 'Listen to the birds alone.'] : [],
      'I bring it back and press Replay.', ...done ? ['Everyone plays together.'] : [], "That's your garden!",
    ])
    expect(run.finishes).toEqual([{ guided: true }])
  })

  it('repeats the interrupted bar after a count-in and keeps the mute', () => {
    const run = opening()
    run.concert.next()
    run.run(6000)
    run.mute('woodpecker')
    run.run(1000)
    run.interruption.pause()
    run.run(5000)
    run.interruption.resume()
    run.run(6000)
    expect(run.steps.slice(4)).toEqual([12_000,12_750,13_500,14_250])
    expect(run.bar(15_000)).toEqual({ ...everyone, woodpecker: [] })
    expect(run.state.caption).toContain('Bring it back.')
  })

  describe.each(['Replay', 'Slower', 'Pause and Resume'])('a mute changed during the count-in after %s', how => {
    const beat = how === 'Slower' ? 1500 : 750
    // Stops in the count-in, where the learner can still change the mutes.
    function counting(step: 'mute' | 'unmute') {
      const run = opening()
      run.concert.next()
      run.run(6000)
      if (step === 'unmute') {
        run.mute('woodpecker')
        run.run(3000)
      }
      if (how === 'Pause and Resume') {
        run.interruption.pause()
        run.interruption.resume()
      } else {
        run.slow = how === 'Slower'
        run.concert.again(how === 'Slower')
      }
      const start = run.now + 4 * beat
      run.run(2 * beat)
      expect(run.state).toMatchObject({ caption: 'Listen again.', controls: 'mute' })
      return Object.assign(run, { start })
    }

    it('finishes once after the full bar when the woodpecker comes back', () => {
      const run = counting('unmute')
      run.mute('woodpecker')
      run.run(3 * beat)
      expect(run.state).toMatchObject({ caption: 'Everyone plays together.', phase: 'playing' })
      run.run(3 * beat)
      expect(run.bar(run.start, beat)).toEqual(everyone)
      expect(run.state).toMatchObject({ caption: "That's your garden!", next: 'Mix' })
      expect(run.finishes).toEqual([{ guided: false }])
    })

    it('moves on after the birds alone when the woodpecker is muted', () => {
      const run = counting('mute')
      run.mute('woodpecker')
      run.run(3 * beat)
      expect(run.state).toMatchObject({ caption: 'Listen to the birds alone.', phase: 'playing' })
      run.run(3 * beat)
      expect(run.bar(run.start, beat)).toEqual({ ...everyone, woodpecker: [] })
      expect(run.state).toMatchObject({ caption: 'Bring it back. Now press Replay to hear all three.', phase: 'waiting' })
    })

    it.each([
      ['mute', 'Everyone plays together.', 'Mute the woodpecker. What changes?'],
      ['unmute', 'Listen to the birds alone.', 'Bring it back. Now press Replay to hear all three.'],
    ] as const)('ignores a change that is taken back at the %s step', (step, heard, after) => {
      const run = counting(step)
      run.mute('woodpecker')
      run.mute('woodpecker')
      run.run(3 * beat)
      expect(run.state.caption).toBe(heard)
      run.run(3 * beat)
      expect(run.state).toMatchObject({ caption: after, phase: 'waiting' })
      expect(run.finishes).toEqual([])
    })
  })

  it('still asks for Replay when the woodpecker comes back after the first beat', () => {
    const run = opening()
    run.concert.next()
    run.run(6000)
    run.mute('woodpecker')
    run.run(3000)
    run.concert.again()
    run.run(4000)
    run.mute('woodpecker')
    expect(run.state.caption).toBe('Listen to the birds alone.')
    run.run(2000)
    expect(run.state).toMatchObject({ caption: 'Now press Replay to hear all three.', phase: 'waiting' })
    expect(run.finishes).toEqual([])
  })
})

describe('saved mix', () => {
  it('returns with its mutes, solo, selection and committed swaps, and drops a swap that never started', () => {
    const first = mixing()
    const { mixer } = first
    mixer.conduct({ type: 'part-mute', part: 'woodpecker' })
    mixer.conduct({ type: 'part-select', part: 'buzz' })
    mixer.conduct({ type: 'swap' })
    first.run(6100)
    mixer.conduct({ type: 'part-select', part: 'whistle' })
    mixer.conduct({ type: 'swap' })
    const saved = first.saves.at(-1)!
    expect(saved).toEqual({ muted: ['woodpecker'], solo: undefined, selected: 'whistle', swapped: ['buzz'] })

    const second = mixing(JSON.parse(JSON.stringify(saved)))
    second.run(6100)
    expect(second.bar(3000)).toEqual({ whistle: [0,3], buzz: [0,2], woodpecker: [] })
    second.mixer.conduct({ type: 'restore' })
    second.run(3000)
    expect(second.saves.at(-1)).toEqual({ muted: [], solo: undefined, selected: 'whistle', swapped: [] })
  })
})
