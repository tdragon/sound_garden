import { describe, expect, it } from 'vitest'
import type { Cue, GardenAudio } from '../src/audio'
import type { mountGarden } from '../src/garden'
import type { Line } from '../src/language'
import { Interruption } from '../src/interruption'
import { BirdLesson, type BirdProgress } from '../src/lessons/birds'
import { closest, distanceOf, effectOf, freshPattern, leapOf, patterns, settling, readPhrase, readPitch, reviewBird, reviewPattern, reviewWalk } from '../src/lessons/examples'
import { onsetsOf, RhythmLesson } from '../src/lessons/rhythm'
import { PitchLesson, solution, type PitchProgress } from '../src/lessons/pitch'
import { PulseLesson } from '../src/lessons/pulse'
import { blendStages, chordStages, keyStages, pitchStages, Reviews, type BlendStage, type ChordStage, type KeyStage, type PitchStage, type Schedules, type Stage } from '../src/review'
import { BlendLesson } from '../src/lessons/blend'
import { IntervalsLesson } from '../src/lessons/intervals'
import { NotesLesson, type KeyProgress } from '../src/lessons/notes'
import { BuildLesson, ChangesLesson, MajorMinorLesson } from '../src/lessons/chords'
import { ScalesLesson } from '../src/lessons/scales'
import { SettleLesson } from '../src/lessons/settle'
import { EarLesson, type EarProgress } from '../src/lessons/tunes'
import { at, keysOpen, said, setup, tunesOpen } from './lesson'

// A visit reads the saved schedules on a controlled local date.
function calendar() {
  let saved: Schedules = {}
  let today = new Date(2026, 2, 1, 21, 30)
  return {
    get saved() { return saved },
    visit(day: number, hour = 9) {
      today = new Date(2026, 2, 1 + day, hour)
      return new Reviews(schedules => { saved = JSON.parse(JSON.stringify(schedules)) }, saved, () => today)
    },
  }
}
const due = (reviews: Reviews) => reviews.due && [reviews.due.stage, reviews.due.day]

describe('review dates', () => {
  it('sets days 1, 3 and 7 from the first completion only, across months and daylight saving', () => {
    const garden = calendar()
    garden.visit(27, 23).completed('Stage 1')
    expect(garden.saved['Stage 1']).toMatchObject({ completed: '2026-03-28', due: ['2026-03-29', '2026-03-31', '2026-04-04'] })
    garden.visit(28, 0).completed('Stage 1')
    expect(garden.saved['Stage 1']!.completed).toBe('2026-03-28')
    expect(due(garden.visit(27, 23))).toBeUndefined()
    // Minutes after midnight already count as the next day.
    expect(due(garden.visit(28, 0))).toEqual(['Stage 1', 1])
  })

  it('passes each round on its day and then has nothing left', () => {
    const garden = calendar()
    garden.visit(0).completed('Stage 1')
    for (const [day, round] of [[1,1], [3,3], [7,7]] as const) {
      expect(due(garden.visit(day - 1, 23))).toBeUndefined()
      expect(due(garden.visit(day))).toEqual(['Stage 1', round])
      expect(garden.visit(day).recalled('Stage 1', true)).toBe(false)
      expect(due(garden.visit(day, 20))).toBeUndefined()
    }
    expect(due(garden.visit(60))).toBeUndefined()
  })

  it('gives an overdue visit one round and keeps the others for later days', () => {
    const garden = calendar()
    garden.visit(0).completed('Stage 3')
    const rounds = [20, 21, 22].map(day => {
      const reviews = garden.visit(day)
      const round = due(reviews)
      reviews.recalled('Stage 3', true)
      expect(due(garden.visit(day, 22))).toBeUndefined()
      return round
    })
    expect(rounds).toEqual([['Stage 3',1], ['Stage 3',3], ['Stage 3',7]])
    expect(due(garden.visit(23))).toBeUndefined()
  })

  it('brings a missed round back next session and preserves the remaining dates', () => {
    const garden = calendar()
    garden.visit(0).completed('Stage 1')
    garden.visit(1).recalled('Stage 1', false)
    expect(garden.saved['Stage 1']!.due).toEqual(['2026-03-02', '2026-03-04', '2026-03-08'])
    expect(due(garden.visit(1, 22))).toBeUndefined()
    expect(due(garden.visit(2))).toEqual(['Stage 1', 1])
    garden.visit(2).recalled('Stage 1', true)
    expect(garden.saved['Stage 1']!.due).toEqual(['2026-03-04', '2026-03-08'])
    expect(due(garden.visit(3))).toEqual(['Stage 1', 3])
  })

  it('schedules each stage from its own completion, oldest first', () => {
    const garden = calendar()
    garden.visit(0).completed('Stage 1')
    garden.visit(2).completed('Stage 2')
    expect(due(garden.visit(4))).toEqual(['Stage 1', 1])
    garden.visit(4).recalled('Stage 1', true)
    expect(due(garden.visit(4))).toEqual(['Stage 2', 1])
  })

  it('continues the second speed after a reload and remembers a miss on the first', () => {
    const garden = calendar()
    garden.visit(0).completed('Stage 2')
    garden.visit(1).recalled('Stage 2', true)
    garden.visit(3).recalled('Stage 2', true)
    expect(garden.visit(7).recalled('Stage 2', false)).toBe(true)
    expect(garden.visit(7, 20).due).toEqual({ stage: 'Stage 2', day: 7, step: 1 })
    expect(garden.visit(7, 20).recalled('Stage 2', true)).toBe(false)
    expect(garden.visit(8).due).toEqual({ stage: 'Stage 2', day: 7, step: 0 })
  })
})

