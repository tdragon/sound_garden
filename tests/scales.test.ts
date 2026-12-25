import { describe, expect, it } from 'vitest'
import { keyGain } from '../src/audio'
import type { KeyAnswer } from '../src/garden'
import { freshScale, scaleLengths, scaleOf, scaleRounds, type Quality } from '../src/lessons/examples'
import { spellScale } from '../src/lessons/intervals'
import type { KeyProgress } from '../src/lessons/notes'
import { ScalesLesson } from '../src/lessons/scales'
import { callLength, players, type Note } from '../src/sounds'
import { keysOpen, seeded } from './lesson'
import { level, peak, sung } from './recordings'

// Every scale by hand, from C4 to B4.
const names: Record<Quality, readonly string[]> = {
  major: [
    'C D E F G A B C', 'D♭ E♭ F G♭ A♭ B♭ C D♭', 'D E F♯ G A B C♯ D', 'E♭ F G A♭ B♭ C D E♭', 'E F♯ G♯ A B C♯ D♯ E', 'F G A B♭ C D E F',
    'F♯ G♯ A♯ B C♯ D♯ E♯ F♯', 'G A B C D E F♯ G', 'A♭ B♭ C D♭ E♭ F G A♭', 'A B C♯ D E F♯ G♯ A', 'B♭ C D E♭ F G A B♭', 'B C♯ D♯ E F♯ G♯ A♯ B',
  ],
  minor: [
    'C D E♭ F G A♭ B♭ C', 'C♯ D♯ E F♯ G♯ A B C♯', 'D E F G A B♭ C D', 'E♭ F G♭ A♭ B♭ C♭ D♭ E♭', 'E F♯ G A B C D E', 'F G A♭ B♭ C D♭ E♭ F',
    'F♯ G♯ A B C♯ D E F♯', 'G A B♭ C D E♭ F G', 'G♯ A♯ B C♯ D♯ E F♯ G♯', 'A B C D E F G A', 'B♭ C D♭ E♭ F G♭ A♭ B♭', 'B C♯ D E F♯ G A B',
  ],
}
const steps: Record<Quality, readonly number[]> = { major: [0, 2, 4, 5, 7, 9, 11, 12], minor: [0, 2, 3, 5, 7, 8, 10, 12] }
const both = ['major', 'minor'] as const
const all = Object.values(scaleRounds).flatMap(({ major, minor }) => [...major, ...minor])
const notesOf = (id: string) => id.split('/')[0]!.split('-').slice(1).map(Number)
const kindOf = (notes: readonly number[]): Quality => notes[2]! - notes[0]! === 4 ? 'major' : 'minor'
const nameOf = (quality: Quality) => quality === 'major' ? 'Major' : 'Minor'
const other = (quality: Quality): Quality => quality === 'major' ? 'minor' : 'major'
const taught = (n: number, more: Partial<KeyProgress> = {}): KeyProgress => ({ used: [], trials: [], mastered: false, taught: n, ...more })
const only = (id: string) => all.filter(round => round !== id)

function open(progress: KeyProgress = taught(2)) {
  const game = keysOpen<KeyProgress>((garden, play, interruption, save, host) => new ScalesLesson(garden, play, interruption, save, host, progress))
  const right = (notes: readonly number[]): KeyAnswer[] => [{ name: nameOf(kindOf(notes)) }, { keys: notes }]
  // Hears the open round and answers both parts.
  const answer = (correct = true) => {
    const notes = game.listen().map(({ pitch }) => pitch)
    const [name, keys] = right(notes) as [KeyAnswer, KeyAnswer]
    game.confirm(name, correct ? keys : { keys: notes.map((note, i) => i === 1 ? note + 1 : note) })
    return notes
  }
  return { ...game, right, answer }
}

