import { describe, expect, it } from 'vitest'
import { chordGain, pairGain } from '../src/audio'
import type { KeyAnswer } from '../src/garden'
import { BuildLesson, ChangesLesson, MajorMinorLesson } from '../src/lessons/chords'
import { changeRounds, chordOn, freshChanges, freshTriad, triadOf, triadRounds, triadStep, type Quality } from '../src/lessons/examples'
import type { KeyProgress } from '../src/lessons/notes'
import { nameIn } from '../src/lessons/intervals'
import { balance, callLength, players, type Note } from '../src/sounds'
import { en } from '../src/texts/en'
import { keysOpen, said, seeded } from './lesson'
import { level, peak, rate, sung } from './recordings'

// Every chord by hand, from C4 to B4.
const names: Record<Quality, readonly string[]> = {
  major: ['C E G', 'D♭ F A♭', 'D F♯ A', 'E♭ G B♭', 'E G♯ B', 'F A C', 'F♯ A♯ C♯', 'G B D', 'A♭ C E♭', 'A C♯ E', 'B♭ D F', 'B D♯ F♯'],
  minor: ['C E♭ G', 'C♯ E G♯', 'D F A', 'E♭ G♭ B♭', 'E G B', 'F A♭ C', 'F♯ A C♯', 'G B♭ D', 'G♯ B D♯', 'A C E', 'B♭ D♭ F', 'B D F♯'],
}
// The chords on steps 4 and 5 of each major key.
const steps: Record<4 | 5, readonly string[]> = {
  4: ['F A C', 'G♭ B♭ D♭', 'G B D', 'A♭ C E♭', 'A C♯ E', 'B♭ D F', 'B D♯ F♯', 'C E G', 'D♭ F A♭', 'D F♯ A', 'E♭ G B♭', 'E G♯ B'],
  5: ['G B D', 'A♭ C E♭', 'A C♯ E', 'B♭ D F', 'B D♯ F♯', 'C E G', 'C♯ E♯ G♯', 'D F♯ A', 'E♭ G B♭', 'E G♯ B', 'F A C', 'F♯ A♯ C♯'],
}
const both = ['major', 'minor'] as const
const triads = [...triadRounds[1], ...triadRounds[2]]
const changes = Object.values(changeRounds).flat()
const numbersOf = (id: string) => id.split('/')[0]!.split('-').slice(1).map(Number)
const kindOf = ([low, middle]: readonly number[]): Quality => middle! - low! === 4 ? 'major' : 'minor'
const other = (quality: Quality): Quality => quality === 'major' ? 'minor' : 'major'
const start: KeyProgress = { used: [], trials: [], mastered: false, taught: 0 }

const games = { 'Major or minor': MajorMinorLesson, 'Build the chord': BuildLesson, 'Chord changes': ChangesLesson } as const
type Game = keyof typeof games
const all = Object.keys(games) as Game[]
const poolOf = (game: Game) => game === 'Chord changes' ? changes : triads

function open(name: Game, progress: KeyProgress = start) {
  const game = keysOpen<KeyProgress>((garden, play, interruption, save, host) => new games[name](garden, play, interruption, save, host, progress))
  // What the open round holds: three notes, or Home and the steps.
  const round = () => numbersOf(game.state.saved!.used.at(-1)!)
  const right = (): KeyAnswer => {
    const [first, ...rest] = round()
    return name === 'Major or minor' ? { name: kindOf([first!, ...rest]) } : { keys: name === 'Chord changes' ? rest : [first!, ...rest] }
  }
  const wrong = (): KeyAnswer => {
    const { name: chosen, keys } = right()
    if (chosen) return { name: chosen === 'major' ? 'minor' : 'major' }
    if (name === 'Chord changes') return { keys: [...keys!].reverse().map((step, i) => i || step !== keys![0] ? step : step === 1 ? 4 : 1) }
    return { keys: triadOf(keys![0]!, other(kindOf(keys!))) }
  }
  const answer = (correct = true) => {
    game.listen()
    return game.confirm(correct ? right() : wrong())
  }
  return { ...game, round, right, wrong, answer }
}
// A level whose only unused round of its open step is this one.
const only = (id: string): KeyProgress => {
  const step = id.startsWith('chord-') ? triadStep(numbersOf(id)) : numbersOf(id).length - 2
  // Four right answers lead up to step 3, two up to step 2.
  const past = id.startsWith('chord-') ? triadRounds[1] : changeRounds[1]
  return {
    ...start, used: [...triads, ...changes].filter(round => round !== id),
    trials: Array.from({ length: 2 * (step - 1) }, (_, i) => ({ id: `${past[i]!}/${i + 50}`, correct: true, independent: true, guided: false })),
  }
}

