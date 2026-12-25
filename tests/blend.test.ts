import { describe, expect, it, vi } from 'vitest'
import { pairGain } from '../src/audio'
import { HiddenNotes, lowNote, nearestKey, partials, stillWave, touches, type ExperimentView } from '../src/experiments'
import type { KeysView } from '../src/garden'
import type { GardenAudio } from '../src/audio'
import { Interruption } from '../src/interruption'
import { BlendLesson, type BlendProgress } from '../src/lessons/blend'
import { stepOf } from '../src/lessons/birds'
import {
  blendRounds, closest, distanceOf, distances, easierSettle, effectOf, exampleSettle, freshSettle, readKeys, reviewSettle, settleRounds, settling, type Distance,
} from '../src/lessons/examples'
import { spell } from '../src/lessons/intervals'
import type { KeyProgress } from '../src/lessons/notes'
import { SettleLesson } from '../src/lessons/settle'
import { balance, callLength, generate, players, type Note } from '../src/sounds'
import { keysOpen, type Said, said, seeded } from './lesson'
import { cents, hertz, level, peak, rate, sung } from './recordings'

const kinds: Record<Distance, string> = {
  octave: 'blend', 'perfect fifth': 'blend', 'major third': 'blend', 'minor third': 'blend', 'major sixth': 'blend', 'minor sixth': 'blend',
  'minor second': 'clash', 'major second': 'clash', tritone: 'clash', 'major seventh': 'clash', 'perfect fourth': 'open', 'minor seventh': 'open',
}
const pairOf = (id: string) => id.split('/')[0]!.split('-').slice(1).map(Number) as [number, number]
const kindOf = ([one, two]: readonly number[]) => kinds[distanceOf(one!, two!)]

function blendOpen(progress?: BlendProgress) {
  const game = keysOpen<BlendProgress>((garden, play, interruption, save, host) => new BlendLesson(garden, play, interruption, save, host, progress))
  // Hears the open pair and answers it, right or not.
  const answer = (right = true) => {
    const notes = game.listen().map(({ pitch }) => pitch)
    const [first, second] = game.state.view!.names!.choices.map(({ id }) => id) as [string, string]
    const isFirst = first === 'first' ? kindOf(notes) === 'clash' : kindOf(notes) === 'blend'
    game.confirm({ name: isFirst === right ? first : second })
    return notes
  }
  return { ...game, answer }
}
const settleOpen = (progress?: KeyProgress) =>
  keysOpen<KeyProgress>((garden, play, interruption, save, host) => new SettleLesson(garden, play, interruption, save, host, progress))

const everyBlend = Object.values(blendRounds).flatMap(({ blend, clash }) => [...blend, ...clash])
const clashes = settleRounds(1, 2, 6, 11)