describe('review examples', () => {
  it('asks for a brief call, a violin against a trumpet, then both, always with an unheard take', () => {
    const used = ['bird-0', 'bird-1']
    const [one, three, seven] = ([1, 3, 7] as const).map(day => reviewBird(day, used, () => 0))
    expect(one).toMatchObject({ id: 'bird-2', window: 0, windowOnly: true })
    expect(three!.window).toBeUndefined()
    expect(seven!.window).toBe(0)
    for (const example of [three!, seven!]) {
      expect(example.id).toBe('bird-2')
      expect([...example.nests].sort()).toEqual(['trumpet', 'violin'])
      expect(example.nests).toContain(example.target)
    }
  })

  it('walks at new tempos, through silence, then at two contrasting speeds', () => {
    const used = ['walk-72', 'walk-90']
    for (const random of [0, .5, .99]) {
      const walk = (day: 1 | 3 | 7, step = 0) => reviewWalk({ day, step }, used, () => random)
      for (const example of [walk(1), walk(3), walk(7), walk(7, 1)]) {
        expect(used).not.toContain(example.id)
        expect(example.beats).toBe(8)
      }
      expect([walk(1).silent, walk(3).silent]).toEqual([false, true])
      expect(walk(7, 1).bpm - walk(7).bpm).toBeGreaterThanOrEqual(12)
    }
  })

  it('moves the rest, joins two rests, then transfers any new bar', () => {
    const rests = (hits: readonly boolean[]) => hits.flatMap((hit, i) => hit ? [] : [i])
    for (const random of [0, .5, .99]) {
      const used = ['rhythm-1011']
      const [one, three, seven] = ([1, 3, 7] as const).map(day => reviewPattern(day, used, () => random))
      expect([[0], [3]]).toContainEqual(rests(one!.hits))
      const [first, second] = rests(three!.hits)
      expect(second! - first!).toBe(1)
      expect([one!.single, three!.single, seven!.single]).toEqual([true, true, false])
      expect(used).not.toContain(seven!.id)
    }
  })

  it('gives every repeated name an id that neither a review nor a stage has used', () => {
    const used = ['rhythm-1011']
    for (let i = 0; i < 60; i++) {
      const random = () => (i * .37) % 1
      const { id } = i % 3 ? freshPattern(used, random) : reviewPattern(([1, 3, 7] as const)[i / 3 % 3]!, used, random)
      expect(used).not.toContain(id)
      used.push(id!)
    }
    const early = ['rhythm-1011']
    early.push(reviewPattern(1, early, () => 0).id!)
    for (let i = 0; i < 7; i++) early.push(freshPattern(early, () => 0).id!)
    expect(new Set(early.slice(1))).toEqual(new Set(patterns))
  })
})

function birds() {
  let cues: Cue[] = []
  const state = { asking: '', slow: false, result: { text: '', next: '' }, progress: undefined as BirdProgress | undefined }
  const garden = {
    showPair(_phase: string, _pair: unknown, _text: string, asking = 'nest') { state.asking = asking },
    ask() {}, reveal() {}, caption() {}, verdict() {},
    result(text: Line, next: Line) { state.result = said({ text, next }) },
    get slow() { return state.slow },
  } as unknown as ReturnType<typeof mountGarden>
  const run = setup()
  const lesson = new BirdLesson(garden, next => { cues = next }, new Interruption({ pause() {} } as GardenAudio),
    progress => { state.progress = progress }, run.host)
  function play() {
    const now = cues
    for (const cue of now) cue.draw?.()
    return now.filter(cue => cue.sound)
  }
  return { lesson, state, play, recalled: run.recalled, completed: run.completed, places: run.places }
}

describe('bird reviews', () => {
  it('starts Stage 1 reviews when the opening pair ends, also with the guide', () => {
    const run = birds()
    run.lesson.wake(false)
    run.lesson.assist()
    run.play()
    expect(run.completed).toEqual([])
    run.lesson.next()
    run.lesson.assist()
    run.play()
    expect(run.completed).toEqual(['Stage 1'])
  })

  it('finds a brief call by its window alone and saves no mastery trial', () => {
    const run = birds()
    run.lesson.recall({ day: 1, step: 0 })
    expect(run.state.asking).toBe('window')
    const [call] = run.play()
    expect(call!.sustain).toBe(250)
    run.lesson.choose(undefined, call!.at ? 1 : 0)
    run.play()
    expect(run.recalled).toEqual([{ stage: 'Stage 1', success: true }])
    expect(run.state.progress).toMatchObject({ trials: [], used: [expect.stringMatching(/^bird-/)] })
    expect(run.state.result).toMatchObject({ text: expect.stringMatching(/held silence\. The bird sang [DEGAC]\.$/), next: 'Find the bird' })
    run.lesson.next()
    expect(run.places.at(-1)!.place).toBe('Stage 1')
  })

  it.each([1, 3, 7] as const)('compares a day %i miss, offers an easier retry and records only the miss', day => {
    const run = birds()
    run.lesson.recall({ day, step: 0 })
    const heard = run.play()
    const window = day === 3 ? undefined : heard[0]!.at ? 1 : 0
    // Wrong on purpose: the other window, or neither nest.
    run.lesson.choose(undefined, window === undefined ? undefined : window ? 0 : 1)
    expect(run.play().length).toBeGreaterThan(0)
    expect(run.state.result.next).toBe('Easier retry')
    run.lesson.next()
    run.play()
    run.lesson.assist()
    run.play()
    expect(run.state.result.next).toBe('Find the bird')
    expect(run.state.result.text).toMatch(day === 1 ? /The bird sang [DEGAC]\.$/ : /a (violin|trumpet) on [DEGAC], the other bird a maraca\./)
    expect(run.recalled).toEqual([{ stage: 'Stage 1', success: false }])
    expect(run.state.progress!.trials).toEqual([])
  })

  it('leaves a guided review open and replaces a heard example after an interruption', () => {
    const run = birds()
    run.lesson.recall({ day: 7, step: 0 })
    run.play()
    run.lesson.restart(true)
    expect(new Set(run.state.progress!.used).size).toBe(2)
    expect(run.recalled).toEqual([])
    run.lesson.assist()
    run.play()
    expect(run.recalled).toEqual([{ stage: 'Stage 1', success: false }])
  })

  // Answers the open day 1 review with the window that held the call.
  function right(run: ReturnType<typeof birds>) {
    const [call] = run.play()
    run.lesson.choose(undefined, call!.at ? 1 : 0)
  }

  it.each(['Again', 'Slower', 'slow at the start'])('keeps the round open for a right answer after %s', help => {
    const run = birds()
    run.state.slow = help === 'slow at the start'
    run.lesson.recall({ day: 1, step: 0 })
    if (help !== 'slow at the start') {
      run.play()
      run.state.slow = help === 'Slower'
      run.lesson.again(help === 'Slower')
    }
    right(run)
    run.play()
    expect(run.recalled).toEqual([{ stage: 'Stage 1', success: false }])
    expect(run.state.result.next).not.toBe('Easier retry')
  })

  it('passes after hearing a nest, after a new example and when Again follows the answer', () => {
    const run = birds()
    run.lesson.recall({ day: 3, step: 0 })
    const heard = run.play()
    run.lesson.audition('violin')
    const [target, , left] = heard.map(cue => JSON.stringify(cue.sound))
    run.lesson.choose(target === left ? 0 : 1)
    run.lesson.again()
    run.play()
    expect(run.recalled).toEqual([{ stage: 'Stage 1', success: true }])

    const interrupted = birds()
    interrupted.lesson.recall({ day: 1, step: 0 })
    interrupted.play()
    interrupted.lesson.again()
    interrupted.lesson.restart(true)
    right(interrupted)
    expect(interrupted.recalled).toEqual([{ stage: 'Stage 1', success: true }])
  })
})