describe('the chords', () => {
  it.each(both)('%s have the right notes and names from every lowest note', quality => {
    for (let i = 0; i < 12; i++) {
      const notes = triadOf(60 + i, quality)
      expect(notes).toEqual([60 + i, 60 + i + (quality === 'major' ? 4 : 3), 67 + i])
      expect(notes.map(note => nameIn(60 + i, quality, note)).join(' ')).toBe(names[quality][i])
    }
  })

  it('on steps 1, 4 and 5 are right in all 12 major keys', () => {
    for (let i = 0; i < 12; i++) for (const [step, up] of [[1, 0], [4, 5], [5, 7]] as const) {
      const notes = chordOn(60 + i, step)
      expect(notes).toEqual([0, 4, 7].map(third => 60 + i + up + third))
      expect(notes.map(note => nameIn(60 + i, 'major', note)).join(' ')).toBe(step === 1 ? names.major[i] : steps[step][i])
    }
    expect(Math.max(...changes.flatMap(id => numbersOf(id).slice(1).flatMap(step => chordOn(numbersOf(id)[0]!, step))))).toBe(85)
  })

  it('of Chord changes come in every order without the same one twice in a row', () => {
    for (const [step, length, orders] of [[1, 2, 6], [2, 3, 12], [3, 4, 24]] as const) {
      expect(changeRounds[step]).toHaveLength(12 * orders)
      for (const id of changeRounds[step]) {
        const [, ...sequence] = numbersOf(id)
        expect(sequence).toHaveLength(length)
        expect(sequence.every((chord, i) => [1, 4, 5].includes(chord) && chord !== sequence[i - 1])).toBe(true)
      }
    }
  })
})

describe('the sound of a chord', () => {
  // The chords that one game or the other can play before or after an answer.
  const plain = [...new Set([...both.flatMap(quality => Array.from({ length: 12 }, (_, i) => triadOf(60 + i, quality))),
    ...Array.from({ length: 12 }, (_, i) => [4, 5].map(step => chordOn(60 + i, step))).flat()].map(notes => notes.join()))].map(text => text.split(',').map(Number))
  // Whatever a player adds to the lowest note in Build the chord.
  const built = Array.from({ length: 12 }, (_, i) => 60 + i).flatMap(low =>
    Array.from({ length: 12 }, (_, a) => low + 1 + a).flatMap((one, a, higher) => higher.slice(a + 1).map(two => [low, one, two])))

  it.each(players)('of the %s is even within 1 dB, also between single notes and between major and minor, and stays under 0.9', voice => {
    const notes = new Map(Array.from({ length: 26 }, (_, i) => [60 + i, sung(voice, 60 + i, callLength(), true)]))
    const made = (pitches: readonly number[]) => {
      const [one, two, three] = pitches.map(pitch => notes.get(pitch)!) as [Float32Array, Float32Array, Float32Array]
      const gain = chordGain * balance(one, two, rate, three)
      return one.map((value, i) => gain * (value + two[i]! + three[i]!))
    }
    const levels = new Map(plain.map(pitches => [pitches.join(), level(made(pitches))]))
    expect(Math.max(...levels.values()) - Math.min(...levels.values())).toBeLessThan(1)
    const single = [...notes.values()].map(level)
    expect(Math.max(...single) - Math.min(...single)).toBeLessThan(1)
    for (let low = 60; low < 72; low++) {
      const [major, minor] = both.map(quality => levels.get(triadOf(low, quality).join())!)
      expect(Math.abs(major! - minor!)).toBeLessThan(1)
    }
    // As loud as a pair at its own gain.
    const [one, two] = [notes.get(60)!, notes.get(67)!]
    const pair = pairGain * balance(one, two, rate)
    expect(Math.abs(level(one.map((value, i) => pair * (value + two[i]!))) - levels.get('60,64,67')!)).toBeLessThan(1)
    expect(Math.max(...[...plain, ...built].map(pitches => peak(made(pitches))))).toBeLessThan(.9)
  }, 60_000)

  it.each(all)('in %s has one instrument, length and level for every note of a round', name => {
    const random = Math.random
    Math.random = seeded(3)
    try {
      const { lesson, state, answer } = open(name)
      let before: { voice: string, lowest: number } | undefined
      for (let round = 0; round < 20; round++) {
        lesson.stage()
        const check = () => {
          const cues = state.cues.filter(cue => cue.sound)
          const sounds = cues.map(({ sound }) => sound as Note)
          expect(new Set(sounds.map(({ voice }) => voice)).size).toBe(1)
          expect(new Set(cues.map(({ sustain, gain }) => `${sustain} ${gain}`))).toEqual(new Set([`${callLength()} ${chordGain}`]))
          // Every note knows the two others, so all three get the same factor.
          const groups = sounds.map(({ pitch, beside }) => [pitch, beside!].flat().sort((a, b) => a - b).join())
          for (let i = 0; i < groups.length; i += 3) expect(new Set(groups.slice(i, i + 3)).size).toBe(1)
          return sounds
        }
        const [first] = check() as [Note]
        const now = { voice: first.voice, lowest: first.pitch }
        expect(now.voice).not.toBe(before?.voice)
        expect(now.lowest).not.toBe(before?.lowest)
        before = now
        answer(round % 2 === 0)
        check()
      }
    } finally { Math.random = random }
  })
})

