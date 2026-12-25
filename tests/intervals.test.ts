import { describe, expect, it } from 'vitest'
import type { KeyAnswer } from '../src/garden'
import { easierLeap, freshLeap, leapNames, leapOf, leapParts, leapRounds, leaps, readKeys, reviewLeap, type Leap } from '../src/lessons/examples'
import { IntervalsLesson, spell, type LeapProgress } from '../src/lessons/intervals'
import { keysOpen, said, seeded } from './lesson'

const fresh: LeapProgress = { used: [], trials: [], second: [], mastered: false, taught: 3 }
const trial = (i: number) => ({ id: `leap-flute-60-${i % 2 ? 62 : 67}/${i + 2}`, correct: true, independent: true, guided: false })
const partTwo: LeapProgress = { ...fresh, trials: Array.from({ length: 6 }, (_, i) => trial(i)), taught: 5 }

function open(progress = fresh) {
  const lesson = keysOpen<LeapProgress>((garden, play, interruption, save, host) => new IntervalsLesson(garden, play, interruption, save, host, progress))
  const leap = () => lesson.listen().map(({ pitch }) => pitch) as [number, number]
  const answer = (missed = false) => {
    const [first, second] = leap()
    const name = leapOf([first, second])
    lesson.confirm({ key: second, name: missed ? leapNames.find(other => other !== name)! : name })
  }
  return { ...lesson, leap, answer }
}

// The size of a leap by its two names: letters and sharps or flats.
const height = (name: string) => [0, 2, 4, 5, 7, 9, 11]['CDEFGAB'.indexOf(name[0]!)]! + (name.endsWith('♯') ? 1 : name.endsWith('♭') ? -1 : 0)