// The practice walk of Keep the beat is already answered.
function walking(correction?: number) {
  const run = setup(correction)
  if (correction === undefined) run.state.correction = undefined
  const lesson = new PulseLesson(run.garden, run.host, run.interruption, run.save, { used: ['walk-80'], trials: [] })
  function answer(skip = 0) {
    const beat = 60000 / Number(run.state.progress!.used.at(-1)!.slice(5, 7))
    return run.play(Array.from({ length: 8 - skip }, (_, i) => (4 + i) * beat))
  }
  return { ...run, lesson, answer }
}

describe('pulse reviews', () => {
  it('starts Stage 2 reviews after a completed walk, a guided walk or an unscored one, not after a miss', () => {
    const scored = walking(0)
    scored.lesson.open()
    scored.play([3000, 3750, 4500, 5250])
    expect(scored.completed).toEqual([])
    scored.lesson.stage()
    scored.answer(4)
    expect(scored.completed).toEqual([])
    scored.play()
    scored.lesson.stage()
    scored.answer()
    expect(scored.completed as Stage[]).toEqual(['Stage 2'])

    const guided = walking(0)
    guided.lesson.stage()
    guided.lesson.assist()
    guided.play()
    expect(guided.completed).toEqual(['Stage 2'])

    const unscored = walking()
    unscored.lesson.stage()
    unscored.play()
    expect(unscored.completed).toEqual([])
    unscored.play()
    unscored.lesson.stage()
    unscored.answer()
    expect(unscored.completed).toEqual(['Stage 2'])
  })

  it('the practice walk sets the dates by the same rule', () => {
    const run = setup(0)
    const lesson = new PulseLesson(run.garden, run.host, run.interruption, run.save)
    lesson.stage()
    run.play([3000])
    expect(run.completed).toEqual([])
    lesson.tryAgain()
    run.play(Array.from({ length: 8 }, (_, i) => (4 + i) * 750))
    expect(run.completed).toEqual(['Stage 2'])
  })

  it('keeps going through four silent steps on day 3', () => {
    const run = walking(0)
    run.lesson.recall({ day: 3, step: 0 })
    expect(run.answer().filter(cue => cue.sound === 'step')).toHaveLength(8)
    expect(run.recalled).toEqual([{ stage: 'Stage 2', success: true }])
    expect(run.state.progress!.trials).toEqual([])
  })

  it('goes from the first speed to the second and from a miss to the easier walk', () => {
    const run = walking(0)
    run.state.more = true
    run.lesson.recall({ day: 7, step: 0 })
    run.answer(3)
    run.play()
    expect(run.state.result.next).toBe('Easier walk')
    run.lesson.next()
    run.play([4, 5, 6, 7].map(step => step * 60000 / 70))
    expect(run.recalled).toEqual([{ stage: 'Stage 2', success: false }])
    expect(run.state.result.next).toBe('Next walk')
    run.lesson.next()
    expect(run.places.at(-1)!.place).toBe('Review')
  })

  it('does not finish a round nobody tapped when timing is unavailable, and records no miss when somebody did', () => {
    const run = walking()
    run.lesson.recall({ day: 1, step: 0 })
    run.play()
    run.play()
    expect(run.recalled).toEqual([])
    expect(run.state.result).toMatchObject({ next: 'Next walk', onward: undefined })
    run.lesson.tryAgain()
    expect(run.state.progress!.used).toHaveLength(2)
    run.play()
    run.play()
    expect(run.recalled).toEqual([])
    run.lesson.next()
    expect(run.places).toEqual([])
    expect(new Set(run.state.progress!.used).size).toBe(3)
    run.answer()
    expect(run.recalled).toEqual([{ stage: 'Stage 2', success: true }])
  })

  it('tries the same missed walk again without a second recorded answer', () => {
    for (const replayed of [false, true]) {
      const run = walking(0)
      run.lesson.recall({ day: 1, step: 0 })
      run.answer(3)
      if (replayed) run.play()
      run.lesson.tryAgain()
      run.answer()
      expect(run.state.verdict).toBe('Right')
      expect(run.state.progress).toMatchObject({ used: ['walk-80', expect.any(String)], trials: [] })
      expect(run.recalled).toEqual([{ stage: 'Stage 2', success: false }])
      expect(run.state.result.next).toBe('Keep the beat')
    }
  })

  it('leads an unscored review on to its second walk, then to the level', () => {
    const run = walking()
    for (const [more, next] of [[true, 'Next walk'], [false, 'Keep the beat']] as const) {
      run.state.more = more
      run.lesson.recall({ day: 7, step: more ? 0 : 1 })
      run.answer()
      run.play()
      expect(run.state.result).toMatchObject({ next, onward: undefined })
    }
  })

  it('keeps the round open after a replayed first walk and starts the second without the mark', () => {
    const run = walking(0)
    run.state.more = true
    run.lesson.recall({ day: 7, step: 0 })
    run.lesson.again()
    run.answer()
    expect(run.state.result).toMatchObject({ text: expect.stringContaining('You walked with the beetle.'), next: 'Next walk' })
    run.lesson.recall({ day: 7, step: 1 })
    run.answer()
    expect(run.recalled.map(answer => answer.success)).toEqual([false, true])
  })

  it('finishes a replayed walk that cannot be judged', () => {
    const run = walking()
    run.lesson.recall({ day: 1, step: 0 })
    run.lesson.again()
    run.answer()
    expect(run.recalled).toEqual([{ stage: 'Stage 2', success: true }])
  })
})