describe('the scales', () => {
  it.each(both)('%s has the right eight notes and names from every first note, each letter once', quality => {
    for (let i = 0; i < 12; i++) {
      const first = 60 + i
      expect(scaleOf(first, quality)).toEqual(steps[quality].map(step => first + step))
      const spelled = spellScale(first, quality)
      expect(spelled.join(' ')).toBe(names[quality][i])
      expect(new Set(spelled.slice(0, 7).map(name => name[0])).size).toBe(7)
    }
  })

  it('are heard with one instrument, length and level, one note after the other', () => {
    for (const n of [0, 1, 2]) {
      const { lesson, state } = open(taught(n))
      let before = ''
      for (let round = 0; round < 12; round++) {
        lesson.stage()
        const cues = state.cues.filter(cue => cue.sound)
        const notes = state.saved!.used.at(-1)!
        expect(cues.map(({ sound }) => (sound as { pitch: number }).pitch)).toEqual(notesOf(notes))
        expect(cues).toHaveLength(scaleLengths[n]!)
        expect(new Set(cues.map(({ sound, sustain, gain }) => [(sound as { voice: string }).voice, sustain, gain, 'beside' in (sound as object)].join()))).toEqual(
          new Set([[(cues[0]!.sound as { voice: string }).voice, callLength(), keyGain, false].join()]))
        const gaps = cues.slice(1).map(({ at }, i) => at - cues[i]!.at)
        expect(new Set(gaps).size).toBe(1)
        expect(notes).not.toBe(before)
        before = notes
      }
    }
  })

  it.each(players)('of the %s hold notes at most 1 dB apart, all under 0.9', voice => {
    const made = new Map<number, number>()
    for (const id of [...scaleRounds[8].major, ...scaleRounds[8].minor]) {
      const levels = notesOf(id).map(pitch => {
        if (!made.has(pitch)) {
          const data = sung(voice, pitch, callLength(), true)
          expect(keyGain * peak(data)).toBeLessThan(.9)
          made.set(pitch, level(data))
        }
        return made.get(pitch)!
      })
      expect(Math.max(...levels) - Math.min(...levels), id).toBeLessThanOrEqual(1)
    }
    expect(Math.max(...made.keys())).toBe(83)
  }, 30_000)
})