describe('the accepted answer', () => {
  it('of Major or minor fits the played chord for every chord', () => {
    for (const id of triads) for (const chosen of both) {
      const { lesson, state, listen, confirm } = open('Major or minor', only(id))
      lesson.stage()
      const notes = numbersOf(id)
      const heard = listen().map(({ pitch }) => pitch)
      expect(heard).toEqual([...notes, ...notes])
      expect(new Set(state.cues.filter(cue => cue.sound).map(({ at }) => at)).size).toBe(triadStep(notes) === 1 ? 4 : 2)
      expect(state).toMatchObject({ caption: 'Is the chord major or minor?', view: { low: notes[0], given: notes[0], names: { choices: [{ id: 'major', text: 'Major' }, { id: 'minor', text: 'Minor' }], numbered: true } } })
      const mine = triadOf(notes[0]!, chosen)
      expect(confirm({ name: chosen })).toEqual([...notes, ...notes, ...mine, ...mine])
      expect(state.verdict).toBe(chosen === kindOf(notes) ? 'Right' : 'Not quite')
      expect(state.view!.marks!.keys.filter(({ kind }) => kind === 'yours').map(({ pitch }) => pitch)).toEqual(mine)
    }
  })

  it('of Build the chord is the two played notes in either order, for every chord', () => {
    for (const id of triads) {
      const [low, middle, top] = numbersOf(id) as [number, number, number]
      const quality = kindOf([low, middle])
      for (const [keys, correct] of [
        [[low, middle, top], true], [[low, top, middle], true], [[low, quality === 'major' ? middle - 1 : middle + 1, top], false],
        [[low, middle, top + 1], false], [[low, top + 1, middle], false],
      ] as const) {
        const { lesson, state, listen, confirm } = open('Build the chord', only(id))
        lesson.stage()
        listen()
        expect(state.view).toMatchObject({ low, given: low, several: { places: [low, undefined, undefined], once: true } })
        expect(state.view!.names).toBeUndefined()
        expect(`${state.caption}`).not.toMatch(/major|minor/i)
        const sorted = [...keys].sort((a, b) => a - b)
        expect(confirm({ keys })).toEqual([low, middle, top, low, middle, top, ...sorted, ...sorted])
        expect(state.verdict, `${id} ${keys}`).toBe(correct ? 'Right' : 'Not quite')
        expect(state.result.text).toContain(quality)
      }
    }
  })

  it('of Chord changes is the whole order, for every round', () => {
    for (const id of changes) {
      const [home, ...sequence] = numbersOf(id) as [number, ...number[]]
      const swapped = [sequence[1]!, sequence[0]!, ...sequence.slice(2)]
      const last = [...sequence.slice(0, -1), [1, 4, 5].find(step => step !== sequence.at(-1))!]
      for (const [keys, correct] of [[sequence, true], [swapped, false], [last, false]] as const) {
        const { lesson, state, listen, confirm } = open('Chord changes', only(id))
        lesson.stage()
        const chords = [1, ...sequence].flatMap(step => chordOn(home, step))
        expect(listen().map(({ pitch }) => pitch)).toEqual(chords)
        expect(state.view).toMatchObject({ low: home, size: 15, given: home, several: { chords: true, places: sequence.map(() => undefined) } })
        expect(confirm({ keys })).toEqual([...chords.slice(3), ...keys.flatMap(step => chordOn(home, step))])
        expect(state.verdict, `${id} ${keys}`).toBe(correct ? 'Right' : 'Not quite')
      }
    }
  })
})