describe('rhythm reviews', () => {
  const steps = (id: string) => onsetsOf([...id.slice(7, 11)].map(step => step === '1'))

  // Opens a day 1 review and answers its latest example correctly.
  function reviewing(slow = false, timed = true) {
    const run = setup(0)
    if (!timed) run.state.correction = undefined
    run.state.slow = slow
    const lesson = new RhythmLesson(run.garden, run.host, run.interruption, run.save)
    lesson.recall({ day: 1, step: 0 })
    const right = (lead = 0) => {
      const scale = run.state.slow ? 2 : 1
      run.play(steps(run.state.progress!.used.at(-1)!).map(step => (lead + 6000 + step * 750) * scale))
      expect(run.state.result.text).toBe('You kept the rhythm and its rests.')
    }
    return { ...run, lesson, right }
  }

  it.each(['Again', 'Slower', 'Slower and back', 'Footsteps', 'slow at the start'])(
    'keeps the round open for a right answer after %s', help => {
      const run = reviewing(help === 'slow at the start')
      if (help === 'Again') run.lesson.again()
      if (help.startsWith('Slower')) {
        run.state.slow = true
        run.lesson.again(true)
      }
      if (help === 'Slower and back') {
        run.state.slow = false
        run.lesson.again(true)
      }
      if (help === 'Footsteps') run.lesson.footsteps()
      run.right(help === 'Footsteps' ? 6000 : 0)
      expect(run.recalled).toEqual([{ stage: 'Stage 3', success: false }])
    })

  it('passes with a new example after an interruption, and Again or Slower after the answer changes nothing', () => {
    const run = reviewing()
    run.lesson.again()
    run.play([], 3000)
    run.lesson.restart(true)
    // An interrupted example starts again with a four-step count-in.
    run.right(3000)
    expect(run.recalled).toEqual([{ stage: 'Stage 3', success: true }])
    run.lesson.again()
    run.play()
    run.state.slow = true
    run.lesson.again(true)
    run.right()
    expect(run.recalled).toEqual([{ stage: 'Stage 3', success: true }])
  })

  it('echoes the moved rest once at 80 bpm and carries the day 7 bar to 100 bpm without a new model', () => {
    const run = setup(0)
    const lesson = new RhythmLesson(run.garden, run.host, run.interruption, run.save)
    lesson.recall({ day: 1, step: 0 })
    const one = steps(run.state.progress!.used[0]!)
    const heard = run.play(one.map(step => 6000 + step * 750))
    expect(at(heard, 'step')).toHaveLength(12)
    expect(run.state.result).toMatchObject({ text: 'You kept the rhythm and its rests.', next: 'Echo the rhythm' })

    lesson.recall({ day: 7, step: 0 })
    const seven = steps(run.state.progress!.used[1]!)
    const both = run.play([...seven.map(step => 6000 + step * 750), ...seven.map(step => 11400 + step * 600)])
    expect(at(both, 'knock')).toEqual(seven.map(step => step * 750))
    expect(run.recalled).toEqual([{ stage: 'Stage 3', success: true }, { stage: 'Stage 3', success: true }])
    expect(run.state.progress!.trials).toEqual([])
    expect(run.completed).toEqual([])
  })

  it('tries the same missed bar again without a second recorded answer', () => {
    for (const replayed of [false, true]) {
      const run = reviewing()
      run.play()
      if (replayed) run.play()
      run.lesson.tryAgain()
      run.right()
      expect(run.state.progress).toMatchObject({ used: [expect.any(String)], trials: [] })
      expect(run.recalled).toEqual([{ stage: 'Stage 3', success: false }])
      expect(run.state.result.next).toBe('Echo the rhythm')
    }
  })

  it('repeats an unanswered bar with Try again and brings a new one with Next rhythm', () => {
    const run = reviewing(false, false)
    run.play()
    run.play()
    expect(run.state.result).toMatchObject({ next: 'Next rhythm', onward: undefined })
    run.lesson.tryAgain()
    expect(run.state.progress!.used).toHaveLength(1)
    run.play()
    run.play()
    expect(run.recalled).toEqual([])
    run.lesson.next()
    expect(run.places).toEqual([])
    expect(new Set(run.state.progress!.used).size).toBe(2)
    run.play([6000])
    expect(run.recalled).toEqual([{ stage: 'Stage 3', success: true }])
  })

  it('keeps the round open for a right answer after Try again on an unanswered bar', () => {
    const run = reviewing(false, false)
    run.play()
    run.play()
    run.state.correction = 0
    run.lesson.tryAgain()
    run.right()
    expect(run.recalled).toEqual([{ stage: 'Stage 3', success: false }])
  })

  it('offers two steps at a time after a miss and accepts stepwise entry without timing', () => {
    const run = setup(0)
    const lesson = new RhythmLesson(run.garden, run.host, run.interruption, run.save)
    lesson.recall({ day: 3, step: 0 })
    run.play()
    run.play()
    expect(run.state.result.next).toBe('Two steps at a time')
    expect(run.recalled).toEqual([{ stage: 'Stage 3', success: false }])
    lesson.next()
    run.play()
    run.play()
    expect(run.state.result.next).toBe('Echo the rhythm')
    expect(run.recalled).toHaveLength(1)

    run.state.correction = undefined
    lesson.recall({ day: 3, step: 0 })
    lesson.stepwise()
    run.play()
    run.state.enter!([true, false, false, true])
    expect(run.recalled.at(-1)).toEqual({ stage: 'Stage 3', success: true })
  })
})