describe('a round of Scales', () => {
  it('accepts exactly the right name and the played notes in order, for every scale of every length', () => {
    for (const [n, length] of scaleLengths.entries()) for (const id of [...scaleRounds[length].major, ...scaleRounds[length].minor]) {
      const notes = notesOf(id)
      const quality = kindOf(notes)
      const swapped = [notes[0]!, notes[2]!, notes[1]!, ...notes.slice(3)]
      const wrong = (at: number) => notes.map((note, i) => i === at ? note + 1 : note)
      for (const [name, keys, correct] of [
        [quality, notes, true], [other(quality), notes, false], [quality, swapped, false], [quality, wrong(1), false], [quality, wrong(length - 1), false],
        [other(quality), swapped, false],
      ] as const) {
        const { lesson, state, listen, confirm } = open(taught(n, { used: only(id) }))
        lesson.stage()
        expect(listen().map(({ pitch }) => pitch)).toEqual(notes)
        confirm({ name: nameOf(name) }, { keys })
        expect(state.verdict, `${id} ${name} ${keys}`).toBe(correct ? 'Right' : 'Not quite')
      }
    }
  })

  it('asks for the name, then for the keys, and says nothing about the name in between', () => {
    const states = both.map(name => {
      const { lesson, state, listen } = open(taught(2, { used: only('scale-60-62-63-65-67-68-70-72') }))
      lesson.stage()
      expect(state.caption).toBe('A whole scale going up.')
      expect(state.view).toMatchObject({ low: 60, given: 60, active: [], confirm: 'Choose', names: { choices: ['Major', 'Minor'], numbered: true } })
      listen()
      expect(state).toMatchObject({ phase: 'question', caption: 'Is the scale major or minor?' })
      lesson.confirm({ name: nameOf(name) })
      return structuredClone({ ...state, cues: undefined })
    })
    expect(states[0]).toEqual(states[1])
    expect(states[0]).toMatchObject({
      phase: 'question', verdict: '', caption: 'Now play the same eight notes in order. The first key is marked.', view: { low: 60, given: 60, several: { places: Array(8).fill(undefined) } },
      result: { text: '', count: '' },
    })
    expect(states[0]!.view!.marks).toBeUndefined()
  })

  it('looks the same for major and minor until the answer', () => {
    const [major, minor] = both.map(quality => {
      const { lesson, state, listen } = open(taught(2, { used: only(['scale', ...scaleOf(61, quality)].join('-')) }))
      lesson.stage()
      const views = [structuredClone({ caption: state.caption, view: state.view, times: state.cues.map(({ at }) => at) })]
      listen()
      views.push(structuredClone({ caption: state.caption, view: state.view, times: [] }))
      return views
    })
    expect(major).toEqual(minor)
  })

  it('plays the right scale, the one of the player, then each differing step in both versions over the first note', () => {
    for (const [n, differing] of [[0, [2]], [1, [2]], [2, [2, 5, 6]]] as const) {
      const length = scaleLengths[n]!
      const id = ['scale', ...scaleOf(65, 'minor', length)].join('-')
      const { lesson, state, listen, confirm } = open(taught(n, { used: only(id) }))
      lesson.stage()
      listen()
      const notes = notesOf(id)
      const mine = notes.map((note, i) => i === 1 ? note + 1 : note)
      const compared = differing.flatMap(step => both.flatMap(quality => [65, 65 + steps[quality][step]!]))
      expect(confirm({ name: 'Major' }, { keys: mine })).toEqual([...notes, ...mine, ...compared])
      const captions: string[] = []
      for (const cue of state.cues) {
        state.caption = ''
        cue.draw?.()
        if (state.caption.startsWith('Step')) captions.push(state.caption)
      }
      expect(captions).toEqual(differing.flatMap(step => both.map(quality => `Step ${step + 1} in ${quality}, over the first note.`)))
      const { marks } = state.view!
      expect(marks!.keys.filter(({ kind }) => kind === 'heard').map(({ pitch }) => pitch)).toEqual(notes)
      expect(marks!.keys.filter(({ kind }) => kind === 'yours').map(({ pitch }) => pitch)).toEqual(mine)
      expect(marks!.names.get(68)).toBe('A♭')
    }
  })

  it('names what differed in each part', () => {
    const id = 'scale-60-62-63-65-67-68-70-72'
    const notes = notesOf(id)
    const slip = notes.map((note, i) => i === 2 ? 64 : note)
    for (const [name, keys, text] of [
      ['Minor', notes, 'This was C minor: your name and all eight notes were right.'],
      ['Major', notes, 'This was C minor: your notes were right, but you called it major.'],
      ['Minor', slip, 'This was C minor: your name was right, but your step 3 was E instead of E♭.'],
      ['Major', slip, 'This was C minor: you called it major, and your step 3 was E instead of E♭.'],
      ['Minor', notes.map((note, i) => i === 1 ? 61 : i === 6 ? 71 : note), 'This was C minor: your name was right, but your steps 2 and 7 differed: step 2 was C♯ or D♭ instead of D.'],
    ] as const) {
      const { lesson, state, listen, confirm } = open(taught(2, { used: only(id) }))
      lesson.stage()
      listen()
      confirm({ name }, { keys })
      expect(state.result.text).toBe(text)
    }
  })

  it('starts on all twelve notes from C4 to B4', () => {
    const random = Math.random
    Math.random = seeded(5)
    try {
      const { lesson, answer } = open()
      const firsts = new Set<number>()
      for (let i = 0; i < 100; i++) {
        lesson.stage()
        firsts.add(answer()[0]!)
      }
      expect([...firsts].sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, i) => 60 + i))
    } finally { Math.random = random }
  })

  it('takes the names of both versions from their own scales, from every first note', () => {
    for (const quality of both) for (let i = 0; i < 12; i++) for (const day of [undefined, 1] as const) {
      const length = day ? 3 : 8
      const [notes, mine] = [scaleOf(60 + i, quality, length), scaleOf(60 + i, other(quality), length)]
      const id = ['scale', ...notes].join('-')
      const [right, wrong] = [names[quality][i]!, names[other(quality)][i]!].map(text => text.split(' ').slice(0, length)) as [string[], string[]]
      const { lesson, state, listen, confirm } = open(taught(2, { used: only(id) }))
      if (day) lesson.recall({ day, step: 0 })
      else lesson.stage()
      expect(listen().map(({ pitch }) => pitch)).toEqual(notes)
      if (day) confirm({ name: nameOf(other(quality)) })
      else confirm({ name: nameOf(other(quality)) }, { keys: mine })
      const shown = state.view!.marks!.names
      const fits = (keys: readonly number[], own: readonly string[]) => keys.every((key, step) => shown.get(key)!.split(' ').includes(own[step]!))
      expect(fits(notes, right) && fits(mine, wrong), `${id} ${[...shown.values()]}`).toBe(true)
      expect([...shown.values()].some(text => text.includes(' ')), id).toBe(right[0] !== wrong[0])
      const told = `${nameOf(other(quality))} is written ${wrong.slice(0, -1).join(', ')} and ${wrong.at(-1)}.`
      expect(state.result.text.includes(told), id).toBe(right[0] !== wrong[0])
    }
  })

  it('plays the built notes before Choose without a change to the round', () => {
    const { lesson, state, listen } = open()
    lesson.stage()
    const notes = listen().map(({ pitch }) => pitch)
    lesson.confirm({ name: 'Major' })
    const before = structuredClone(state.saved)
    lesson.hear(notes.slice(0, 4))
    expect(listen().map(({ pitch }) => pitch)).toEqual(notes.slice(0, 4))
    expect(state.saved).toEqual(before)
    lesson.confirm({ keys: notes })
    listen()
    expect(lesson.count.left).toBe(3)
  })
})

