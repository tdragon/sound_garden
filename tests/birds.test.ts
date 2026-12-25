import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Cue, GardenAudio } from '../src/audio'
import type { mountGarden } from '../src/garden'
import { Interruption } from '../src/interruption'
import { Assessment } from '../src/lessons/assessment'
import { BirdLesson, comparison, listen, matches } from '../src/lessons/birds'
import { easierBird, freshBird, visitor } from '../src/lessons/examples'
import { birdSamples, type Voice } from '../src/sounds'

function sequence(...draws: number[]) {
  return () => draws.shift() ?? 0
}

const ignoreCaption = () => {}
const audible = (cues: Cue[]) => cues.filter(cue => cue.sound).map(cue => [cue.at, cue.sound])

describe('bird calls', () => {
  it.each(['whistle', 'buzz'] as const)('plays %s twice, both nests in order, and the easier contrast after a miss', target => {
    const example = visitor(target, () => .8)
    const decoy = target === 'whistle' ? 'buzz' : 'whistle'
    const cues = listen(example, ignoreCaption)
    expect(audible(cues)).toEqual([[0,target], [1500,target], [3000,decoy], [4500,target]])
    expect(cues.at(-1)?.at).toBe(5250)
    expect(audible(comparison(example, decoy, ignoreCaption))).toEqual([[0,target], [1125,decoy]])
    const retry = easierBird(example, () => 0)
    const other = target === 'whistle' ? 'rattle' : 'flute'
    expect(audible(listen(retry, ignoreCaption))).toEqual([[0,target], [2250,target], [4500,target], [6750,other]])
    expect(easierBird(retry, () => .8).nests).toEqual([other, target])
  })

  it('draws window and nest independently and gives both windows identical neutral boundaries', () => {
    for (const window of [0,1] as const) {
      for (const nest of [0,1] as const) {
        const example = freshBird([], sequence(0, 0, window * .8, nest * .8))
        expect(example.window).toBe(window)
        const labels: string[] = []
        const cues = listen(example, text => labels.push(text))
        cues.forEach(cue => cue.draw?.())
        expect(labels).toEqual(['First window','Listen…','Second window','Listen…'])
        expect(cues.map(cue => cue.at)).toEqual([0,750,1500,2250])
        expect(audible(cues)).toEqual([[window * 1500, { voice: 'flute', take: 0 }]])
        expect(matches(example, nest, window)).toBe(true)
        expect(matches(example, nest)).toBe(false)
        expect(matches(example, nest, window ? 0 : 1)).toBe(false)
        expect(matches(example, nest ? 0 : 1, window)).toBe(false)
        const feedback = comparison(example, 'buzz', ignoreCaption)
        expect(audible(feedback)).toEqual([...audible(cues), [3000, { voice: 'buzz', take: 0 }], [4125, { voice: 'flute', take: 0 }]])
        const retry = easierBird(example, () => .9)
        expect(retry.nests).toEqual(['rattle', 'whistle'])
        expect(audible(listen(retry, ignoreCaption))).toEqual([[2250, { voice: 'whistle', take: 0 }]])
      }
    }
  })

  it('provides different PCM examples for new sets and reviews with matched pitch, length and RMS level', () => {
    const samples = (name: Voice) => {
      const file = readFileSync('public/audio/' + name + '.wav')
      return Float32Array.from(new Int16Array(file.buffer, file.byteOffset + 44, 14400), n => n / 32768)
    }
    const whistle = samples('whistle')
    const buzz = samples('buzz')
    const flute = samples('flute')
    const used: string[] = []
    const calls = new Set<string>()
    for (let i = 0; i < 16; i++) {
      const example = freshBird(used, () => 0)
      used.push(example.id)
      const clear = birdSamples(i % 2 ? whistle : flute, 24000, example.take!)
      const raspy = birdSamples(buzz, 24000, example.take!)
      calls.add(Buffer.from(clear.buffer).toString('base64'))
      expect(clear.length).toBe(raspy.length)
      const periods = [clear, raspy].map(data => {
        expect(Math.sqrt(data.reduce((sum, v) => sum + v*v, 0) / data.length)).toBeCloseTo(.14, 4)
        const correlation = Array.from({ length: 34 }, (_, lag) =>
          data.slice(0, -70).reduce((sum, v, j) => sum + v * data[j + 35 + lag]!, 0))
        return correlation.indexOf(Math.max(...correlation))
      })
      expect(Math.abs(periods[0]! - periods[1]!)).toBeLessThanOrEqual(1)
      expect(raspy.some((v, j) => Math.abs(v - clear[j]!) > .2)).toBe(true)
    }
    expect(calls.size).toBe(16)
  })
})