describe('the sound of a pair', () => {
  // Both notes with one length and one level, as GardenAudio plays them.
  const notes = new Map(players.map(voice => [voice, Array.from({ length: 25 }, (_, i) => sung(voice, 60 + i, callLength(), true))]))

  it.each(players)('of the %s is equally loud for every pair within 1 dB and stays under 0.9', voice => {
    const all = notes.get(voice)!
    const played = [...new Set([...everyBlend, ...clashes, ...Array.from({ length: 13 }, (_, i) => settling(60 + i).map(key => `settle-${60 + i}-${key}`)).flat()]
      .map(id => pairOf(id).sort((a, b) => a - b).join()))].map(pair => pair.split(',').map(Number) as [number, number])
    // Every distance except the two open ones.
    expect(new Set(played.map(([low, high]) => high - low))).toEqual(new Set([1, 2, 3, 4, 6, 7, 8, 9, 11, 12]))
    const measured = played.map(([low, high]) => {
      const [one, two] = [all[low - 60]!, all[high - 60]!]
      const gain = pairGain * balance(one, two, rate)
      const sum = one.map((value, i) => gain * (value + two[i]!))
      expect(peak(sum)).toBeLessThan(.9)
      return level(sum)
    })
    expect(Math.max(...measured) - Math.min(...measured)).toBeLessThan(1)
  }, 30_000)

  it.each(players)('of the %s stays under 0.9 with the staying note and any four keys held', voice => {
    const all = notes.get(voice)!.slice(0, 13)
    const peaks = all.map(peak)
    for (const [stays, note] of all.entries()) {
      const levels = all.map((other, i) => i === stays ? 0 : pairGain * balance(note, other, rate))
      const most = levels.map((gain, i) => gain * peaks[i]!).sort((a, b) => b - a).slice(0, 4).reduce((sum, value) => sum + value, 0)
      expect(most + Math.max(...levels) * peaks[stays]!, `${stays}`).toBeLessThan(.9)
    }
  })

  it('sings both notes with one instrument, length and level, and changes the instrument and the lowest note between rounds', () => {
    for (const game of [blendOpen(), settleOpen()]) {
      let before: { voice: string, lowest: number } | undefined
      for (let round = 0; round < 40; round++) {
        game.lesson.stage()
        // The last two notes are the question. Settle the clash starts with an example.
        const cues = game.state.cues.filter(cue => cue.sound).slice(-2)
        const [one, two] = cues.map(cue => cue.sound as Note) as [Note, Note]
        expect([one.voice, one.beside, two.beside]).toEqual([two.voice, two.pitch, one.pitch])
        expect([cues[0]!.at, cues[0]!.sustain, cues[0]!.gain]).toEqual([cues[1]!.at, cues[1]!.sustain, cues[1]!.gain])
        const now = { voice: one.voice, lowest: Math.min(one.pitch, two.pitch) }
        expect(now.voice).not.toBe(before?.voice)
        expect(now.lowest).not.toBe(before?.lowest)
        before = now
      }
    }
  })

  it('has two names that fit every distance', () => {
    const height = (name: string) => [0, 2, 4, 5, 7, 9, 11]['CDEFGAB'.indexOf(name[0]!)]! + (name.endsWith('♯') ? 1 : name.endsWith('♭') ? -1 : 0)
    for (const name of Object.keys(distances) as Distance[]) for (let low = 60; low < 72; low++) {
      const names = spell(low, name)
      expect(names.map(one => (height(one) + 12) % 12), `${name} ${low}`).toEqual([low % 12, (low + distances[name]) % 12])
    }
  })
})

