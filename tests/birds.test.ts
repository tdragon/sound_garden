import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Cue, GardenAudio } from '../src/audio'
import type { mountGarden } from '../src/garden'
import type { Line } from '../src/language'
import { Interruption } from '../src/interruption'
import { Assessment } from '../src/lessons/assessment'
import { BirdLesson, comparison, listen, matches, stepOf, type BirdProgress } from '../src/lessons/birds'
import { easierBird, freshBird, visitor, type BirdExample } from '../src/lessons/examples'
import type { Exercise } from '../src/review'
import { noteOf, type Voice } from '../src/sounds'
import { taken } from './recordings'
import { said } from './lesson'

function sequence(...draws: number[]) {
  return () => draws.shift() ?? 0
}

const ignoreCaption = () => {}
const audible = (cues: Cue[]) => cues.filter(cue => cue.sound).map(cue => [cue.at, cue.sound])
const takeOf = (cue?: Cue) => {
  if (typeof cue?.sound !== 'object' || !('take' in cue.sound)) throw new Error('No pitched call')
  return cue.sound.take
}

describe('bird calls', () => {
  it.each(['flute', 'trumpet'] as const)('plays %s twice, both nests in order, and the easier contrast after a miss', target => {
    const example = visitor(target, () => .8)
    const { take } = example
    expect(take % 5).toBe(0)
    const sung = (voice: Voice) => voice === 'maraca' ? voice : { voice, take }
    const decoy = target === 'flute' ? 'trumpet' : 'flute'
    const cues = listen(example, ignoreCaption)
    expect(audible(cues)).toEqual([[0,sung(target)], [1500,sung(target)], [3000,sung(decoy)], [4500,sung(target)]])
    expect(cues.at(-1)?.at).toBe(5250)
    expect(audible(comparison(example, decoy, ignoreCaption))).toEqual([[0,sung(target)], [1125,sung(decoy)]])
    const retry = easierBird(example, () => 0)
    expect(audible(listen(retry, ignoreCaption))).toEqual([[0,sung(target)], [2250,sung(target)], [4500,sung(target)], [6750,'maraca']])
    expect(easierBird(retry, () => .8).nests).toEqual(['maraca', target])
  })

  it('draws window and nest independently and gives both windows identical neutral boundaries', () => {
    for (const window of [0,1] as const) {
      for (const nest of [0,1] as const) {
        const example = freshBird([], sequence(0, 0, window * .8, nest * .8))
        expect(example.window).toBe(window)
        const labels: string[] = []
        const cues = listen(example, text => labels.push(said(text)))
        cues.forEach(cue => cue.draw?.())
        expect(labels).toEqual(['First window','Listen…','Second window','Listen…'])
        expect(cues.map(cue => cue.at)).toEqual([0,750,1500,2250])
        expect(audible(cues)).toEqual([[window * 1500, { voice: 'flute', take: 0 }]])
        expect(matches(example, nest, window)).toBe(true)
        expect(matches(example, nest)).toBe(false)
        expect(matches(example, nest, window ? 0 : 1)).toBe(false)
        expect(matches(example, nest ? 0 : 1, window)).toBe(false)
        const feedback = comparison(example, 'trumpet', ignoreCaption)
        expect(audible(feedback)).toEqual([...audible(cues), [3000, { voice: 'trumpet', take: 0 }], [4125, { voice: 'flute', take: 0 }]])
        const retry = easierBird(example, () => .9)
        expect(retry.nests).toEqual(['maraca', 'flute'])
        expect(audible(listen(retry, ignoreCaption))).toEqual([[2250, { voice: 'flute', take: 0 }]])
      }
    }
  })

  it('provides different PCM examples for new sets and reviews', () => {
    const used: string[] = []
    const calls = new Set<string>()
    for (let i = 0; i < 16; i++) {
      const example = freshBird(used, () => 0)
      used.push(example.id)
      for (const voice of example.nests) {
        if (voice !== 'maraca') calls.add(Buffer.from(taken(voice, example.take).buffer).toString('base64'))
      }
    }
    expect(calls.size).toBe(32)
  })
})