describe('reviews of the pitch games', () => {
  // Opens the review that is due, or a new round, and answers it. Returns the notes that sounded.
  function visit(garden: ReturnType<typeof calendar>, day: number, stage: PitchStage, how: 'right' | 'wrong' | 'guided' | 'again') {
    const reviews = garden.visit(day)
    const review = reviews.due
    let cues: Cue[] = []
    let progress: PitchProgress
    const none = () => {}
    const lesson = new PitchLesson(stage, {
      showPair: none, showBoard: none, ask: none, caption: none, verdict: none, picture: none, result: none, slow: false,
    }, next => { cues = next }, new Interruption({ pause() {} } as GardenAudio), saved => { progress = saved }, {
      go: none, completed: name => reviews.completed(name), recalled: (name, success) => reviews.recalled(name, success), answered: none,
    })
    const listen = () => cues.flatMap(cue => {
      cue.draw?.()
      return typeof cue.sound === 'object' && 'pitch' in cue.sound ? [cue.sound.pitch] : []
    })
    if (review) lesson.recall(review)
    else lesson.stage()
    const notes = listen()
    if (how === 'guided') lesson.assist()
    else {
      if (how === 'again') lesson.again()
      const right = solution(stage, readPitch(progress!.used.at(-1)!))
      const wrong = stage === 'Follow the tune' ? right.map(move => move ? -move : 1) : stage === 'Order the notes' ? [...right].reverse() : [1 - right[0]!]
      lesson.confirm(how === 'wrong' ? wrong : right)
    }
    listen()
    expect(progress!.trials).toHaveLength(review ? 0 : 1)
    return { review: review && [review.stage, review.day], notes }
  }
  const moves = (notes: number[]) => notes.slice(1).map((note, i) => Math.sign(note - notes[i]!))
  const gap = (notes: number[]) => Math.abs(notes[1]! - notes[0]!)
  const gaps = (notes: number[]) => [...notes].sort((a, b) => a - b).map((note, i, all) => note - (all[i - 1] ?? note)).slice(1)
  const rounds: Record<PitchStage, Record<1 | 3 | 7, (notes: number[]) => boolean>> = {
    'Higher or lower': {
      1: notes => [7, 12].includes(gap(notes)), 3: notes => [3, 4].includes(gap(notes)), 7: notes => [1, 2].includes(gap(notes)),
    },
    'Order the notes': {
      1: notes => notes.length === 3 && Math.min(...gaps(notes)) >= 4,
      3: notes => notes.length === 3 && Math.min(...gaps(notes)) <= 3, 7: notes => notes.length === 4,
    },
    'Follow the tune': {
      1: notes => moves(notes).includes(1), 3: notes => moves(notes).includes(0),
      7: notes => moves(notes)[0]! * moves(notes)[1]! === -1,
    },
  }

  it.each(pitchStages)('%s sets its dates after the first round that is not a miss and asks for the right notes', stage => {
    for (let round = 0; round < 40; round++) {
      const garden = calendar()
      visit(garden, 0, stage, 'wrong')
      expect(garden.saved[stage]).toBeUndefined()
      // A guided round counts, as in Keep the beat.
      visit(garden, 0, stage, round % 2 ? 'guided' : 'right')
      expect(garden.saved[stage]).toMatchObject({ completed: '2026-03-01', due: ['2026-03-02', '2026-03-04', '2026-03-08'] })
      for (const day of [1, 3, 7] as const) {
        const { review, notes } = visit(garden, day, stage, 'right')
        expect(review).toEqual([stage, day])
        expect(rounds[stage][day](notes), `${stage} ${day}: ${notes}`).toBe(true)
      }
      expect(garden.visit(60).due).toBeUndefined()
    }
  })

  it.each(pitchStages)('%s brings a review back the next day after a miss or help', stage => {
    const garden = calendar()
    visit(garden, 0, stage, 'right')
    for (const [day, how] of [[1, 'wrong'], [2, 'guided'], [3, 'again']] as const) {
      expect(visit(garden, day, stage, how).review).toEqual([stage, 1])
      expect(garden.visit(day, 22).due).toBeUndefined()
      expect(garden.saved[stage]!.due).toHaveLength(3)
    }
    expect(visit(garden, 4, stage, 'right').review).toEqual([stage, 1])
    expect(due(garden.visit(5))).toEqual([stage, 3])
  })

  it('offers only the oldest due review of all levels', () => {
    const garden = calendar()
    garden.visit(0).completed('Follow the tune')
    garden.visit(1).completed('Stage 1')
    expect(due(garden.visit(9))).toEqual(['Follow the tune', 1])
  })
})

describe('reviews of the piano levels', () => {
  const letters: Record<number, string> = { 60: 'C', 62: 'D', 64: 'E', 65: 'F', 67: 'G' }

  // Opens what is due, or the next round of the level, and answers it. Returns the notes that sounded first.
  function visit(garden: ReturnType<typeof calendar>, day: number, stage: KeyStage, how: 'right' | 'wrong' | 'guided' | 'again', taught = 5) {
    const reviews = garden.visit(day)
    const review = reviews.due
    const progress = { used: [], trials: [], second: [], mastered: false, taught }
    const { lesson, state, listen, confirm } = keysOpen((view, play, interruption, save, host) => stage === 'Intervals' ?
      new IntervalsLesson(view, play, interruption, save, host, progress) : new NotesLesson(view, play, interruption, save, host, progress), reviews)
    if (review) lesson.recall(review)
    else lesson.stage()
    const notes = listen().map(({ pitch }) => pitch)
    if (how === 'guided') {
      lesson.assist()
      listen()
      return { review, notes, asked: [] }
    }
    if (how === 'again') lesson.again()
    const asked = []
    for (let i = 1; !state.verdict; i++) {
      const { names, places, shown } = state.view!
      asked.push([names && 'name', places && 'place', shown && 'staff'].filter(Boolean).join(' '))
      const pitch = shown ?? notes[i]!
      const name = stage === 'Intervals' ? leapOf(notes) : letters[pitch]
      confirm({ key: how === 'wrong' ? 60 : pitch, ...names && { name }, ...places && { place: pitch } })
    }
    expect(state.verdict).toBe(how === 'wrong' ? 'Not quite' : 'Right')
    return { review, notes, asked }
  }

  it.each(keyStages)('%s sets its dates after the first round that is not a miss, practice and help included', stage => {
    for (const [how, taught] of [['right', 5], ['guided', 5], ['again', 5], ['right', 0]] as const) {
      const garden = calendar()
      // The mystery note is never middle C.
      visit(garden, 0, stage, 'wrong', taught)
      expect(garden.saved[stage]).toBeUndefined()
      visit(garden, 0, stage, how, taught)
      expect(garden.saved[stage]).toMatchObject({ completed: '2026-03-01', due: ['2026-03-02', '2026-03-04', '2026-03-08'] })
    }
  })

  it('Named notes asks for D, then F and G, then one heard and one written note', () => {
    for (let round = 0; round < 20; round++) {
      const garden = calendar()
      visit(garden, 0, 'Named notes', 'right')
      const one = visit(garden, 1, 'Named notes', 'right')
      expect([one.review, one.notes, one.asked]).toEqual([{ stage: 'Named notes', day: 1, step: 0 }, [60, 62], ['name place']])
      const three = visit(garden, 3, 'Named notes', 'right')
      expect([three.review!.day, three.notes[0], three.notes.slice(1).sort(), three.asked]).toEqual([3, 60, [65, 67], ['name place', 'name place']])
      const seven = visit(garden, 7, 'Named notes', 'right')
      expect([seven.review!.day, seven.notes.length, seven.asked]).toEqual([7, 2, ['place', 'staff']])
      expect(garden.visit(60).due).toBeUndefined()
    }
  })

  it('Intervals asks for a major second, a perfect fifth from another note, then two leaps in the high octave', () => {
    for (let round = 0; round < 20; round++) {
      const garden = calendar()
      visit(garden, 0, 'Intervals', 'right')
      const one = visit(garden, 1, 'Intervals', 'right')
      expect([one.review!.day, leapOf(one.notes), one.asked]).toEqual([1, 'major second', ['name']])
      const three = visit(garden, 3, 'Intervals', 'right')
      expect([three.review!.day, leapOf(three.notes), three.notes[0] === 60]).toEqual([3, 'perfect fifth', false])
      for (const step of [0, 1]) {
        const seven = visit(garden, 7, 'Intervals', 'right')
        expect(seven.review).toEqual({ stage: 'Intervals', day: 7, step })
        expect(Math.min(...seven.notes)).toBeGreaterThanOrEqual(72)
      }
      expect(garden.visit(60).due).toBeUndefined()
    }
  })

  it.each(keyStages)('%s brings a review back the next day after a miss or help', stage => {
    const garden = calendar()
    visit(garden, 0, stage, 'right')
    for (const [day, how] of [[1, 'wrong'], [2, 'guided'], [3, 'again']] as const) {
      expect(visit(garden, day, stage, how).review).toEqual({ stage, day: 1, step: 0 })
      expect(garden.visit(day, 22).due).toBeUndefined()
      expect(garden.saved[stage]!.due).toHaveLength(3)
    }
    expect(visit(garden, 4, stage, 'right').review!.day).toBe(1)
    expect(due(garden.visit(5))).toEqual([stage, 3])
  })
})