describe('Blend or clash', () => {
  it('accepts exactly the answer that fits the played pair, for every round of every step', () => {
    const steps = { 1: ['octave', 'perfect fifth', 'minor second'], 2: ['major third', 'major sixth', 'major second', 'major seventh'], 3: ['minor third', 'minor sixth', 'major second', 'tritone'] }
    for (const step of [1, 2, 3] as const) {
      const rounds = [...blendRounds[step].blend, ...blendRounds[step].clash]
      expect(new Set(rounds.map(id => distanceOf(...pairOf(id))))).toEqual(new Set(steps[step]))
      for (const [kind, name] of [['blend', 'blend'], ['clash', 'clash']] as const) for (const id of blendRounds[step][kind]) {
        const [low, high] = pairOf(id)
        expect(kindOf([low, high])).toBe(kind)
        // Every other round of the step was used. The open set lacks one round, of this kind, and leads to this step.
        const past = blendRounds[step === 1 ? 2 : 1]
        const answers = { 1: [0, 0, 0, 0, 0], 2: [0, 0, 0, 1, 1], 3: [1, 1, 1, 1, 1] }[step]
        const trials = answers.map((correct, i) => ({
          id: `${past[i % 2 === (kind === 'blend' ? 1 : 0) ? 'blend' : 'clash'][0]!}/${i + 50}`, correct: !!correct, independent: true, guided: false,
        }))
        expect(stepOf(trials)).toBe(step)
        for (const chosen of ['blend', 'clash']) {
          const { lesson, state, listen, confirm } = blendOpen({ used: rounds.filter(round => round !== id), trials, mastered: false, taught: 0, listened: 0 })
          lesson.stage()
          expect(listen().map(({ pitch }) => pitch)).toEqual([low, high, low, high])
          expect(state).toMatchObject({ phase: 'question', caption: 'Do they blend or clash?', view: { active: [], confirm: 'Choose', names: { choices: [{ id: 'blend', text: 'Blend' }, { id: 'clash', text: 'Clash' }], numbered: true } } })
          const after = confirm({ name: chosen })
          const example = [low, low + (chosen === 'blend' ? 7 : 1)]
          expect(after).toEqual([low, high, low, high, ...chosen === name ? [] : example])
          expect(state.verdict).toBe(chosen === name ? 'Right' : 'Not quite')
          expect(state.result.text).toContain(`This distance is ${high - low === 12 ? 'an' : 'a'} ${distanceOf(low, high)}.`)
          expect([...state.view!.marks!.names.keys()]).toEqual([low, high])
        }
      }
    }
  })

  it('says what was heard, and once after the first finished set what blending depends on', () => {
    const { lesson, state, answer } = blendOpen()
    const depends = 'What blends also depends on what you are used to, the style and the music around it.'
    const texts = []
    for (let round = 0; round < 13; round++) {
      lesson.stage()
      const [low, high] = answer() as [number, number]
      const name = distanceOf(low, high)
      if (kinds[name] !== 'open') expect(state.result.text).toContain(`${spell(low, name).join(' and ')} ${kinds[name]}. This distance is a`)
      texts.push(state.result.text.includes(depends))
    }
    expect(texts.flatMap((said, i) => said ? [i] : [])).toEqual([5])
  })

  it('holds three blends and three clashes in every counted set, also with practice, retries, listening rounds and reloads between', () => {
    const random = seeded(11)
    const spy = vi.spyOn(Math, 'random').mockImplementation(random)
    let game = blendOpen()
    const orders = new Set<string>()
    for (let round = 0; round < 700; round++) {
      game.lesson.stage()
      const what = random()
      if (what < .15) game.lesson.again()
      else if (what < .25) game.lesson.recall({ day: 3, step: 0 })
      else if (what < .3) {
        // Left unanswered after it was heard.
        game.listen()
        game.interruption.resume()
      }
      const right = random() < .7
      game.answer(right)
      if (!right && random() < .5) {
        game.lesson.next()
        game.answer()
      }
      if (random() < .1) game = blendOpen(game.state.saved!)
    }
    spy.mockRestore()
    const counted = game.state.saved!.trials.filter(trial => trial.independent).map(({ id }) => kindOf(pairOf(id)))
    expect(counted.length).toBeGreaterThan(300)
    for (let set = 0; set + 6 <= counted.length; set += 6) {
      const kinds = counted.slice(set, set + 6)
      expect(kinds.filter(kind => kind === 'blend')).toHaveLength(3)
      expect(kinds.filter(kind => kind === 'clash')).toHaveLength(3)
      orders.add(kinds.join())
    }
    // Three of six in any order make 20 orders.
    expect(orders.size).toBeGreaterThan(15)
  })

  it('returns a used round only after the whole pool, with a new id', () => {
    const { lesson, state, answer } = blendOpen()
    // Misses keep the game on step 1.
    for (let round = 0; round < 60; round++) {
      lesson.stage()
      answer(false)
    }
    const { used } = state.saved!
    expect(new Set(used).size).toBe(used.length)
    for (const pool of [blendRounds[1].blend, blendRounds[1].clash]) {
      const ids = used.filter(id => pool.includes(id.split('/')[0]!))
      expect(new Set(ids.slice(0, pool.length))).toEqual(new Set(pool))
      expect(ids.slice(pool.length).every(id => id.includes('/'))).toBe(true)
    }
  })

  it('moves two right answers up and one miss down, and nothing else moves the step, also after a reload', () => {
    const game = blendOpen()
    const step = (open = game) => stepOf(open.state.saved!.trials)
    const play = (right: boolean) => {
      game.lesson.stage()
      game.answer(right)
      return game.state.result.count
    }
    expect(play(true)).not.toContain('step')
    expect(play(true)).toContain('Up to step 2: pairs that are harder to tell apart.')
    // The retry after a miss, help and reviews keep the step.
    expect(play(false)).toContain('The next new round goes back to step 1')
    game.lesson.next()
    game.answer()
    expect(game.state.result.count).not.toContain('step')
    game.lesson.stage()
    game.lesson.again()
    game.answer()
    game.lesson.recall({ day: 7, step: 0 })
    game.answer()
    expect([step(), game.lesson.count.left]).toEqual([1, 3])
    play(true)
    play(true)
    expect(step()).toBe(2)
    const later = blendOpen(game.state.saved!)
    later.lesson.stage()
    expect([...blendRounds[2].blend, ...blendRounds[2].clash]).toContain(later.state.saved!.used.at(-1)!.split('/')[0])
  })

  it('plays one listening round after each finished set, says first that it has no score, and judges nothing', () => {
    let game = blendOpen()
    for (let set = 0; set < 3; set++) {
      for (let round = 0; round < 6; round++) {
        game.lesson.stage()
        expect(game.state.caption).not.toContain('score')
        game.answer(round > 0)
      }
      // It also waits for the next visit.
      if (set === 1) game = blendOpen(game.state.saved!)
      const { trials } = set === 1 ? { trials: undefined } : game.state.saved!
      game.lesson.stage()
      expect(game.state.caption).toBe('A listening round without a score. Two notes sound together, twice.')
      const notes = game.listen().map(({ pitch }) => pitch)
      expect(kindOf(notes)).toBe('open')
      expect(game.state.caption).toBe('No score here. What do you hear, blend or clash?')
      const { count, completed } = { count: game.lesson.count, completed: game.state.completed }
      game.confirm({ name: set % 2 ? 'blend' : 'clash' })
      expect(game.state.verdict).toBe('')
      expect(game.state.result.text).toMatch(/^You heard a (blend|clash)\. .* are a (perfect fourth|minor seventh)\. People and styles differ on it/)
      expect(game.state.result.count).toBe('This listening round has no score.')
      expect([game.lesson.count, game.state.completed]).toEqual([count, completed])
      if (trials) expect(game.state.saved!.trials).toEqual(trials)
    }
  })

  it('asks in the easier retry which of a fifth and a minor second from one note clashes, and counts nothing', () => {
    const { lesson, state, listen, confirm, answer } = blendOpen()
    lesson.stage()
    answer(false)
    expect(state.result.next).toBe('Easier retry')
    const { left } = lesson.count
    const places = new Set<string>()
    for (let i = 0; i < 24; i++) {
      lesson.next()
      const notes = listen().map(({ pitch }) => pitch)
      expect([notes.length, notes[0]]).toEqual([4, notes[2]])
      const sizes = [notes[1]! - notes[0]!, notes[3]! - notes[2]!]
      expect([...sizes].sort()).toEqual([1, 7])
      expect(state.caption).toBe('Which one clashes, first or second?')
      const place = ['first', 'second'][sizes.indexOf(1)]!
      places.add(place)
      const wrong = i < 23
      confirm({ name: wrong ? ['second', 'first'][sizes.indexOf(1)]! : place })
      expect(state.verdict).toBe(wrong ? 'Not quite' : 'Right')
      expect(state.result.text).toContain(`The ${place.toLowerCase()} pair clashes`)
    }
    expect([places.size, lesson.count.left]).toEqual([2, left])
  })

  it('never counts Again, Slower or Play with me', () => {
    for (const help of ['again', 'slower', 'guided'] as const) {
      const { lesson, state, listen, answer } = blendOpen()
      state.slow = help === 'slower'
      lesson.stage()
      if (help === 'again') lesson.again()
      if (help === 'guided') {
        lesson.assist()
        listen()
      } else answer()
      expect(lesson.count.left).toBe(6)
      expect(state.result.count).toContain('Practice: this round does not count.')
    }
  })
})