describe('who sounds in Meet the birds', () => {
  // The mark that shows from each cue time on, once every cue of that time has drawn.
  function marks(example: BirdExample) {
    let shown: number | 'visitor' | undefined
    const at = new Map<number, number | 'visitor' | undefined>()
    for (const cue of listen(example, ignoreCaption, who => { shown = who })) {
      cue.draw?.()
      at.set(cue.at, shown)
    }
    return [...at]
  }

  it.each(['flute', 'trumpet'] as const)('marks the visitor and then each replying nest for the %s pair', target => {
    for (const draw of [0, .8]) {
      const example = visitor(target, () => draw)
      const retry = easierBird(example, () => draw)
      for (const [round, interval] of [[example, 1500], [retry, 2250]] as const) {
        // The length of the take, also while the maraca replies.
        const length = 600
        expect(marks(round).filter(([, who], i, all) => who !== all[i - 1]?.[1])).toEqual([
          [0, 'visitor'], [interval + length, undefined],
          [interval * 2, 0], [interval * 2 + length, undefined],
          [interval * 3, 1], [interval * 3 + length, undefined],
        ])
      }
    }
  })
})

describe('bird results', () => {
  function stage(progress?: BirdProgress, open = (lesson: BirdLesson) => lesson.stage()) {
    let cues: Cue[] = []
    const captions: string[] = []
    const marked: (number | 'visitor')[] = []
    const state = { nests: [] as Voice[], result: '', next: '', count: '', verdict: '', progress }
    const garden = {
      showPair(phase: string, nests: Voice[]) {
        state.nests = nests
        if (phase === 'visitor') state.verdict = ''
      },
      ask() {}, reveal() {}, caption(text?: Line) { captions.push(said(text) ?? '') },
      sing(who?: number | 'visitor') { if (who !== undefined) marked.push(who) },
      verdict(text: string) { state.verdict = text },
      result(text: Line, next: Line, _onward?: string, extras: { count?: Line } = {}) {
        Object.assign(state, { result: said(text), next: said(next), count: said(extras.count) ?? '' })
      },
      slow: false,
    } as unknown as ReturnType<typeof mountGarden>
    const lesson = new BirdLesson(garden, next => { cues = next }, new Interruption({ pause() {} } as GardenAudio),
      saved => { state.progress = saved }, { go() {}, completed() {}, recalled: () => false, played() {}, answered() {} }, progress)
    open(lesson)
    const play = () => {
      const calls = cues.filter(cue => cue.sound)
      for (const cue of cues) cue.draw?.()
      return calls
    }
    // Hears the open round and answers each part right or wrong.
    function answer(voice: boolean, window = true) {
      const [target] = play()
      const name = typeof target!.sound === 'object' ? target!.sound.voice : target!.sound
      const at = target!.at ? 1 : 0
      const nest = state.nests[0] === name ? 0 : 1
      const flip = (position: number, right: boolean) => (right ? position : 1 - position) as 0 | 1
      lesson.choose(flip(nest, voice), flip(at, window))
      const { verdict } = state
      play()
      expect(state.verdict).toBe(verdict)
      return verdict
    }
    return { lesson, state, captions, marked, play, answer }
  }

  it('says Right or Not quite at once and names the wrong part and both voices', () => {
    const voices = / Both birds sang [DEGAC]\. The call was a (flute, the other bird a (trumpet|violin)|(trumpet|violin), the other bird a flute)\. That difference is called timbre\.$/
    for (const [voice, window, verdict, part] of [
      [true, true, 'Right', /^The (first|second) window held silence\./],
      [true, false, 'Not quite', /^The bird was right, the window was wrong\. The call was in the (first|second) window\./],
      [false, true, 'Not quite', /^The window was right, the bird's voice was wrong\./],
      [false, false, 'Not quite', /^The window and the bird's voice were wrong\. The call was in the (first|second) window\./],
    ] as const) {
      const run = stage()
      expect(run.answer(voice, window)).toBe(verdict)
      expect(run.state.result).toMatch(part)
      expect(run.state.result).toMatch(voices)
    }
  })

  it('marks nobody in Find the bird and its reviews', () => {
    const meet = stage(undefined, lesson => lesson.wake(false))
    meet.play()
    expect(meet.marked).toEqual(['visitor', 0, 1])
    for (const open of [(lesson: BirdLesson) => lesson.stage(),
      ...([1, 3, 7] as const).map(day => (lesson: BirdLesson) => lesson.recall({ stage: 'Stage 1', day } as unknown as Exercise))]) {
      const run = stage(undefined, open)
      run.answer(false)
      run.lesson.next()
      run.play()
      expect(run.marked).toEqual([])
    }
  })

  it('keeps the opening miss on screen and has no count there', () => {
    const run = stage(undefined, lesson => lesson.wake(false))
    const { name } = noteOf(takeOf(run.play()[0]))
    run.lesson.choose(run.state.nests[0] === 'flute' ? 1 : 0)
    expect(run.state.verdict).toBe('Not quite')
    run.play()
    expect(run.state).toMatchObject({ next: 'Easier retry', count: '', result:
      `The bird's voice was wrong. Both birds sang ${name}. The call was a flute, the other bird a trumpet.` })
    run.lesson.next()
    run.play()
    run.lesson.choose(run.state.nests[0] === 'flute' ? 0 : 1)
    run.play()
    expect(run.state.result).toBe(`That bird sang it back! The call was a flute on ${name}, the other bird a maraca.`)
  })

  it('moves two steps up after two right answers in a row each, down after a miss, and not for help or reviews', () => {
    const run = stage()
    const pair = () => [...run.state.nests].sort().join(' / ')
    const right = () => {
      expect(run.answer(true)).toBe('Right')
      const { count } = run.state
      run.lesson.next()
      return count
    }
    const steps = [/^flute \/ (trumpet|violin)$/, /^trumpet \/ violin$/, /^clarinet \/ flute$/]
    expect(pair()).toMatch(steps[0]!)
    expect(right()).not.toMatch(/closer/)
    expect(right()).toMatch(/The next two voices are closer\.$/)
    expect(pair()).toMatch(steps[1]!)
    right()
    // A guided round, a repeated one and a review change nothing, not even the row of two.
    run.lesson.assist()
    run.play()
    expect(run.state.verdict).toBe('')
    expect(run.state.count).toMatch(/^Practice: this round does not count\./)
    run.lesson.next()
    run.lesson.again()
    run.answer(false)
    expect(run.state.count).toMatch(/^Practice/)
    expect(run.state.count).not.toMatch(/easier/)
    run.lesson.recall({ day: 7, step: 0 })
    run.answer(false)
    expect(run.state.count).toBe("Review: this does not change the level's count.")
    run.lesson.stage()
    expect(pair()).toMatch(steps[1]!)
    expect(right()).toMatch(/closer/)
    expect(pair()).toMatch(steps[2]!)

    // A reload works the step out again from the saved answers.
    const again = stage(JSON.parse(JSON.stringify(run.state.progress)))
    expect([...again.state.nests].sort()).toEqual(['clarinet', 'flute'])
    const target = again.play().map(cue => cue.sound).find(sound => typeof sound === 'object')!.voice
    expect(again.answer(false)).toBe('Not quite')
    expect(again.state.count).toMatch(/In the next new round the voices are easier to tell apart\.$/)
    again.lesson.next()
    expect([...again.state.nests].sort()).toEqual([target, 'maraca'].sort())
    again.answer(true)
    again.lesson.next()
    expect([...again.state.nests].sort()).toEqual(['trumpet', 'violin'])
  })

  it.each([1, 2, 3] as const)('retries a miss at step %i with the missed instrument against a maraca, and lets either bird be right', step => {
    const targets = new Set<Voice>()
    for (const draw of [0, .9]) {
      const example = freshBird([], () => draw, step)
      targets.add(example.target)
      expect(example.nests).toContain(example.target)
      const retry = easierBird(example, () => draw)
      expect(retry.target).toBe(example.target)
      expect([...retry.nests].sort()).toEqual([example.target, 'maraca'].sort())
      expect(audible(listen(retry, ignoreCaption))[0]![0]).toBe(draw ? 2250 : 0)
    }
    expect(targets.size).toBe(2)
  })

  it('pairs a flute with a trumpet or a violin, a violin with a trumpet, then a flute with a clarinet', () => {
    const pairs = { 1: ['flute / trumpet', 'flute / violin'], 2: ['trumpet / violin'], 3: ['clarinet / flute'] }
    for (const step of [1, 2, 3] as const) {
      const heard = new Set<string>()
      const targets = new Set<string>()
      for (let take = 0; take < 60; take++) {
        for (const draw of [0, .9]) {
          const { nests, target } = freshBird([], sequence(take / 60, draw), step)
          heard.add([...nests].sort().join(' / '))
          targets.add(target)
        }
      }
      expect([...heard].sort()).toEqual(pairs[step])
      expect([...targets].sort()).toEqual([...new Set(pairs[step].join(' / ').split(' / '))].sort())
    }
  })

  it('starts at step 1, stays between 1 and 3 and counts a new row after each move', () => {
    const trials = (text: string) => [...text].map((mark, i) =>
      ({ id: 'bird-' + i, correct: mark !== 'x', independent: mark !== 'p', guided: false }))
    for (const [text, step] of [['', 1], ['x', 1], ['o', 1], ['oo', 2], ['oxo', 1], ['ooo', 2], ['oooo', 3], ['oooooo', 3],
      ['ooox', 1], ['oooox', 2], ['ooooxoo', 3], ['opo', 2], ['opxpo', 1]] as const) {
      expect(stepOf(trials(text)), text).toBe(step)
    }
  })

  it('claims a shared note for pitched voices only, not for the maraca', () => {
    const { lesson, state, play } = stage()
    // A choice without a window is a miss, so an easier retry follows.
    lesson.choose()
    play()
    expect(state.nests).not.toContain('maraca')
    expect(state.result).toMatch(/Both birds sang [DEGAC]\..* timbre\.$/)
    for (const position of [0, 1] as const) {
      lesson.next()
      lesson.choose(position)
      play()
      expect(state.nests).toContain('maraca')
      expect(state.result).toMatch(/The call was a (flute|trumpet|violin) on [DEGAC], the other bird a maraca\. That difference is called timbre\.$/)
      expect(state.result).not.toMatch(/Both birds/)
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

describe('notes from round to round', () => {
  afterEach(() => { vi.restoreAllMocks() })

  function open(progress?: BirdProgress) {
    let cues: Cue[] = []
    const texts: string[] = []
    let saved = progress
    const garden = {
      showPair(_phase: string, _nests: Voice[], text?: Line) { texts.push(said(text) ?? '') },
      caption(text?: Line) { texts.push(said(text) ?? '') },
      ask() {}, reveal() {}, verdict() {}, result(text: Line) { texts.push(said(text)) }, slow: false,
    } as unknown as ReturnType<typeof mountGarden>
    const interruption = new Interruption({ pause() {} } as GardenAudio)
    const lesson = new BirdLesson(garden, next => { cues = next }, interruption,
      next => { saved = JSON.parse(JSON.stringify(next)) }, { go() {}, completed() {}, recalled: () => false, played() {}, answered() {} }, progress)
    // Runs the phrase up to a time and returns the one take that all its pitched calls share.
    const play = (until = Infinity) => {
      const now = cues.filter(cue => cue.at <= until)
      for (const cue of now) cue.draw?.()
      const takes = new Set(now.filter(cue => typeof cue.sound === 'object').map(takeOf))
      expect(takes.size).toBeLessThanOrEqual(1)
      return [...takes][0]
    }
    const interrupt = () => {
      interruption.pause()
      interruption.resume()
    }
    return { lesson, interrupt, play, texts, get saved() { return saved } }
  }

  // Runs one visit with many draws and checks every two rounds in a row.
  function everyRow(visit: (heard: (take?: number) => void) => void) {
    for (let seed = 1; seed <= 200; seed++) {
      let state = seed
      vi.spyOn(Math, 'random').mockImplementation(() => (state = state * 48271 % 2147483647) / 2147483647)
      const rounds: number[] = []
      visit(take => rounds.push(take!))
      expect(rounds.length).toBeGreaterThan(1)
      rounds.slice(1).forEach((take, i) => {
        const [before, after] = [rounds[i]!, take].map(round => noteOf(round).semitones)
        expect(Math.abs(after! - before!), `seed ${seed}: ${rounds}`).toBeGreaterThanOrEqual(3)
      })
    }
  }

  it('changes between the opening rounds and after an interrupted one', () => {
    everyRow(heard => {
      const { lesson, play, interrupt } = open()
      lesson.wake(false)
      heard(play(0))
      for (let i = 0; i < 3; i++) {
        interrupt()
        heard(play(0))
      }
      lesson.assist()
      play()
      lesson.next()
      heard(play(0))
      interrupt()
      const last = play()
      expect(last! % 5).toBe(0)
      heard(last)
    })
  })

  it('changes between new Find the bird rounds and after an interrupted one', () => {
    everyRow(heard => {
      const { lesson, play, interrupt } = open()
      lesson.stage()
      for (let i = 0; i < 8; i++) {
        heard(play())
        if (i % 2) interrupt()
        else {
          lesson.assist()
          play()
          lesson.next()
        }
      }
      heard(play())
    })
  })

  it('compares with the last heard round, not with one interrupted before its call', () => {
    everyRow(heard => {
      const { lesson, play } = open()
      lesson.wake(false)
      heard(play())
      // This round only opens. Its call never sounds.
      lesson.stage()
      lesson.stage()
      heard(play())
    })
  })

  it.each([1, 3, 7] as const)('changes before, after and inside a day %i review', day => {
    everyRow(heard => {
      const { lesson, play, interrupt } = open()
      lesson.stage()
      heard(play())
      lesson.recall({ day, step: 0 })
      heard(play())
      interrupt()
      heard(play())
      lesson.stage()
      heard(play())
    })
  })

  it('changes from Find the bird to Meet the birds and back', () => {
    everyRow(heard => {
      const { lesson, play } = open()
      lesson.stage()
      heard(play())
      lesson.wake(false)
      heard(play())
      lesson.stage()
      heard(play())
    })
  })

  it('changes after a reload, and keeps the saved count, step and used ids', () => {
    everyRow(heard => {
      const before = open()
      before.lesson.stage()
      heard(before.play())
      const { lesson, play } = open(before.saved)
      lesson.stage()
      heard(play())
    })
    const ids = ['bird-3', 'bird-40', 'bird-12']
    const saved = { used: ids, mastered: false, trials: ids.map(id => ({ id, correct: true, independent: true, guided: false })) }
    for (const draw of [0, 12 / 60, 40 / 60, .99]) {
      vi.spyOn(Math, 'random').mockReturnValue(draw)
      const run = open(saved)
      expect(run.lesson.count).toMatchObject({ right: 3, left: 3 })
      expect(stepOf(saved.trials)).toBe(2)
      run.lesson.stage()
      const take = run.play()!
      expect(ids).not.toContain('bird-' + take)
      expect(Math.abs(noteOf(take).semitones - noteOf(12).semitones)).toBeGreaterThanOrEqual(3)
    }
  })

  it('keeps the note through Again, Slower, the comparison and the easier retry', () => {
    for (const enter of [
      (lesson: BirdLesson) => lesson.wake(false), (lesson: BirdLesson) => lesson.stage(),
      ...([1, 3, 7] as const).map(day => (lesson: BirdLesson) => lesson.recall({ day, step: 0 })),
    ]) {
      const { lesson, play, texts } = open()
      enter(lesson)
      const take = play()
      lesson.again()
      expect(play()).toBe(take)
      lesson.again(true)
      expect(play()).toBe(take)
      expect(texts.join(' ')).not.toMatch(/\b[DEGAC]\b/)
      lesson.choose()
      expect(play()).toBe(take)
      expect(texts.at(-1)).toMatch(new RegExp(`\\b${noteOf(take!).name}\\b`))
      lesson.next()
      texts.length = 0
      expect(play()).toBe(take)
      lesson.assist()
      expect(texts.join(' ')).not.toMatch(/\b[DEGAC]\b/)
      expect(play()).toBe(take)
      expect(texts.at(-1)).toMatch(new RegExp(`\\b${noteOf(take!).name}\\b`))
    }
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