describe('a round of Intervals', () => {
  it('marks the first key, then accepts exactly the second key and the name, for all leaps in both octaves', () => {
    for (const low of [60, 72] as const) for (const name of leapNames) for (const id of leapRounds(name, low).filter(id => id.includes('violin'))) {
      const [first, second] = readKeys(id).notes as [number, number]
      expect([first >= low, second <= low + 12, second - first]).toEqual([true, true, leaps[name]])
      const [one, two] = spell(first, name)
      expect(height(one)).toBe(first % 12)
      expect((height(two) + 12) % 12).toBe(second % 12)
      expect(('CDEFGAB'.indexOf(two[0]!) - 'CDEFGAB'.indexOf(one[0]!) + 7) % 7).toBe({ 'major second': 1, 'minor third': 2, 'major third': 2, 'perfect fifth': 4 }[name])
    }
    // Level rounds in the lower octave, then day 7 reviews in the upper one.
    for (const low of [60, 72] as const) {
      const { lesson, state, leap, confirm } = open(partTwo)
      const left = new Set(leapNames.flatMap(name => leapRounds(name, low)).map(id => readKeys(id).notes.join()))
      expect(left.size).toBe(36)
      for (let round = 0; left.size && round < 2000; round++) {
        if (low === 60) lesson.stage()
        else lesson.recall({ day: 7, step: 0 })
        const [first, second] = leap()
        const name = leapOf([first, second])
        expect(state.view).toMatchObject({ low, given: first, names: { choices: leapNames.map(id => ({ id })) } })
        expect(state.view!.active).toBeUndefined()
        expect(confirm({ key: second, name })).toEqual([first, second, first, second])
        expect(state.verdict).toBe('Right')
        const [one, two] = spell(first, name)
        expect(state.result.text).toBe(`${one} up to ${two} is a ${name}.`)
        expect([state.view!.marks!.names.get(first), state.view!.marks!.names.get(second)]).toEqual([one, two])
        left.delete([first, second].join())
      }
      expect([...left]).toEqual([])
    }
  })

  it('spells a leap by its letters', () => {
    expect(spell(60, 'minor third')).toEqual(['C', 'E♭'])
    expect(spell(61, 'major third')).toEqual(['D♭', 'F'])
    expect(spell(66, 'major second').map(name => name[0]).join('')).toMatch(/FG|GA/)
    expect(spell(71, 'perfect fifth')).toEqual(['B', 'F♯'])
  })

  it('names the wrong part, and one wrong part makes the round wrong', () => {
    for (const [slip, text] of [
      [{ key: 61 }, 'your key was C♯ or D♭'], [{ name: 'perfect fifth' }, 'your name was perfect fifth'],
      [{ key: 61, name: 'perfect fifth' }, 'your key was C♯ or D♭ and your name was perfect fifth'],
    ] as const) {
      const { lesson, state, leap, confirm } = open()
      do lesson.stage()
      while (leapOf(leap()) !== 'major second')
      const [first, second] = leap()
      confirm({ key: second, name: 'major second', ...slip as KeyAnswer })
      expect(state.verdict).toBe('Not quite')
      expect(state.result).toMatchObject({ text: `${spell(first, 'major second').join(' up to ')} is a major second, but ${text}.`, next: 'Easier retry' })
      expect(state.saved!.trials.at(-1)!.correct).toBe(false)
    }
  })

  it('opens part 2 only after 5 of 6 in part 1, and is mastered by 7 of 8 in part 2', () => {
    const { lesson, state, leap, answer, confirm } = open()
    const play = (rounds: number, missed: number) => {
      for (let i = 0; i < rounds; i++) {
        lesson.stage()
        expect(state.view!.names!.choices).toHaveLength(rounds === 6 ? 2 : 4)
        answer(i < missed)
      }
    }
    play(6, 2)
    expect(said(lesson.card)).toBe('Part 1: 0 right in this set, 5 of 6 needed')
    expect(state.result.count).toBe('Part 1. That set ended with 4 right, 5 needed. New set: 0 right so far. 5 more needed, 6 rounds left in this set.')
    play(6, 1)
    expect(state.result.count).toBe('Part 1 is done: at least 5 of 6 right in one set. Part 2 is open.')
    expect(said(lesson.card)).toBe('Part 2: 0 right in this set, 7 of 8 needed')
    expect(state.saved!.mastered).toBe(false)
    // Two practice rounds bring the thirds, once.
    for (const second of [64, 63]) {
      lesson.next()
      expect(leap()).toEqual([60, second])
      expect(state.view!.names).toBeUndefined()
      confirm({ key: second })
      expect(state.result.text).toBe(second === 64 ? 'C up to E is a major third.' : 'C up to E♭ is a minor third.')
      expect(lesson.count.left).toBe(8)
    }
    play(8, 2)
    expect(lesson.count.mastered).toBe(false)
    play(8, 1)
    expect(said(lesson.card)).toBe('Mastered')
    expect(state.result.count).toBe('Mastered: at least 7 of 8 right in one set.')
    expect(state.saved!).toMatchObject({ mastered: true, taught: 5 })
    const later = open(state.saved!)
    expect(said(later.lesson.card)).toBe('Mastered')
  })

  it('opens part 2 with every used round, wherever part 1 was left and loaded again', () => {
    for (let reload = 0; reload < 6; reload++) {
      let run = open()
      const heard: string[] = []
      const round = () => {
        run.lesson.stage()
        heard.push(run.state.saved!.used.at(-1)!)
        if (run.state.view!.names) run.answer()
        else run.confirm({ key: run.leap()[1] })
      }
      for (let i = 0; i < 6; i++) {
        if (i === reload) run = open(run.state.saved)
        round()
      }
      expect(run.state.result.count).toBe('Part 1 is done: at least 5 of 6 right in one set. Part 2 is open.')
      expect(run.state.saved!.used).toEqual(heard)
      // Two practice rounds and two sets use up no leap, so no round returns.
      for (let i = 0; i < 18; i++) {
        if (i === reload) run = open(run.state.saved)
        round()
      }
      expect(said(run.lesson.card)).toBe('Mastered')
      expect(new Set(heard.map(id => id.split('/')[0])).size).toBe(24)
      expect(run.state.saved!.used).toEqual(heard)
    }
  })

  it('takes the answered rounds of part 1 as used when a save lacks them', () => {
    const { lesson, state } = open({ ...partTwo, used: [] })
    lesson.stage()
    expect(state.saved!.used).toEqual(expect.arrayContaining(partTwo.trials.map(({ id }) => id)))
  })

  it('never counts practice, help or an easier retry', () => {
    for (const help of ['again', 'slower', 'guided'] as const) {
      const { lesson, state, listen, answer } = open()
      if (help === 'slower') state.slow = true
      lesson.stage()
      if (help === 'again') lesson.again()
      if (help === 'guided') {
        lesson.assist()
        listen()
      } else {
        answer()
        listen()
      }
      expect(lesson.count.left).toBe(6)
      expect(state.result.count).toContain('Practice: this round does not count.')
    }
  })

  it('offers an easier retry that names the missed leap among two leaps from C4', () => {
    const { lesson, state, listen, answer, confirm } = open(partTwo)
    lesson.stage()
    const missed = leapOf(listen().map(({ pitch }) => pitch))
    answer(true)
    lesson.next()
    const { left } = lesson.count
    for (let i = 0; i < 6; i++) {
      const notes = listen().map(({ pitch }) => pitch)
      expect([notes.length, notes[0], notes[2]]).toEqual([4, 60, 60])
      // The first note of each leap still sounds under the second.
      const [first, second] = [...state.cues].sort((a, b) => a.at - b.at)
      expect(first!.at + first!.sustain!).toBeGreaterThan(second!.at)
      const place = [notes.slice(0, 2), notes.slice(2)].findIndex(pair => leapOf(pair) === missed)
      expect(state.caption).toBe(`Which leap was the ${missed}, the first or the second?`)
      expect(state.view).toMatchObject({ active: [], names: { choices: [{ id: 'first' }, { id: 'second' }] } })
      const right = i === 5
      confirm({ name: ['first', 'second'][right ? place : 1 - place]! })
      expect(state.verdict).toBe(right ? 'Right' : 'Not quite')
      expect(state.result.text).toBe(right ? `The ${['first', 'second'][place]} leap was the ${missed}.` :
        `You chose the ${['first', 'second'][1 - place]} leap, but the ${['first', 'second'][place]} one was the ${missed}.`)
      if (!right) lesson.next()
    }
    expect(lesson.count.left).toBe(left)
    for (const leap of leapNames) {
      const { notes } = easierLeap(leap, [])
      const sizes = [notes[1]! - 60, notes[3]! - 60]
      expect(sizes).toContain(leaps[leap])
      expect(Math.abs(sizes[0]! - sizes[1]!)).toBeGreaterThanOrEqual(3)
    }
  })
})