describe('reviews of Blend or clash and Settle the clash', () => {
  // Opens what is due, or a round of the game, and answers it. Returns the distance of the asked pair.
  function visit(garden: ReturnType<typeof calendar>, day: number, stage: BlendStage, how: 'right' | 'wrong' | 'guided' | 'again') {
    const reviews = garden.visit(day)
    const review = reviews.due
    const { lesson, state, listen, confirm } = keysOpen((view, play, interruption, save, host) => stage === 'Blend or clash' ?
      new BlendLesson(view, play, interruption, save, host) : new SettleLesson(view, play, interruption, save, host), reviews)
    if (review) lesson.recall(review)
    else lesson.stage()
    const [one, two] = listen().slice(-2).map(({ pitch }) => pitch) as [number, number]
    if (how === 'guided') {
      lesson.assist()
      listen()
    } else {
      if (how === 'again') lesson.again()
      const wrong = how === 'wrong'
      if (stage === 'Blend or clash') confirm({ name: (effectOf(one, two) === 'blend') === wrong ? 'clash' : 'blend' })
      else confirm({ key: wrong ? two : closest(settling(one), two) })
      expect(state.verdict).toBe(wrong ? 'Not quite' : 'Right')
    }
    // A review adds no answer to the game.
    if (review) expect([lesson.count.left, state.result.count]).toEqual([6, "Review: this does not change the level's count."])
    return { review: review && [review.stage, review.day], distance: distanceOf(one, two) }
  }
  const asked: Record<BlendStage, Record<1 | 3 | 7, readonly string[]>> = {
    'Blend or clash': {
      1: ['octave', 'perfect fifth', 'minor second'], 3: ['major third', 'major sixth', 'major second', 'major seventh'],
      7: ['minor third', 'minor sixth', 'major second', 'tritone'],
    },
    'Settle the clash': { 1: ['minor second'], 3: ['major second', 'major seventh'], 7: ['tritone'] },
  }

  it.each(blendStages)('%s sets its dates after the first round that is not a miss and asks for the right pairs', stage => {
    for (let round = 0; round < 40; round++) {
      const garden = calendar()
      visit(garden, 0, stage, 'wrong')
      expect(garden.saved[stage]).toBeUndefined()
      visit(garden, 0, stage, round % 2 ? 'guided' : 'right')
      expect(garden.saved[stage]).toMatchObject({ completed: '2026-03-01', due: ['2026-03-02', '2026-03-04', '2026-03-08'] })
      for (const day of [1, 3, 7] as const) {
        const { review, distance } = visit(garden, day, stage, 'right')
        expect(review).toEqual([stage, day])
        expect(asked[stage][day]).toContain(distance)
      }
      expect(garden.visit(60).due).toBeUndefined()
    }
  })

  it.each(blendStages)('%s brings a review back the next day after a miss or help', stage => {
    const garden = calendar()
    visit(garden, 0, stage, 'right')
    for (const [day, how] of [[1, 'wrong'], [2, 'guided'], [3, 'again']] as const) {
      expect(visit(garden, day, stage, how).review).toEqual([stage, 1])
      expect(garden.visit(day, 22).due).toBeUndefined()
      expect(garden.saved[stage]!.due).toHaveLength(3)
    }
    expect(visit(garden, 4, stage, 'right').review).toEqual([stage, 1])
    expect(due(garden.visit(5))).toEqual([stage, 3])
  })
})