describe('the lengths of Scales', () => {
  it('open one after the other with one right answer each, count only eight notes and survive a reload', () => {
    let saved = taught(0)
    for (const [n, text] of [[0, 'Scales of five notes are open now.'], [1, 'Scales of eight notes are open now.']] as const) {
      const { lesson, state, answer } = open(saved)
      lesson.stage()
      expect(state.caption).toMatch(/^Warm-up without a score: /)
      expect(answer(false)).toHaveLength(scaleLengths[n]!)
      expect(state.saved!.taught).toBe(n)
      expect(state.result.count).toContain(`One right answer without help opens ${n ? 'eight' : 'five'} notes.`)
      lesson.stage()
      expect(answer()).toHaveLength(scaleLengths[n]!)
      expect(state.verdict).toBe('Right')
      expect(state.result.count).toContain('Warm-up: this round does not count.')
      expect(state.result.count).toContain(text)
      expect(lesson.count).toMatchObject({ right: 0, left: 4 })
      saved = state.saved!
      expect(saved).toMatchObject({ taught: n + 1, trials: [] })
    }
    const { lesson, answer } = open(saved)
    lesson.stage()
    expect(answer()).toHaveLength(8)
    expect(lesson.count).toMatchObject({ right: 1, left: 3 })
  })

  it('stay closed after a round with help and after a review', () => {
    for (const help of ['again', 'slower', 'guided', 'review'] as const) {
      const { lesson, state, listen, answer } = open(taught(0))
      if (help === 'slower') state.slow = true
      if (help === 'review') lesson.recall({ day: 7, step: 0 })
      else lesson.stage()
      if (help === 'again') lesson.again()
      if (help === 'guided') {
        lesson.assist()
        listen()
      } else answer()
      expect(state.saved!.taught, help).toBe(0)
      expect(lesson.count.left).toBe(4)
    }
  })

  it('need 3 right in a set of 4', () => {
    for (const [misses, mastered] of [[[1], true], [[0, 2], false]] as const) {
      const { lesson, answer } = open()
      for (let round = 0; round < 4; round++) {
        lesson.stage()
        answer(!misses.some(miss => miss === round))
      }
      expect(lesson.count.mastered).toBe(mastered)
      expect(lesson.card).toBe(mastered ? 'Mastered' : '0 right in this set, 3 of 4 needed')
    }
  })
})