describe('bird results', () => {
  function stage() {
    let cues: Cue[] = []
    const captions: string[] = []
    const state = { nests: [] as Voice[], result: '' }
    const garden = {
      showPair(_phase: string, nests: Voice[]) { state.nests = nests },
      ask() {}, reveal() {}, caption(text: string) { captions.push(text) },
      result(text: string) { state.result = text },
      slow: false,
    } as unknown as ReturnType<typeof mountGarden>
    const lesson = new BirdLesson(garden, next => { cues = next }, new Interruption({ pause() {} } as GardenAudio),
      () => {}, { go() {}, completed() {}, recalled: () => false })
    lesson.stage()
    return { lesson, state, captions, play() { for (const cue of cues) cue.draw?.() } }
  }

  it('claims the same pitch for pitched voices only, not for the rattle', () => {
    const { lesson, state, play } = stage()
    // A choice without a window is a miss, so an easier retry follows.
    lesson.choose()
    play()
    expect(state.nests).not.toContain('rattle')
    expect(state.result).toMatch(/held silence\. Same pitch\. Did the voice \(timbre\) change\?$/)
    for (const position of [0, 1] as const) {
      lesson.next()
      lesson.choose(position)
      play()
      expect(state.nests).toContain('rattle')
      expect(state.result).toMatch(/held silence\. Did the voice \(timbre\) change\?$/)
    }
  })

  it('calls a bird yours only after a choice, not in Play with me', () => {
    const guided = stage()
    guided.lesson.assist()
    guided.play()
    guided.lesson.again()
    guided.play()
    expect(guided.captions.join(' ')).not.toMatch(/your bird/i)
    expect(guided.captions).toContain('The matching bird, then the visitor.')
    const chosen = stage()
    chosen.lesson.choose(0, 0)
    chosen.play()
    expect(chosen.captions).toContain('Your bird, then the visitor.')
  })
})

describe('bird assessment', () => {
  it.each([4, 5, 6])('checks %i successes only when the sixth fresh response is in', successes => {
    const set = new Assessment(6,5)
    for (let i = 0; i < 6; i++) {
      expect(set.mastered).toBe(false)
      set.begin('bird-' + i)
      set.finish(i < successes)
    }
    expect(set.mastered).toBe(successes >= 5)
    expect(new Assessment(6,5,set.snapshot()).mastered).toBe(successes >= 5)
  })

  it('retains the first miss and replaces repeats, help, guidance and interrupted items across visits', () => {
    const set = new Assessment(6,5)
    set.begin('bird-0')
    set.finish(false)
    set.begin('bird-0')
    set.finish(true)
    set.begin('bird-1')
    set.help()
    set.finish(true)
    set.begin('bird-2')
    set.finish(true,true)
    set.begin('bird-3')
    const saved = set.snapshot()
    expect(saved.trials.map(t => t.independent)).toEqual([true,false,false,false])
    expect(saved.used).toEqual(['bird-0','bird-1','bird-2','bird-3'])
    const resumed = new Assessment(6,5,saved)
    expect(resumed.remaining).toBe(5)
    for (let i = 0; i < 5; i++) {
      resumed.begin(freshBird(resumed.snapshot().used, () => 0).id)
      resumed.finish(true)
    }
    expect(resumed.mastered).toBe(true)
    expect(saved.trials).toHaveLength(4)
  })
})