describe('reviews of Scales and the chord games', () => {
  const games = { Scales: ScalesLesson, 'Major or minor': MajorMinorLesson, 'Build the chord': BuildLesson, 'Chord changes': ChangesLesson }

  // Opens what is due, or a round of the game, and answers it.
  function visit(garden: ReturnType<typeof calendar>, day: number, stage: ChordStage, how: 'right' | 'wrong' | 'guided' | 'again', used: string[] = []) {
    const reviews = garden.visit(day)
    const review = reviews.due
    const { lesson, state, listen } = keysOpen<KeyProgress>((view, play, interruption, save, host) =>
      new games[stage](view, play, interruption, save, host, { used, trials: [], mastered: false, taught: 2 }), reviews)
    if (review) lesson.recall(review)
    else lesson.stage()
    const heard = listen()
    const times = new Set(state.cues.filter(cue => cue.sound).map(cue => cue.at)).size
    const [first, ...rest] = state.saved!.used.at(-1)!.split('/')[0]!.split('-').slice(1).map(Number) as [number, ...number[]]
    const asked = []
    if (how === 'guided') {
      lesson.assist()
      listen()
    } else {
      if (how === 'again') {
        lesson.again()
        listen()
      }
      const wrong = how === 'wrong'
      while (!state.verdict) {
        const { names, several } = state.view!
        asked.push(names ? 'name' : several!.places.map(place => place === undefined ? '?' : '-').join(''))
        const major = [first, ...rest].some(note => note - first === 4)
        const keys = stage === 'Chord changes' ? rest : [first, ...rest]
        lesson.confirm(names ? { name: major !== wrong ? 'major' : 'minor' } : { keys: wrong ? keys.map((key, i) => i === 1 ? key + 1 : key) : keys })
      }
      expect(state.verdict).toBe(wrong ? 'Not quite' : 'Right')
      listen()
    }
    // A review adds no answer to the game and opens no length.
    if (review) expect([lesson.count.right, state.saved!.trials, state.result.count]).toEqual([0, [], "Review: this does not change the level's count."])
    return { review: review && [review.stage, review.day], first, rest, asked, times, heard: heard.length }
  }

  // What each review plays and asks. The number of moments with sound tells single notes from chords.
  const expected: Record<ChordStage, Record<1 | 3 | 7, { heard: number, times: number, asked: string[] }>> = {
    Scales: { 1: { heard: 3, times: 3, asked: ['name'] }, 3: { heard: 8, times: 8, asked: ['-----??-'] }, 7: { heard: 8, times: 8, asked: ['name', '????????'] } },
    'Major or minor': { 1: { heard: 6, times: 4, asked: ['name'] }, 3: { heard: 6, times: 2, asked: ['name'] }, 7: { heard: 6, times: 2, asked: ['name'] } },
    'Build the chord': { 1: { heard: 6, times: 4, asked: ['-?-'] }, 3: { heard: 6, times: 4, asked: ['-??'] }, 7: { heard: 6, times: 2, asked: ['-??'] } },
    'Chord changes': { 1: { heard: 9, times: 3, asked: ['??'] }, 3: { heard: 12, times: 4, asked: ['???'] }, 7: { heard: 15, times: 5, asked: ['????'] } },
  }

  it.each(chordStages)('%s sets its dates after the first round that is not a miss and asks the right exercises', stage => {
    for (let round = 0; round < 20; round++) {
      const garden = calendar()
      visit(garden, 0, stage, 'wrong')
      expect(garden.saved[stage]).toBeUndefined()
      visit(garden, 0, stage, round % 2 ? 'guided' : 'right')
      expect(garden.saved[stage]).toMatchObject({ completed: '2026-03-01', due: ['2026-03-02', '2026-03-04', '2026-03-08'] })
      for (const day of [1, 3, 7] as const) {
        const { review, first, asked, times, heard } = visit(garden, day, stage, 'right')
        expect(review).toEqual([stage, day])
        expect({ heard, times, asked }).toEqual(expected[stage][day])
        if (stage === 'Major or minor' || stage === 'Build the chord') expect([60, 65, 67].includes(first)).toBe(day !== 7)
      }
      expect(garden.visit(60).due).toBeUndefined()
    }
  })

  it.each(chordStages)('%s sets its dates after a right easier retry, and Scales after a warm-up round too', stage => {
    for (const taught of stage === 'Scales' ? [0, 2] : [2]) for (const retry of [false, true]) {
      if (!retry && taught) continue
      const garden = calendar()
      const { lesson, state, listen } = keysOpen<KeyProgress>((view, play, interruption, save, host) =>
        new games[stage](view, play, interruption, save, host, { used: [], trials: [], mastered: false, taught }), garden.visit(0))
      const answer = (right: boolean) => {
        listen()
        const [first, ...rest] = state.saved!.used.at(-1)!.split('/')[0]!.split('-').slice(1).map(Number) as [number, ...number[]]
        const keys = stage === 'Chord changes' ? rest : [first, ...rest]
        while (!state.verdict) {
          lesson.confirm(state.view!.names ? { name: rest.includes(first + 4) === right ? 'major' : 'minor' } : { keys: right ? keys : keys.map((key, i) => i === 1 ? key + 1 : key) })
        }
        listen()
      }
      lesson.stage()
      if (retry) {
        answer(false)
        expect(garden.saved[stage]).toBeUndefined()
        lesson.next()
      }
      answer(true)
      expect(state.verdict).toBe('Right')
      expect(garden.saved[stage]).toMatchObject({ completed: '2026-03-01', due: ['2026-03-02', '2026-03-04', '2026-03-08'] })
    }
  })

  it('Scales starts its last review on a first note that no round had', () => {
    const used = Array.from({ length: 12 }, (_, i) => `scale-${60 + i}`).filter(id => id !== 'scale-66')
    for (let round = 0; round < 5; round++) {
      const garden = calendar()
      garden.visit(0).completed('Scales')
      for (const day of [1, 3]) garden.visit(day).recalled('Scales', true)
      expect(visit(garden, 7, 'Scales', 'right', used).first).toBe(66)
    }
  })

  it.each(chordStages)('%s brings a review back the next day after a miss or help', stage => {
    const garden = calendar()
    visit(garden, 0, stage, 'right')
    for (const [day, how] of [[1, 'wrong'], [2, 'guided'], [3, 'again']] as const) {
      expect(visit(garden, day, stage, how).review).toEqual([stage, 1])
      expect(garden.visit(day, 22).due).toBeUndefined()
      expect(garden.saved[stage]!.due).toHaveLength(3)
    }
    expect(visit(garden, 4, stage, 'right').review).toEqual([stage, 1])
    expect(due(garden.visit(5))).toEqual([stage, 3])
  })
})