describe('Settle the clash', () => {
  it('accepts every key that settles a clash, no key that clashes, and finishes nothing with an open key', () => {
    expect(clashes).toHaveLength(64)
    for (const id of clashes) {
      const [stays, moves] = pairOf(id)
      const keys = Array.from({ length: 13 }, (_, i) => 60 + i).filter(key => key !== stays)
      expect(keys).toContain(moves)
      expect(keys.filter(key => kindOf([stays, key]) === 'blend').length).toBeGreaterThanOrEqual(2)
      for (const key of keys) {
        const { lesson, state, listen } = settleOpen({ used: clashes.filter(other => other !== id), trials: [], mastered: false, taught: 0 })
        lesson.stage()
        listen()
        // The staying key is off, and it sounds with every other one.
        expect(state.view).toMatchObject({ roles: { stays, moves }, active: keys, confirm: 'Choose' })
        expect(lesson.beside).toBe(stays)
        lesson.confirm({ key })
        const kind = kindOf([stays, key])
        expect(state.saved!.trials).toHaveLength(kind === 'open' ? 0 : 1)
        if (kind !== 'open') {
          expect(state.verdict, `${id} ${key}`).toBe(kind === 'blend' ? 'Right' : 'Not quite')
          continue
        }
        expect([state.phase, state.verdict, state.completed]).toEqual(['question', '', 0])
        expect(state.caption).toBe('This key is open: some people hear a blend, others a clash. Choose another one.')
        lesson.confirm({ key: closest(settling(stays), key) })
        expect(state.verdict).toBe('Right')
        expect(state.saved!.trials).toMatchObject([{ id, correct: true, independent: true }])
      }
    }
  })

  it('starts each visit with an example on other notes, and no later round', () => {
    const { lesson, state, listen, confirm } = settleOpen()
    for (let visit = 0; visit < 30; visit++) {
      lesson.stage()
      expect(state.view!.roles).toBeUndefined()
      const notes = listen().map(({ pitch }) => pitch)
      expect(notes).toHaveLength(6)
      const [stays, moves, same, calm, ...question] = notes as [number, number, number, number, number, number]
      expect([kindOf([stays, moves]), same, kindOf([stays, calm]), kindOf(question)]).toEqual(['clash', stays, 'blend', 'clash'])
      expect([stays, moves, calm].filter(note => question.includes(note))).toEqual([])
      expect(state.view!.roles).toEqual({ stays: question[0], moves: question[1] })
      confirm({ key: settling(question[0]!)[0]! })
      lesson.next()
      expect(listen()).toHaveLength(2)
    }
    for (const id of clashes) expect(exampleSettle(pairOf(id))).toHaveLength(3)
  })

  it('replays the clash and the own pair, then the closest key after a miss, and shows every accepted key', () => {
    for (const right of [true, false]) {
      const { lesson, state, listen, confirm } = settleOpen()
      lesson.stage()
      listen()
      const { stays, moves } = state.view!.roles!
      const key = right ? settling(stays)[0]! : moves
      const near = closest(settling(stays), moves)
      expect(confirm({ key })).toEqual([stays, moves, stays, key, stays, key, ...right ? [] : [stays, near]])
      const { marks } = state.view!
      expect(marks!.keys.filter(({ kind }) => kind === 'fits').map(({ pitch }) => pitch)).toEqual(settling(stays))
      expect(state.result.text).toContain('A clash is not a mistake. It makes tension, and the calm sound after it feels like rest.')
      lesson.stage()
      listen()
      confirm({ key: settling(state.view!.roles!.stays)[0]! })
      expect(state.result.text).not.toContain('not a mistake')
    }
  })

  it('offers three keys in the easier retry: one settles the same clash and two clash', () => {
    const { lesson, state, listen, confirm } = settleOpen()
    lesson.stage()
    const [voice] = listen().slice(-1).map(note => note.voice)
    const { stays, moves } = state.view!.roles!
    confirm({ key: moves })
    const { left } = lesson.count
    for (let i = 0; i < 12; i++) {
      lesson.next()
      expect(listen().map(note => [note.pitch, note.voice])).toEqual([[stays, voice], [moves, voice]])
      const { active, roles } = state.view!
      expect(roles).toEqual({ stays, moves })
      expect(active!.map(key => kindOf([stays, key])).sort()).toEqual(['blend', 'clash', 'clash'])
      confirm({ key: active!.find(key => kindOf([stays, key]) === (i < 11 ? 'clash' : 'blend'))! })
      expect(state.verdict).toBe(i < 11 ? 'Not quite' : 'Right')
    }
    expect(lesson.count.left).toBe(left)
    for (const id of clashes) {
      const { notes } = easierSettle(readKeys(`settle-flute-${pairOf(id).join('-')}`), [])
      expect(new Set(notes).size).toBe(5)
      expect(notes.slice(2).map(key => kindOf([notes[0]!, key]))).toEqual(['blend', 'clash', 'clash'])
    }
  })

  it('replays the clash and the calm pair with Again after Play with me, and the round does not count', () => {
    const { lesson, state, listen } = settleOpen()
    lesson.stage()
    listen()
    const { stays, moves } = state.view!.roles!
    const { left } = lesson.count
    const notes = [stays, moves, stays, closest(settling(stays), moves)]
    lesson.assist()
    expect(listen().map(({ pitch }) => pitch)).toEqual(notes)
    const { text } = state.result
    for (let i = 0; i < 2; i++) {
      lesson.again()
      expect(listen().map(({ pitch }) => pitch)).toEqual(notes)
      expect(state.result.text).toBe(text)
    }
    expect(lesson.count).toMatchObject({ left, right: 0 })
    expect(state.saved!.trials).toMatchObject([{ guided: true, independent: false }])
  })

  it('replays the same notes with Again after an own answer', () => {
    for (const right of [true, false]) {
      const { lesson, state, listen, confirm } = settleOpen()
      lesson.stage()
      listen()
      const { stays, moves } = state.view!.roles!
      const key = right ? settling(stays)[0]! : moves
      confirm({ key })
      lesson.again()
      expect(listen().map(({ pitch }) => pitch))
        .toEqual([stays, moves, stays, key, stays, key, ...right ? [] : [stays, closest(settling(stays), moves)]])
    }
  })

  it('changes the instrument in the next round after any number of easier retries', () => {
    for (let retries = 1; retries <= 8; retries++) {
      const { lesson, state, listen, confirm } = settleOpen()
      lesson.stage()
      const { voice } = listen().at(-1)!
      const { stays, moves } = state.view!.roles!
      confirm({ key: moves })
      for (let i = 1; i <= retries; i++) {
        lesson.next()
        expect(listen().map(note => note.voice)).toEqual([voice, voice])
        confirm({ key: state.view!.active!.find(key => kindOf([stays, key]) === (i < retries ? 'clash' : 'blend'))! })
      }
      expect(state.result.next).toBe('Next round')
      lesson.next()
      for (const note of listen()) expect(note.voice, `${retries} retries`).not.toBe(voice)
    }
  })

  it('asks in counted rounds and reviews only for clashes', () => {
    const used: string[] = []
    for (let i = 0; i < 128; i++) used.push(freshSettle(used).id)
    expect(new Set(used).size).toBe(128)
    expect(new Set(used.slice(0, 64))).toEqual(new Set(clashes))
    for (const [day, names] of [[1, ['minor second']], [3, ['major second', 'major seventh']], [7, ['tritone']]] as const) {
      for (let i = 0; i < 40; i++) expect(names).toContain(distanceOf(...reviewSettle(day, []).notes as [number, number]))
    }
    expect([...everyBlend, ...clashes].some(id => effectOf(...pairOf(id)) === 'open')).toBe(false)
  })
})