describe('the first visit to Intervals', () => {
  it('copies three leaps, each repeated until found, and names them after the copy', () => {
    const { lesson, state, leap, confirm } = open({ ...fresh, taught: 0 })
    const seen = []
    for (const expected of [[[60, 62]], [[60, 67]], [[65, 67], [65, 72]]]) {
      lesson.stage()
      const notes = leap()
      expect(expected).toContainEqual(notes)
      expect(state.view!.names).toBeUndefined()
      confirm({ key: notes[1] + 1 })
      expect(state.result).toMatchObject({ text: 'Your key was higher than the second note you heard.', next: 'Try again' })
      lesson.next()
      expect(leap()).toEqual(notes)
      confirm({ key: notes[1] })
      seen.push(state.result.text)
    }
    expect(seen.slice(0, 2)).toEqual(['C up to D is a major second.', 'C up to G is a perfect fifth.'])
    expect(lesson.count.left).toBe(6)
    lesson.next()
    expect(state.view!.names!.choices.map(({ text }) => text)).toEqual(['major second', 'perfect fifth'])
  })
})

describe('the rounds of Intervals', () => {
  it('hold each leap of the part at least twice in every set', () => {
    const random = seeded()
    for (const part of [0, 1] as const) {
      const { size } = leapParts[part]
      const used: string[] = []
      for (let set = 0; set < 60; set++) {
        const trials = []
        for (let i = 0; i < size; i++) {
          const { id } = freshLeap(part, trials, used, random)
          used.push(id)
          trials.push({ id, correct: true, independent: true, guided: false })
        }
        const heard = trials.map(({ id }) => leapOf(readKeys(id).notes))
        for (const leap of leapParts[part].leaps) expect(heard.filter(other => other === leap).length, `${part} ${set} ${leap}`).toBeGreaterThanOrEqual(2)
      }
      // No id returns, and a round returns only once every round of its leap was used.
      expect(new Set(used).size).toBe(used.length)
      for (const leap of leapParts[part].leaps) {
        const ids = used.filter(id => leapOf(readKeys(id).notes) === leap)
        const all = leapRounds(leap)
        if (ids.length >= all.length) expect(new Set(ids.slice(0, all.length))).toEqual(new Set(all))
        else expect(ids.some(id => id.includes('/'))).toBe(false)
      }
      const notes = used.flatMap(id => readKeys(id).notes)
      expect([Math.min(...notes), Math.max(...notes)]).toEqual([60, 72])
    }
  })

  it('asks on days 1, 3 and 7 for what each review names', () => {
    for (let i = 0; i < 40; i++) {
      expect(leapOf(reviewLeap({ day: 1, step: 0 }, [], leapNames).notes)).toBe('major second')
      const { notes } = reviewLeap({ day: 3, step: 0 }, [], leapNames)
      expect([leapOf(notes), notes[0] === 60]).toEqual(['perfect fifth', false])
    }
    for (const [progress, met] of [[fresh, ['major second', 'perfect fifth']], [partTwo, leapNames]] as [LeapProgress, Leap[]][]) {
      const { lesson, state, leap, answer } = open(progress)
      state.more = true
      lesson.recall({ day: 7, step: 0 })
      const first = leap()
      answer()
      state.more = false
      // The second leap also differs after a reload.
      const later = open(state.saved!)
      later.lesson.recall({ day: 7, step: 1 })
      const second = later.leap()
      expect(state.view!.low).toBe(72)
      expect(Math.min(...first, ...second)).toBeGreaterThanOrEqual(72)
      expect(leapOf(first)).not.toBe(leapOf(second))
      for (const notes of [first, second]) expect(met).toContain(leapOf(notes))
      expect(state.recalled).toEqual([true])
      expect(lesson.count.left).toBe(progress === fresh ? 6 : 8)
    }
  })
})