describe('reviews of Tune by ear', () => {
  type How = 'right' | 'wrong' | 'guided' | 'again'
  // One take on a day: the open review, or a counted round while none is due.
  function visit(garden: ReturnType<typeof calendar>, day: number, how: How, correction: number | null = 0) {
    const reviews = garden.visit(day)
    const review = reviews.due
    const { lesson, state, play, perform } = tunesOpen<EarProgress, EarLesson>((view, host, interruption, save) =>
      new EarLesson(view, host, interruption, save, { used: ['known-60', 'known-60/2'], trials: [], mastered: false, taught: 2 }), correction, reviews)
    if (review) lesson.recall(review)
    else lesson.stage()
    const { notes } = readPhrase(state.saved!.used.at(-1)!, 'flute')
    if (how === 'again') lesson.again()
    if (how === 'guided') lesson.assist()
    play()
    perform(how === 'wrong' ? notes.slice(0, -1) : notes)
    if (correction === null) lesson.take()
    play()
    return { review: review && [review.stage, review.day], pitches: notes.map(({ pitch }) => pitch), state }
  }
  const twinkle = [60, 60, 67, 67, 69, 69, 67]

  it('sets its dates after the first right take and asks for the opening, the opening from F and a new ending', () => {
    const garden = calendar()
    visit(garden, 0, 'wrong')
    expect(garden.saved['Tune by ear']).toBeUndefined()
    visit(garden, 0, 'right')
    expect(garden.saved['Tune by ear']).toMatchObject({ completed: '2026-03-01', due: ['2026-03-02', '2026-03-04', '2026-03-08'] })
    expect(visit(garden, 1, 'right')).toMatchObject({ review: ['Tune by ear', 1], pitches: twinkle })
    expect(visit(garden, 3, 'right')).toMatchObject({ review: ['Tune by ear', 3], pitches: twinkle.map(pitch => pitch + 5) })
    const last = visit(garden, 7, 'right')
    expect(last.review).toEqual(['Tune by ear', 7])
    // The first bar stays, the second one ends in a new way.
    const moved = last.pitches.map(pitch => pitch - last.pitches[0]! + 60)
    expect(moved.slice(0, 4)).toEqual(twinkle.slice(0, 4))
    expect(moved).not.toEqual(twinkle)
    expect(garden.visit(60).due).toBeUndefined()
  })

  it('brings a review back the next day after a miss or help', () => {
    const garden = calendar()
    visit(garden, 0, 'right')
    for (const [day, how] of [[1, 'wrong'], [2, 'guided'], [3, 'again']] as const) {
      expect(visit(garden, day, how).review).toEqual(['Tune by ear', 1])
      expect(garden.visit(day, 22).due).toBeUndefined()
      expect(garden.saved['Tune by ear']!.due).toHaveLength(3)
    }
    expect(visit(garden, 4, 'right').review).toEqual(['Tune by ear', 1])
    expect(due(garden.visit(5))).toEqual(['Tune by ear', 3])
  })

  it('is finished by a right take that was judged on its notes only', () => {
    const garden = calendar()
    visit(garden, 0, 'right', null)
    expect(visit(garden, 1, 'right', null).state.recalled).toEqual([true])
    expect(due(garden.visit(3))).toEqual(['Tune by ear', 3])
  })

  describe.each([[1, 3], [3, 7]] as const)('an interrupted review of day %i', (day, following) => {
    // A garden where this review is due, and one lesson that stays open.
    function open() {
      const garden = calendar()
      visit(garden, 0, 'right')
      if (day === 3) visit(garden, 1, 'right')
      let reviews = garden.visit(day)
      let today = new Date(2026, 2, 1 + day, 9)
      const opened = tunesOpen<EarProgress, EarLesson>((view, host, interruption, save) =>
        new EarLesson(view, host, interruption, save, { used: ['known-60', 'known-60/2'], trials: [], mastered: false, taught: 2 }, () => today),
      0, { completed: stage => reviews.completed(stage), recalled: (stage, success) => reviews.recalled(stage, success) })
      const { lesson, state, play, perform, interruption } = opened
      return {
        ...opened, garden,
        recall() { lesson.recall(reviews.due!, true) },
        later(on: number) {
          reviews = garden.visit(on)
          today = new Date(2026, 2, 1 + on, 9)
        },
        // The second note is on beat 2, after a count-in of four beats at most.
        pause() {
          play([], (state.slow ? 1500 : 750) * 5.5)
          interruption.pause()
          interruption.resume()
        },
        answer() {
          play()
          perform(readPhrase(state.saved!.used.at(-1)!, 'flute').notes)
          play()
        },
      }
    }
    type Opened = ReturnType<typeof open>
    const helps: [string, (opened: Opened) => void][] = [
      ['Again', ({ lesson }) => lesson.again()],
      ['Play with me', ({ lesson }) => lesson.assist()],
      ['Slower', ({ lesson, state }) => {
        state.slow = true
        lesson.again()
      }],
      ['a slow take', ({ lesson, state, play }) => {
        state.slow = true
        play()
        lesson.take()
        state.slow = false
      }],
    ]
    const comesBack = ({ garden, state }: Opened) => {
      expect(state.recalled).toEqual([false])
      expect(due(garden.visit(day + 1))).toEqual(['Tune by ear', day])
    }
    const isDone = ({ garden, state }: Opened) => {
      expect(state.recalled).toEqual([true])
      expect(due(garden.visit(following))).toEqual(['Tune by ear', following])
    }

    it('keeps the help after a pause', () => {
      const opened = open()
      opened.recall()
      opened.lesson.again()
      const heard = opened.state.saved!.used.length
      opened.pause()
      // The pause opened a new round.
      expect(opened.state.saved!.used).toHaveLength(heard + 1)
      opened.pause()
      opened.answer()
      comesBack(opened)
    })

    it.each(helps)('keeps %s when the review opens again on the same day', (_, help) => {
      const opened = open()
      opened.recall()
      help(opened)
      opened.state.slow = false
      // Another activity in between changes nothing.
      opened.lesson.stage()
      opened.recall()
      opened.answer()
      comesBack(opened)
    })

    it('is done by a right take after interruptions without help', () => {
      const opened = open()
      opened.recall()
      opened.pause()
      opened.recall()
      opened.answer()
      isDone(opened)
    })

    it('starts without the help of a normal round', () => {
      const opened = open()
      opened.lesson.stage()
      opened.lesson.assist()
      opened.recall()
      opened.answer()
      isDone(opened)
    })

    it('starts without the help of an earlier day', () => {
      const opened = open()
      opened.recall()
      opened.lesson.assist()
      opened.later(day + 1)
      opened.recall()
      opened.answer()
      expect(opened.state.recalled).toEqual([true])
    })

    it('starts without the help of another review', () => {
      const opened = open()
      opened.lesson.recall({ day: day === 1 ? 3 : 1, step: 0 })
      opened.lesson.assist()
      opened.recall()
      opened.answer()
      isDone(opened)
    })
  })
})