describe('the first notes', () => {
  it.each(all)('of %s are all twelve from C4 to B4, and its highest note is as planned', name => {
    const random = Math.random
    Math.random = seeded(5)
    try {
      const { lesson, state, round, answer } = open(name)
      const [firsts, heard] = [new Set<number>(), new Set<number>()]
      for (let i = 0; i < 400; i++) {
        lesson.stage()
        firsts.add(round()[0]!)
        for (const { sound } of state.cues) if (sound) heard.add((sound as Note).pitch)
        // A miss after two right answers keeps the rounds moving between the steps.
        answer(i % 3 > 0)
      }
      expect([...firsts].sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, i) => 60 + i))
      expect(Math.max(...heard)).toBe(name === 'Chord changes' ? 85 : 78)
    } finally { Math.random = random }
  })
})

describe('the results', () => {
  const told = (name: Game, id: string, answer: KeyAnswer) => {
    const { lesson, state, listen, confirm } = open(name, only(id))
    lesson.stage()
    listen()
    confirm(answer)
    return state.result.text
  }

  it('name the difference in Major or minor and Build the chord', () => {
    const [major, minor] = ['chord-60-64-67', 'chord-60-63-67'] as const
    expect(told('Major or minor', major, { name: 'major' })).toBe('This was C major: C, E and G.')
    expect(told('Major or minor', major, { name: 'minor' })).toBe('This was C major: C, E and G, but you chose minor, where the middle note is one key lower: E♭.')
    expect(told('Major or minor', minor, { name: 'major' })).toBe('This was C minor: C, E♭ and G, but you chose major, where the middle note is one key higher: E.')
    expect(told('Build the chord', minor, { keys: [60, 67, 63] })).toBe('This was C minor: C, E♭ and G.')
    expect(told('Build the chord', minor, { keys: [60, 64, 67] })).toBe('This was C minor: C, E♭ and G, but you played E instead of E♭.')
    expect(told('Build the chord', major, { keys: [60, 66, 63] })).toBe('This was C major: C, E and G, but you played E♭ and F♯ or G♭ instead of E and G.')
  })

  it('take the names of both versions from their own scales, for every chord', () => {
    for (const id of triads) for (const name of ['Major or minor', 'Build the chord'] as const) {
      const notes = numbersOf(id)
      const [quality, i] = [kindOf(notes), notes[0]! - 60]
      const mine = triadOf(notes[0]!, other(quality))
      const [right, wrong] = [names[quality][i]!.split(' '), names[other(quality)][i]!.split(' ')]
      const { lesson, state, listen, confirm, wrong: miss } = open(name, only(id))
      lesson.stage()
      listen()
      confirm(miss())
      const shown = state.view!.marks!.names
      expect(notes.map(note => shown.get(note)!.split(' ').includes(right[notes.indexOf(note)]!)), id).toEqual([true, true, true])
      expect(mine.map(note => shown.get(note)!.split(' ').includes(wrong[mine.indexOf(note)]!)), id).toEqual([true, true, true])
      // Only a key with two names shows two.
      expect([...shown.values()].some(text => text.includes(' ')), id).toBe(right[0] !== wrong[0])
      expect(state.result.text.includes(`${en.quality[other(quality)]} is written ${wrong[0]}, ${wrong[1]} and ${wrong[2]}.`), id).toBe(right[0] !== wrong[0])
    }
    const [major, minor] = ['chord-61-65-68', 'chord-68-71-75'] as const
    expect(told('Major or minor', major, { name: 'minor' })).toBe(
      'This was D♭ major: D♭, F and A♭, but you chose minor, where the middle note is one key lower: E. Minor is written C♯, E and G♯.')
    expect(told('Build the chord', minor, { keys: [68, 75, 72] })).toBe(
      'This was G♯ minor: G♯, B and D♯, but you played C instead of B. Major is written A♭, C and E♭.')
    // An answer that is neither chord shows both names of a black key outside the scale.
    expect(told('Build the chord', minor, { keys: [68, 71, 70] })).toBe('This was G♯ minor: G♯, B and D♯, but you played A♯ instead of D♯.')
    expect(told('Build the chord', major, { keys: [61, 64, 69] })).toBe('This was D♭ major: D♭, F and A♭, but you played E and A instead of F and A♭.')
  })

  it('name the chords by letter, tell of home and point to the first chord that differs', () => {
    const id = 'changes-60-1-4-5'
    const home = 'Step 1 feels like home, the place where the music comes to rest.'
    expect(told('Chord changes', id, { keys: [1, 4, 5] })).toBe(`The chords were C, F and G, on steps 1, 4 and 5. ${home}`)
    expect(told('Chord changes', id, { keys: [1, 5, 4] })).toBe(`The chords were C, F and G. Your chord 2 was G (step 5), not F (step 4). ${home}`)
    const { lesson, state, listen } = open('Chord changes', only(id))
    lesson.stage()
    listen()
    lesson.confirm({ keys: [1, 5, 4] })
    // Each chord is on the keys while it sounds.
    const shown: string[] = []
    for (const cue of [...state.cues].sort((a, b) => a.at - b.at)) {
      const before = state.marked.length
      cue.draw?.()
      if (state.marked.length > before && state.caption.includes('hord')) shown.push(`${state.caption} ${state.view!.marks!.keys.map(({ pitch }) => pitch).join()}`)
    }
    expect(shown.slice(0, 6)).toEqual([
      'Chord 1 was C. 60,64,67', 'Chord 2 was F. 65,69,72', 'Chord 3 was G. 67,71,74',
      'Your chord 1 was C. 60,64,67', 'Your chord 2 was G. 67,71,74', 'Your chord 3 was F. 65,69,72',
    ])
    expect(state.view!.marks!.keys).toEqual([
      ...[65, 69, 72].map(pitch => ({ pitch, kind: 'heard' })), ...[67, 71, 74].map(pitch => ({ pitch, kind: 'yours' })),
    ])
  })
})