describe('the rounds of Scales', () => {
  it('hold two major and two minor scales in every counted set, also with practice, reviews and reloads between', () => {
    const random = Math.random
    Math.random = seeded(11)
    try {
      let game = open()
      const counted: Quality[] = []
      for (let round = 0; counted.length < 80; round++) {
        if (round % 7 === 3) game = open(game.state.saved!)
        if (round % 5 === 2) {
          game.lesson.recall({ day: 3, step: 0 })
          game.confirm({ keys: game.listen().map(({ pitch }) => pitch) })
        }
        game.lesson.stage()
        if (round % 3 === 1) {
          game.lesson.again()
          game.answer()
          continue
        }
        const notes = game.answer(round % 4 !== 0)
        counted.push(kindOf(notes))
        // An easier retry between two rounds.
        if (round % 4 === 0) {
          game.lesson.next()
          game.confirm({ keys: game.listen().map(({ pitch }) => pitch) })
        }
      }
      for (let i = 0; i < counted.length; i += 4) expect(counted.slice(i, i + 4).sort()).toEqual(['major', 'major', 'minor', 'minor'])
      expect(new Set(Array.from({ length: 20 }, (_, i) => counted.slice(4 * i, 4 * i + 4).join())).size).toBeGreaterThan(3)
    } finally { Math.random = random }
  })

  it('come back only after the whole pool of a length was used, with a new id', () => {
    const random = seeded(5)
    for (const length of scaleLengths) {
      const used: string[] = []
      for (let round = 0; round < 24; round++) used.push(freshScale(length, [], used, random).id)
      expect(new Set(used).size).toBe(24)
      expect(used.every(id => !id.includes('/'))).toBe(true)
      expect(freshScale(length, [], used, random).id).toMatch(/\/2$/)
    }
  })

  it('replaces a heard round after an interruption, also between its two parts, and keeps one not heard', () => {
    for (const parts of [0, 1]) {
      const { lesson, state, interruption, listen } = open()
      lesson.stage()
      const first = state.saved!.used.at(-1)
      listen(1)
      interruption.resume()
      expect(state.saved!.used.at(-1)).toBe(first)
      listen()
      if (parts) lesson.confirm({ name: 'Major' })
      interruption.resume()
      expect(state.saved!.used.at(-1)).not.toBe(first)
      expect(state.phase).toBe('visitor')
      listen()
      expect(state.caption).toBe('Is the scale major or minor?')
      expect(lesson.count.left).toBe(4)
    }
  })
})

describe('the easier retry of Scales', () => {
  it.each([[0, [3]], [1, [3, 5]], [2, [3, 5, 8]]] as const)('rebuilds the scale of length number %i in parts and never counts', (n, parts) => {
    const { lesson, state, listen, answer, confirm } = open(taught(n))
    lesson.stage()
    const whole = answer(false)
    const { left } = lesson.count
    expect(state.result.next).toBe('Easier retry')
    for (const [i, length] of parts.entries()) {
      lesson.next()
      const notes = listen().map(({ pitch }) => pitch)
      expect(notes).toEqual(whole.slice(0, length))
      expect(state.view!.names).toBeUndefined()
      expect(state.view).toMatchObject({ given: whole[0], several: { places: notes.map(() => undefined) } })
      confirm({ keys: notes })
      expect(state.verdict).toBe('Right')
      expect(state.result.next).toBe(i < parts.length - 1 ? 'Next part' : 'Next round')
      expect(state.result.count).toContain('Practice: this round does not count.')
    }
    expect(lesson.count.left).toBe(left)
    expect(state.saved!.taught).toBe(n)
    lesson.next()
    expect(listen()).toHaveLength(scaleLengths[n]!)
    expect(state.view!.names).toBeDefined()
  })

  it.each([0, 1, 2])('is followed by a round with another instrument, at length number %i', n => {
    for (let misses = 0; misses < 5; misses++) {
      const { lesson, state, listen, answer, confirm } = open(taught(n))
      lesson.stage()
      const { voice } = listen()[0] as Note
      answer(false)
      for (let left = misses; state.result.next !== 'Next round';) {
        lesson.next()
        const notes = listen() as Note[]
        expect(new Set(notes.map(note => note.voice))).toEqual(new Set([voice]))
        const keys = notes.map(({ pitch }) => pitch)
        confirm({ keys: left-- > 0 ? [...keys].reverse() : keys })
      }
      lesson.next()
      for (const note of listen()) expect(note.voice, `${misses} misses`).not.toBe(voice)
    }
  })

  it('starts again from three notes after a missed part', () => {
    const { lesson, listen, answer, confirm } = open()
    lesson.stage()
    const whole = answer(false)
    lesson.next()
    confirm({ keys: listen().map(({ pitch }) => pitch) })
    lesson.next()
    listen()
    confirm({ keys: Array(5).fill(whole[0]!) })
    lesson.next()
    expect(listen().map(({ pitch }) => pitch)).toEqual(whole.slice(0, 3))
  })
})