describe('Hidden notes', () => {
  it('has five hidden notes of C3 at two to six times its pitch, near C4, G4, C5, E5 and G5', () => {
    const [base, ...hidden] = partials(lowNote)
    expect(base!.hz).toBeCloseTo(130.81, 2)
    expect(hidden.map(({ hz }) => +(hz / base!.hz).toFixed(6))).toEqual([2, 3, 4, 5, 6])
    expect(hidden.map(({ hz }) => nearestKey(hz))).toEqual([60, 67, 72, 76, 79])
    for (const { gain } of hidden) expect(gain).toBeLessThan(base!.gain)
    // Only the fourth one is clearly off its key.
    expect(hidden.map(({ hz }, i) => Math.round(1200 * Math.log2(hz / hertz([60, 67, 72, 76, 79][i]!))))).toEqual([0, 2, 0, -14, 2])
    // The made samples have these pitches.
    for (const [i, note] of hidden.entries()) expect(Math.abs(cents(generate({ voice: 'generated', waves: [note], ms: 600 }, rate), [60, 67, 72, 76, 79][i]!) - [0, 2, 0, -14, 2][i]!)).toBeLessThan(2)
  })

  it('finds two matches and no rub in C4 and G4, six rubs and no match in C4 and C♯4', () => {
    expect(touches(60, 67)).toEqual([{ kind: 'match', left: 2, right: 1 }, { kind: 'match', left: 5, right: 3 }])
    expect(touches(60, 61)).toEqual([0, 1, 2, 3, 4, 5].map(i => ({ kind: 'rub', left: i, right: i })))
  })

  it('stays under 0.9 and starts and ends without a step', () => {
    for (const waves of [partials(lowNote), [60, 67].flatMap(partials), [60, 61].flatMap(partials)]) {
      const data = generate({ voice: 'generated', waves, ms: 1200 }, 48000)
      expect(peak(data)).toBeLessThan(.9)
      expect(Math.max(Math.abs(data[1]!), Math.abs(data.at(-1)!))).toBeLessThan(.001)
    }
  })

  it('shows a note, a drawing and an explanation only after their sound has played', () => {
    let cues: { at: number, draw?: () => void }[] = []
    let view: Said<ExperimentView & { name: 'Hidden notes' }> | undefined
    const garden = { showKeys(_phase: string, _text: unknown, shown: KeysView) { view = said(shown.experiment) as typeof view }, wave() {} }
    const hidden = new HiddenNotes(garden, next => { cues = next }, new Interruption({ pause() {} } as GardenAudio))
    const finish = () => cues.forEach(cue => cue.draw?.())
    hidden.open()
    expect(view).toMatchObject({ part: 0, found: [], pairs: [], texts: [] })
    hidden.hear(4)
    expect(view!.found).toEqual([])
    // Another press cuts it off, so it stays hidden.
    hidden.hear(2)
    finish()
    expect(view).toMatchObject({ found: [2], texts: ['One note holds quieter, higher notes. They are called overtones.'] })
    hidden.hear(4)
    finish()
    expect(view!.texts[1]).toContain('only close to E5')
    hidden.turn(1)
    for (const which of [0, 1]) {
      hidden.pair(which)
      expect(view!.pairs).toHaveLength(which)
      expect(view!.texts).toEqual([])
      finish()
      expect(view).toMatchObject({ drawn: which })
    }
    expect(view!.texts).toEqual(['In a fifth, some hidden notes match. In a minor second, they rub against each other, and you hear that as rough.'])
  })
})

it('draws the still picture of two tones: a full wave in step, and silence where they cancel', () => {
  expect(peak(stillWave(440))).toBeCloseTo(1, 3)
  // 10 Hz apart they cancel every tenth of a second, first after a twentieth.
  expect(peak(stillWave(450).slice(2390, 2410))).toBeLessThan(.03)
})