describe('Change the middle note', () => {
  it('plays both chords, moves only the middle note, there and back, and leaves the count alone', () => {
    for (const quality of both) {
      const id = `chord-${triadOf(65, quality).join('-')}`
      const { lesson, state, listen, answer } = open('Build the chord', only(id))
      lesson.stage()
      answer(false)
      expect(state.view!.turning).toBe(true)
      const saved = structuredClone(state.saved)
      const [one, two] = [triadOf(65, quality), triadOf(65, other(quality))]
      lesson.turn()
      expect(listen().map(({ pitch }) => pitch)).toEqual([...one, ...two])
      expect(state.view!.marks!.keys.map(({ pitch }) => pitch)).toEqual(two)
      expect(state.caption).toBe(quality === 'major' ? 'Now it is minor: the middle note moved one key down, from A to A♭. F and C stay.' :
        'Now it is major: the middle note moved one key up, from A♭ to A. F and C stay.')
      lesson.turn()
      expect(listen().map(({ pitch }) => pitch)).toEqual([...two, ...one])
      expect(state.view!.marks!.keys.map(({ pitch }) => pitch)).toEqual(one)
      expect(state.saved).toEqual(saved)
    }
    // Each chord keeps the names it has as a round of its own, from every lowest note.
    for (const id of triads) {
      const [low] = numbersOf(id) as [number]
      const quality = kindOf(numbersOf(id))
      const { lesson, state, listen, answer } = open('Build the chord', only(id))
      lesson.stage()
      answer()
      for (const [from, to] of [[quality, other(quality)], [other(quality), quality]] as const) {
        lesson.turn()
        listen()
        const [before, after] = [names[from][low - 60]!.split(' '), names[to][low - 60]!.split(' ')]
        expect([...state.view!.marks!.names.values()], id).toEqual(after)
        expect(state.caption).toBe(`Now it is ${to}: the middle note moved one key ${to === 'minor' ? 'down' : 'up'}, from ${before[1]} to ${after[1]}. ` +
          `${before[0]} and ${before[2]} stay${before[0] === after[0] ? '' : `, now written ${after[0]} and ${after[2]}`}.`)
      }
    }
    // No other game offers it.
    for (const name of ['Major or minor', 'Chord changes'] as const) {
      const { lesson, state, answer } = open(name)
      lesson.stage()
      answer()
      expect(state.view!.turning).toBeUndefined()
    }
  })
})

describe('the steps and the goal', () => {
  const stepOf = (name: Game, id: string) => name === 'Chord changes' ? numbersOf(id).length - 2 : triadStep(numbersOf(id))

  it.each(all)('of %s move two right up and one miss down, and survive a reload', name => {
    const top = name === 'Chord changes' ? 3 : 2
    let game = open(name)
    let [step, row] = [1, 0]
    for (const [round, correct] of [true, true, true, true, true, false, true, true, false, false, false, true, true].entries()) {
      if (round % 4 === 3) game = open(name, game.state.saved)
      game.lesson.stage()
      expect(stepOf(name, game.state.saved!.used.at(-1)!), `round ${round}`).toBe(step)
      game.answer(correct)
      expect(game.state.verdict).toBe(correct ? 'Right' : 'Not quite')
      const before = step
      row = correct ? row + 1 : 0
      if (!correct) step = Math.max(1, step - 1)
      else if (row === 2) [step, row] = [Math.min(top, step + 1), 0]
      const { count } = game.state.result
      if (step > before) expect(count).toContain(`Up to step ${step}: `)
      else if (step < before) expect(count).toContain(`The next new round goes back to step ${step}: `)
      else expect(count).not.toMatch(/ step \d/)
    }
  })

  it.each(all)('of %s stay after practice, an easier retry and a review', name => {
    for (const help of ['again', 'slower', 'guided', 'easier', 'review'] as const) {
      const { lesson, state, answer, listen } = open(name)
      lesson.stage()
      answer()
      const count = structuredClone(lesson.count)
      if (help === 'easier') {
        // A practice miss offers the retry.
        lesson.stage()
        lesson.again()
        answer(false)
        lesson.next()
      } else if (help === 'review') lesson.recall({ day: 3, step: 0 })
      else {
        if (help === 'slower') state.slow = true
        lesson.stage()
        if (help === 'again') lesson.again()
        if (help === 'guided') lesson.assist()
      }
      if (help === 'guided') listen()
      else answer()
      expect(lesson.count, help).toEqual(count)
      expect(state.result.count).toContain(help === 'review' ? "Review: this does not change the level's count." : 'Practice: this round does not count.')
      expect(state.result.count).not.toMatch(/ step \d/)
      state.slow = false
      // One right answer is still one away from step 2.
      lesson.stage()
      expect(stepOf(name, state.saved!.used.at(-1)!), help).toBe(1)
      answer()
      lesson.stage()
      expect(stepOf(name, state.saved!.used.at(-1)!), help).toBe(2)
    }
  })

  it.each(all)('of %s need 5 right in a set of 6', name => {
    for (const [misses, mastered] of [[[2], true], [[2, 4], false]] as const) {
      const { lesson, state, answer } = open(name)
      for (let round = 0; round < 6; round++) {
        lesson.stage()
        answer(!misses.some(miss => miss === round))
      }
      expect(lesson.count.mastered).toBe(mastered)
      expect(state.saved!.mastered).toBe(mastered)
      expect(said(lesson.card)).toBe(mastered ? 'Mastered' : '0 right in this set, 5 of 6 needed')
    }
  })
})

describe('the rounds', () => {
  it('come back only after their whole pool was used, with a new id', () => {
    for (const [pool, draw] of [
      ...([1, 2] as const).map(step => [triadRounds[step], (used: string[]) => freshTriad(step, used)] as const),
      ...([1, 2, 3] as const).map(step => [changeRounds[step], (used: string[]) => freshChanges(step, used)] as const),
    ]) {
      const used: string[] = []
      for (let i = 0; i < pool.length; i++) used.push(draw(used).id)
      expect(new Set(used)).toEqual(new Set(pool))
      expect(draw(used).id).toMatch(/\/2$/)
    }
  })

  it.each(all)('of %s are replaced after an interruption once heard, and kept before that', name => {
    const { lesson, state, interruption, listen } = open(name)
    lesson.stage()
    const first = state.saved!.used.at(-1)
    // Home is the same in every round of its key, so Chord changes tells nothing before its fourth note.
    listen(name === 'Chord changes' ? 4 : 1)
    interruption.resume()
    expect(state.saved!.used.at(-1)).toBe(first)
    listen()
    interruption.resume()
    expect(state.saved!.used.at(-1)).not.toBe(first)
    expect(state.phase).toBe('visitor')
    expect(lesson.count.left).toBe(6)
  })
})

describe('the easier retry', () => {
  it('of Major or minor names both chords, then plays the missed one again', () => {
    const { lesson, state, listen, answer, round } = open('Major or minor', only('chord-61-64-68'))
    lesson.stage()
    answer(false)
    const { left } = lesson.count
    lesson.next()
    const [major, minor] = both.map(quality => triadOf(61, quality)) as [number[], number[]]
    const captions = state.cues.map(cue => {
      cue.draw?.()
      return state.caption
    })
    for (const text of ['This one is major.', 'This one is minor.', 'Now your chord again.']) expect(captions).toContain(text)
    lesson.again()
    expect(listen().map(({ pitch }) => pitch)).toEqual([...major, ...minor, ...minor, ...minor])
    expect(state).toMatchObject({ phase: 'question', caption: 'Is the chord major or minor?' })
    expect(round()).toEqual(minor)
    answer()
    expect(state).toMatchObject({ verdict: 'Right', result: { next: 'Next round' } })
    expect(state.result.count).toContain('Practice')
    expect(lesson.count.left).toBe(left)
    // Neither of the two named chords is new any more.
    expect(state.saved!.used.some(id => id.startsWith(`chord-${major.join('-')}`))).toBe(true)
  })

  it('of Build the chord asks only for the middle note of the same chord', () => {
    const { lesson, state, answer, round, listen } = open('Build the chord')
    lesson.stage()
    answer(false)
    const notes = round()
    const { left } = lesson.count
    lesson.next()
    listen()
    expect(round()).toEqual(notes)
    expect(state.view!.several).toEqual({ places: [notes[0], undefined, notes[2]], once: true })
    answer()
    expect(state).toMatchObject({ verdict: 'Right', result: { next: 'Next round' } })
    expect(lesson.count.left).toBe(left)
  })

  it('of Chord changes keeps the key with one chord fewer, and places the first of two', () => {
    for (const id of ['changes-63-1-4-1-5', 'changes-63-1-4-5', 'changes-63-4-5']) {
      const { lesson, state, answer, round, listen } = open('Chord changes', only(id))
      lesson.stage()
      answer(false)
      const { left } = lesson.count
      const length = numbersOf(id).length - 1
      lesson.next()
      listen()
      const [home, ...sequence] = round()
      expect(home).toBe(63)
      expect(sequence).toHaveLength(Math.max(2, length - 1))
      expect(state.view!.several!.places).toEqual(length > 2 ? sequence.map(() => undefined) : [4, undefined])
      if (length === 2) expect(sequence).toEqual([4, 5])
      answer()
      expect(state).toMatchObject({ verdict: 'Right', result: { next: 'Next round' } })
      expect(lesson.count.left).toBe(left)
    }
  })

  it.each(all)('of %s keeps the instrument, and the next round has another one after any number of retries', name => {
    for (let retries = 1; retries <= 8; retries++) {
      const { lesson, state, listen, answer } = open(name)
      lesson.stage()
      const { voice } = listen()[0]!
      answer(false)
      for (let i = 1; i <= retries; i++) {
        lesson.next()
        expect(new Set(listen().map(note => note.voice))).toEqual(new Set([voice]))
        answer(i === retries)
      }
      expect(state.result.next).toBe('Next round')
      lesson.next()
      for (const note of listen()) expect(note.voice, `${retries} retries`).not.toBe(voice)
    }
  })
})
