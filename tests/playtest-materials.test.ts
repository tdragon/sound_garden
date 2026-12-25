import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { freshPattern, patterns } from '../src/lessons/examples'
import { en } from '../src/texts/en'
import { instruction } from '../src/map'
import { blendStages, chordStages, keyStages, pitchStages } from '../src/review'

// The English garden guide and the list of shortcuts.
const help = [...Object.values(en.guide), ...Object.values(en.shortcuts).map(([keys, what]) => `<dt>${keys}</dt> ${what}`)].join('\n')
const read = (path: string) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const section = (text: string, heading: string) => text.split(`\n${heading}\n`)[1]?.split(/^#{2,3} /m)[0] ?? ''

const source = section(read('docs/sound-garden.md'), '## Six-beginner playtest')
const guide = read('docs/playtest-guide.md')
const observations = read('docs/playtest-observations.md')
const results = read('docs/playtest-results.md')

// Every table as rows of cells. The first row is the header.
function tables(text: string) {
  return [...text.matchAll(/(?:^\|.*\|$\n?)+/gm)].map(([table]) =>
    table.trim().split('\n').map(line => line.slice(1, -1).split('|').map(cell => cell.trim()))
      .filter((_, row) => row !== 1))
}
const quotes = (text: string) => [...text.matchAll(/“([^”]+)”/g)].map(match => match[1]!)
const table = (text: string, first: string) => tables(text).find(rows => rows[0]![0] === first)!

const [sheet, targets] = tables(source) as [string[][], string[][]]
const setups = [
  ['P1', 'touch / speakers', 'keyboard / Bluetooth'],
  ['P2', 'touch / speakers', 'keyboard / Bluetooth'],
  ['P3', 'touch / Bluetooth', 'keyboard / speakers'],
  ['P4', 'keyboard / speakers', 'touch / Bluetooth'],
  ['P5', 'keyboard / Bluetooth', 'touch / speakers'],
  ['P6', 'keyboard / Bluetooth', 'touch / speakers'],
]
const ids = setups.map(([id]) => id)
const tuneGames = ['Tune by ear', 'Songbook', 'Add the chords', 'Lead the band'] as const
const experiments = ['Slide two tones', 'Hidden notes'] as const

it.each(['README.md', 'docs/sound-garden.md'])('%s describes the activities, the instruction, the count and the bird steps', path => {
  const text = read(path)
  for (const to of ['Birds', 'Walk', 'Woodpecker', 'Concert', 'Stage 1', 'Stage 2', 'Stage 3', ...pitchStages, ...keyStages, ...blendStages, ...experiments, ...chordStages, ...tuneGames, 'Mix', 'Play the keys'] as const) {
    expect(text).toContain(instruction(en, to).title)
  }
  expect(text).toMatch(/what you will hear, what to do, the control and why/i)
  expect(text).toMatch(/how many answers are right in this set, how many are still needed and how many rounds are left/)
  for (const step of [/flute against a trumpet or a violin/i, /violin against a trumpet/i, /flute against a clarinet/i]) {
    expect(text).toMatch(step)
  }
  expect(text).toContain('Two counted right answers in a row move up one step.')
  expect(text).toMatch(/flute plays C5 .*cello G3/i)
  expect(text).toMatch(/easier retry.*maraca/i)
  expect(text).not.toMatch(/whistle|buzz|husky|rattle/i)
})

// The part of a file from a heading to the next one of the same or a higher level.
function part(path: string, heading: string) {
  const text = read(path)
  const level = heading.indexOf(' ')
  const start = text.indexOf(`\n${heading}\n`)
  expect(start, `${path}: ${heading}`).toBeGreaterThan(-1)
  return text.slice(start + heading.length + 2).split(new RegExp(`^#{1,${level}} `, 'm'))[0]!
}

it('the design, the README and the garden guide name the on-time zone, the one allowed slip and the practice walk', () => {
  const design = 'docs/sound-garden.md'
  const answers = part(design, '## Map, instructions and answers')
  expect(answers).toMatch(/\*\*Step row\.\*\*[\s\S]*the on-time zone\. It reaches 15% of a step to each side[\s\S]*\*\*Answer\.\*\*/)
  expect(answers).toContain('A walk has one allowed slip: one step may be missed, early or late. An extra tap makes the round not right.')
  expect(answers).toMatch(/\*\*Graph\.\*\*.*On-time zone/)
  expect(part(design, '### Stage 2. Keep the beat: pulse')).toContain('**Practice walk:** The very first round is a practice walk at 80 bpm')
  for (const text of [part('README.md', '## Pulse and rhythm'), help]) {
    expect(text).toMatch(/on-time zone/i)
    expect(text).toMatch(/one step may be missed, early or late/i)
    expect(text).toMatch(/practice.*keeps its sound/)
  }
})

it('the design, the README and the garden guide describe Your results, the rule for a weak area and what is stored', () => {
  for (const text of [read('README.md'), read('docs/sound-garden.md'), help]) {
    expect(text).toContain('Your results')
    expect(text).toContain('Not enough rounds yet')
    expect(text).toMatch(/in at least 3 and in 30% or more of (those|them)/)
    expect(text).toMatch(/fewer than 70%/)
    expect(text).toMatch(/what was asked and what went wrong/)
  }
  for (const text of [part('README.md', '## Return visits and reviews'), part('docs/sound-garden.md', '## First release')]) {
    expect(text).toMatch(/latest 100 answers without help and its latest 50 with help in full/)
  }
  expect(part('README.md', '## Focused checks')).toContain('npm run e2e -- tests/e2e/stats.spec.ts')
})

describe('the pitch games in the documents', () => {
  const design = 'docs/sound-garden.md'
  const steps = {
    'Higher or lower': [/1\. An octave or a fifth apart \(12 or 7 semitones\)/, /2\. A third apart \(3 or 4\)/, /3\. Neighbouring notes \(1 or 2\)/],
    'Order the notes': [/1\. Three birds, each at least 4 semitones from the next/, /2\. Three birds on notes next to each other/, /3\. Four birds on notes next to each other/],
    'Follow the tune': [],
  }
  const retries = {
    'Higher or lower': 'The same question with a gap one step wider. At step 1 it is an octave.',
    'Order the notes': 'After four birds, three birds. After three birds, wider gaps. At step 1, two birds an octave apart.',
    'Follow the tune': 'A new tune where every move that is not Same is at least 5 semitones.',
  }
  const reviews = {
    'Higher or lower': 'Day 1, an octave or a fifth. Day 3, a third. Day 7, neighbouring notes.',
    'Order the notes': 'Day 1, step 1. Day 3, step 2. Day 7, step 3.',
    'Follow the tune': 'Day 1, a tune with a rise. Day 3, a tune with a repeated note. Day 7, a tune that changes direction.',
  }

  it.each(pitchStages)('stage 4 gives %s its steps, easier retry, goal and reviews', stage => {
    expect(part(design, '### Stage 4. Pitch and contour')).toContain(`#### ${stage}\n`)
    const game = part(design, '#### ' + stage)
    expect(game).toContain(`**Easier retry:** ${retries[stage]}`)
    expect(game).toContain('**Mastery:** 5 of 6 right in one set.')
    expect(game).toContain(`**Review:** ${reviews[stage]}`)
    for (const step of steps[stage]) expect(game).toMatch(step)
  })

  it('the design lists the games, their controls and stage 4 in the release', () => {
    const map = part(design, '## Map, instructions and answers')
    for (const stage of pitchStages) expect(map).toContain(`**${stage}**`)
    const controls = part(design, '## Controls and listening comfort')
    for (const text of ['Press 1 to 4', 'Move left', 'Move right']) expect(controls).toContain(text)
    const release = part(design, '## First release')
    expect(release).toContain('Stage 4 is in the game')
  })

  it('the README has the cards, steps, controls and checks', () => {
    const rows = table(part('README.md', '## Controls'), 'Activity')
    for (const stage of pitchStages) expect(rows.find(([name]) => name === stage)?.[2]).toContain('5 of 6')
    const games = part('README.md', '## Pitch games')
    expect(games).toContain('Step 1 is an octave or a fifth apart, step 2 a third, and step 3 neighbouring notes.')
    expect(games).toContain('Step 1 is three birds with wide gaps, step 2 three birds on neighbouring notes, and step 3 four birds on neighbouring notes.')
    const controls = part('README.md', '## Controls')
    for (const text of ['press 1 to 4', '**Move left**', '**Move right**', '**Up**, **Same** or **Down**']) expect(controls).toContain(text)
    const checks = part('README.md', '## Focused checks')
    for (const line of ['npm test -- tests/pitch.test.ts', 'npm run e2e -- tests/e2e/pitch.spec.ts']) expect(checks).toContain(line)
  })

  it('the garden guide covers the three games and their keys', () => {
      for (const text of [...pitchStages, 'Move left', 'Move right', 'Up, Same or Down', '<dt>1 to 4</dt>']) expect(help).toContain(text)
  })
})

describe('the piano in the documents', () => {
  const design = 'docs/sound-garden.md'

  it('stages 5 and 6 give the practice, goals, easier retries and reviews of the game', () => {
    const notes = part(design, '### Stage 5. Named notes on keys and staff')
    for (const text of ['Two practice rounds, once.', '**Easier retry:** Middle C, then one note, C or D.',
      '**Mastery:** 8 right notes in a set of 10, which is five rounds.',
      '**Review:** Day 1, middle C, then D, with key, name and place. Day 3, F and G in random order, with all three. Day 7, one note is heard']) {
      expect(notes).toContain(text)
    }
    const leaps = part(design, '### Stage 6. Intervals')
    for (const text of ['Three practice rounds, once: C4–D4, C4–G4, then one of these two leaps from F4.', 'two practice rounds, C4–E4 and C4–E♭4, once',
      '**Easier retry:** Two leaps from C4', 'hold each leap of the part at least twice',
      '**Mastery:** 5 of 6 right in one set of part 1, then 7 of 8 right in one set of part 2 with all four leaps, both thirds included.',
      '**Review:** Day 1, copy and name a major second. Day 3, a perfect fifth from a first note other than C. Day 7, two leaps of different size between C5 and C6']) {
      expect(leaps).toContain(text)
    }
  })

  it('the design lists 26 activities, the keys and no stage for later', () => {
    const map = part(design, '## Map, instructions and answers')
    expect(map).toContain('lists 26 activities')
    for (const name of [...keyStages, 'Play the keys']) expect(map).toContain(`**${name}**`)
    const controls = part(design, '## Controls and listening comfort')
    for (const text of ['A W S E D F T G Y H U J K', 'Space to hold and release', 'Shift+S is Slower']) expect(controls).toContain(text)
    const release = part(design, '## First release')
    expect(release).toContain('Ship stages 1–10')
    expect(release).toContain('No stage is left for later.')
    expect(read(design)).not.toMatch(/eleven activities|fourteen activities|18 activities|stages 5–8|stages 7 and 8 for later|stages 8 and 9 for later|22 activities|only stage 10 for later/)
  })

  it('the README has the cards, goals, controls and checks', () => {
    const rows = table(part('README.md', '## Controls'), 'Activity')
    expect(rows).toHaveLength(27)
    expect(rows.find(([name]) => name === 'Named notes')![2]).toContain('8 of 10')
    expect(rows.find(([name]) => name === 'Intervals')![2]).toBe('Part 1: 5 of 6 needed. Part 2: 7 of 8 needed')
    expect(rows.find(([name]) => name === 'Play the keys')![2]).toBe('Free play')
    const controls = part('README.md', '## Controls')
    for (const text of ['A W S E D F T G Y H U J K', 'Slower is Shift+S']) expect(controls).toContain(text)
    const keys = part('README.md', '## Piano keys')
    for (const text of ['8 right notes in a set of 10', 'needs 5 of 6', 'needs 7 of 8']) expect(keys).toContain(text)
    const checks = part('README.md', '## Focused checks')
    for (const file of ['tests/keys.test.ts', 'tests/notes.test.ts', 'tests/intervals.test.ts', 'tests/e2e/keys.spec.ts']) expect(checks).toContain(file)
  })

  it('the garden guide covers the three activities, their goals, the reviews and the keys', () => {
      for (const text of ['In Named notes', 'In Intervals', 'In Play the keys', '8 right notes in a set of 10', '5 right answers in a set of 6 rounds. Part 2',
      '7 of 8', 'after 1, 3 and 7 days', '<dt>A W S E D F T G Y H U J K</dt>', '<dt>← / → on the piano</dt>', '<dt>Space on the piano</dt>', '<dt>Shift+S</dt>']) {
      expect(help).toContain(text)
    }
  })
})

describe('Blend, clash and rest in the documents', () => {
  const design = 'docs/sound-garden.md'

  it('stage 7 stands between Intervals and the scales, with both games and both experiments', () => {
    const headings = [...read(design).matchAll(/^### (Stage \d+\. .*)$/gm)].map(match => match[1])
    expect(headings.slice(-5)).toEqual(['Stage 6. Intervals', 'Stage 7. Blend, clash and rest', 'Stage 8. Major and natural minor scales', 'Stage 9. Major and minor chords', 'Stage 10. A familiar phrase by ear'])
    const stage = part(design, '### Stage 7. Blend, clash and rest')
    for (const name of [...blendStages, ...experiments]) expect(stage).toContain(`#### ${name}\n`)
    for (const [name, retry, review] of [
      ['Blend or clash', 'A fifth and a minor second from the same lowest note', 'Day 1, a pair from step 1. Day 3, step 2. Day 7, step 3.'],
      ['Settle the clash', 'The same clash with only three active keys. One settles it and two clash.', 'Day 1, a minor second. Day 3, a major second or a major seventh. Day 7, a tritone.'],
    ]) {
      const game = part(design, `#### ${name}`)
      for (const text of ['**Mini-game:**', '**Feedback:**', `**Easier retry:** ${retry}`, '**Mastery:** 5 of 6 right in one set.', `**Review:** ${review}`]) expect(game).toContain(text)
    }
    for (const name of experiments) expect(part(design, `#### ${name}`)).toContain('An experiment without a score.')
  })

  it('the map, the controls and the release cover the four activities', () => {
    const map = part(design, '## Map, instructions and answers')
    for (const name of [...blendStages, ...experiments]) expect(map).toContain(`**${name}**`)
    const controls = part(design, '## Controls and listening comfort')
    for (const name of [...blendStages, ...experiments]) expect(controls).toContain(name)
    expect(part(design, '## First release')).toContain('stage 7 with its two games and two experiments')
  })

  it('the README has the cards, goals, controls and checks', () => {
    const rows = table(part('README.md', '## Controls'), 'Activity')
    const names = rows.map(([name]) => name)
    expect(names.slice(names.indexOf('Intervals'), names.indexOf('Mix') + 1)).toEqual(['Intervals', 'Blend or clash', 'Slide two tones', 'Hidden notes', 'Settle the clash', ...chordStages, ...tuneGames, 'Mix'])
    for (const name of blendStages) expect(rows.find(row => row[0] === name)![2]).toContain('5 of 6')
    for (const name of experiments) expect(rows.find(row => row[0] === name)![2]).toBe('Experiment, no score')
    const controls = part('README.md', '## Controls')
    for (const text of ['**Blend** or **Clash** or press 1 or 2', '**−** or **+**', 'arrow keys']) expect(controls).toContain(text)
    expect(part('README.md', '## Answers and the count')).toContain('In the fifteen counted levels (')
    const games = part('README.md', '## Blend, clash and rest')
    for (const name of [...blendStages, ...experiments]) expect(games).toContain(`**${name}:**`)
    expect(games.match(/You need 5 right answers in a set of 6 rounds\./g)).toHaveLength(2)
    const checks = part('README.md', '## Focused checks')
    for (const file of ['npm test -- tests/blend.test.ts', 'npm run e2e -- tests/e2e/blend.spec.ts']) expect(checks).toContain(file)
  })

  it('the garden guide covers the four activities, their goals, reviews and keys', () => {
      for (const text of ['In Blend or clash', 'In Settle the clash', 'Slide two tones and Hidden notes are experiments without a score', 'Stays and Moves', 'one listening round has no score',
      'Each game needs 5 right answers in a set of 6 rounds, and both come back for a review after 1, 3 and 7 days', '<dt>1 / 2 in Blend or clash</dt>', '<dt>← / → on a slider</dt>']) {
      expect(help).toContain(text)
    }
  })
})

describe('scales and chords in the documents', () => {
  const design = 'docs/sound-garden.md'
  const chords = {
    'Major or minor': ['A major and a minor chord from the same lowest note, both named.', 'Day 1, one note at a time, then together. Day 3, only together, from C, F or G. Day 7, only together, from another note.'],
    'Build the chord': ['The same chord with its top note already placed.', 'Day 1, add only the middle note. Day 3, add both, from C, F or G. Day 7, add both, from another note.'],
    'Chord changes': ['The same key with one chord fewer. With two chords the first one is already placed.', 'Day 1, two chords. Day 3, three chords. Day 7, four chords.'],
  }

  it('stage 8 gives the lengths, the goal, the easier retry and the reviews of Scales', () => {
    const stage = part(design, '### Stage 8. Major and natural minor scales')
    for (const text of ['**Mini-game:**', '**Feedback:**', 'First three notes, then five, then all eight.', '**Easier retry:** The same scale from the same first note in parts of three, five and eight notes',
      '**Mastery:** 3 of 4 right in one set of eight-note scales.', 'two major and two minor scales',
      '**Review:** Day 1, hear the first three notes and say major or minor. Day 3, hear a scale and add steps 6 and 7, the others are placed. Day 7, a full round from a new first note.']) {
      expect(stage).toContain(text)
    }
  })

  it.each(Object.entries(chords))('stage 9 gives %s its mini-game, feedback, easier retry, mastery and reviews', (name, [retry, review]) => {
    expect(part(design, '### Stage 9. Major and minor chords')).toContain(`#### ${name}\n`)
    const game = part(design, `#### ${name}`)
    for (const text of ['**Mini-game:**', '**Steps:**', '**Feedback:**', `**Easier retry:** ${retry}`, '**Mastery:** 5 of 6 right in one set.', `**Review:** ${review}`]) expect(game).toContain(text)
  })

  it('the map, the controls and the release cover the four games', () => {
    const map = part(design, '## Map, instructions and answers')
    const controls = part(design, '## Controls and listening comfort')
    for (const name of chordStages) {
      expect(map).toContain(`**${name}**`)
      expect(controls).toContain(name)
    }
    for (const text of ['Take back, Clear or Hear it', 'Change the middle note', '1, 4 or 5']) expect(controls).toContain(text)
    expect(part(design, '## First release')).toContain('stage 8 with Scales and stage 9 with its three chord games')
  })

  it('the README has the cards, goals, controls and checks', () => {
    const rows = table(part('README.md', '## Controls'), 'Activity')
    for (const name of chordStages) expect(rows.find(row => row[0] === name)![2]).toContain(name === 'Scales' ? '3 of 4' : '5 of 6')
    const controls = part('README.md', '## Controls')
    for (const text of ['**Major** or **Minor** or press 1 or 2', '**1 Home**', '**Take back**', '**Clear**', '**Hear it**', 'starts at the marked first key']) expect(controls).toContain(text)
    const levels = part('README.md', '## Answers and the count').match(/counted levels \(([^)]+)\)/)![1]!.split(', ')
    expect(levels).toHaveLength(15)
    expect(levels.slice(-5)).toEqual([...chordStages, 'Tune by ear'])
    const games = part('README.md', '## Scales and chords')
    for (const name of chordStages) expect(games).toContain(`**${name}:**`)
    for (const text of ['3 right answers in a set of 4 rounds', '5 right answers in a set of 6 rounds', '**Change the middle note**']) expect(games).toContain(text)
    const checks = part('README.md', '## Focused checks')
    for (const file of ['tests/scales.test.ts', 'tests/chords.test.ts', 'npm run e2e -- tests/e2e/chords.spec.ts']) expect(checks).toContain(file)
  })

  it('the garden guide covers the four games, their goals, reviews and keys', () => {
      for (const text of ['In Scales', 'In Major or minor', 'In Build the chord', 'In Chord changes', '3 right answers in a set of 4 rounds', 'are a warm-up',
      'Major or minor, Build the chord and Chord changes each need 5 right answers in a set of 6 rounds', 'each comes back for a review after 1, 3 and 7 days',
      'Take back', 'Clear', 'Hear it', 'Change the middle note', '<dt>1 / 2 in Scales and Major or minor</dt>', '<dt>1 / 4 / 5 in Chord changes</dt>']) {
      expect(help).toContain(text)
    }
  })
})

describe('the tune games in the documents', () => {
  const design = 'docs/sound-garden.md'
  const games = {
    'Tune by ear': ['Two notes at a time, then the first bar, then both bars.', '2 right takes in a set of 3 rounds.'],
    'Songbook': ['The first half of the phrase, then the whole phrase. After a whole tune, the phrase with the first slip.', 'All 5 tunes learned.'],
    'Add the chords': ['All boxes but four are filled.', 'Chords that fit every box of all 5 tunes, without help.'],
    'Lead the band': ['One phrase of the tune with the band', 'One right take of each of the 5 tunes without help'],
  }

  it.each(Object.entries(games))('stage 10 gives %s its mini-game, feedback, easier retry and goal', (name, [retry, goal]) => {
    expect(part(design, '### Stage 10. A familiar phrase by ear')).toContain(`#### ${name}\n`)
    const game = part(design, `#### ${name}`)
    for (const text of ['**Mini-game:**', '**Feedback:**', `**Easier retry:** ${retry}`, `**Mastery:** ${goal}`]) expect(game).toContain(text)
    expect(game.includes('**Review:**')).toBe(name === 'Tune by ear')
  })

  it('the design has the reviews, the rules without timing, the map, the controls and the release', () => {
    expect(part(design, '#### Tune by ear')).toContain('**Review:** Day 1, the opening of “Twinkle”. Day 3, the same opening from F. Day 7, a phrase with a new ending.')
    expect(part(design, '### Stage 10. A familiar phrase by ear')).toMatch(/\*\*Without calibration\*\* only the order and the pitch.*“notes only”/)
    const map = part(design, '## Map, instructions and answers')
    const controls = part(design, '## Controls and listening comfort')
    for (const name of tuneGames) {
      expect(map).toContain(`**${name}**`)
      expect(controls).toContain(name)
    }
    for (const text of ['Play it now', 'Done', 'O and L for C♯5 and D5', 'then 1, 4 or 5', 'Replay or Stop']) expect(controls).toContain(text)
    expect(part(design, '## First release')).toContain('stage 10 with Tune by ear, Songbook, Add the chords and Lead the band')
  })

  it('the README has the cards, goals, controls and checks', () => {
    const rows = table(part('README.md', '## Controls'), 'Activity')
    expect(tuneGames.map(name => rows.find(row => row[0] === name)![2])).toEqual([
      'Right takes in this set, 2 of 3 needed', 'Tunes learned, out of 5', 'Tunes with chords, out of 5', 'Tunes played with the band, out of 5'])
    const controls = part('README.md', '## Controls')
    for (const text of ['O and L play its two highest keys', '**Play it now**', '**Done**', '**Check**', '**Replay**', '**All tunes**']) expect(controls).toContain(text)
    const tunes = part('README.md', '## Tunes')
    for (const name of tuneGames) expect(tunes).toContain(`**${name}:**`)
    for (const text of ['2 right takes in a set of 3 rounds', 'at least 9 of 10 notes right', 'Every box must fit', 'one right take without help', '“notes only”']) expect(tunes).toContain(text)
    const checks = part('README.md', '## Focused checks')
    for (const file of ['tests/tunes.test.ts', 'tests/songbook.test.ts', 'tests/band.test.ts', 'npm run e2e -- tests/e2e/tunes.spec.ts']) expect(checks).toContain(file)
  })

  it('the garden guide covers the four games, their goals and their keys', () => {
      for (const text of ['In Tune by ear', 'In Songbook', 'In Add the chords', 'In Lead the band', '2 right takes in a set of 3 rounds', 'at least 9 of 10 notes', 'Every box has to fit',
      'is all 5 tunes', 'notes only', '<dt>O / L in Tune by ear, Songbook and Lead the band</dt>', '<dt>1 / 4 / 5 in Add the chords</dt>', 'Play it now, Done, Check, Replay, All tunes']) {
      expect(help).toContain(text)
    }
  })
})

it('the README names the language switch, and the playtest guide chooses ENG before the recorder', () => {
  expect(read('README.md')).toContain('The game opens in Russian. **ENG** and **RUS** in the header switch the language')
  const steps = section(guide, '## Before each visit').split(/\n(?=\d+\. )/)
  const choosing = steps.findIndex(step => step.includes('press **ENG** in the header'))
  expect(choosing).toBeGreaterThan(steps.findIndex(step => step.includes('clear the site data')))
  expect(steps.findIndex(step => /paste the recorder/i.test(step))).toBeGreaterThan(choosing)
})

describe('playtest materials', () => {
  it('assigns the source setups and switches both input and output', () => {
    expect(source).toContain('Start players 1 and 2 on touch with speakers, 3 on touch with Bluetooth headphones, ' +
      '4 on keyboard with speakers and 5 and 6 on keyboard with Bluetooth headphones.')
    expect(table(guide, 'ID').slice(1)).toEqual(setups)
  })

  it('reloads the page after clearing the site data and before pasting the recorder', () => {
    const steps = section(guide, '## Before each visit').split(/\n(?=\d+\. )/)
    const clearing = steps.findIndex(step => step.includes('clear the site data'))
    expect(steps[clearing]).toMatch(/Before visit 1 only, clear the site data.*reload the page/)
    expect(steps.findIndex(step => /paste the recorder/i.test(step))).toBeGreaterThan(clearing)
  })

  it('uses every source prompt word for word and in order', () => {
    const prompts = quotes(source)
    expect(prompts).toHaveLength(8)
    for (const prompt of prompts) expect(guide).toContain(`“${prompt}”`)
    const [wake, gap, alone, change, stuck, fairness, again, revisit] = prompts as [
      string, string, string, string, string, string, string, string]
    const first = section(guide, '### First setup')
    expect(quotes(first)).toEqual([wake, gap, alone, change, fairness])
    expect(quotes(section(guide, '### Second setup'))).toEqual([fairness])
    expect(quotes(section(guide, '## Silent observation'))).toContain(stuck)
    const close = section(guide, '### Close the visit')
    expect(quotes(close)).toEqual([again])
    expect(close.indexOf(again)).toBeLessThan(close.indexOf('invite the participant'))
    expect(quotes(section(guide, '## Day-3 visit'))).toEqual([revisit])
  })

  it('keeps the observation rules, the retest rule and fresh examples', () => {
    expect(guide).toContain('Never point to the matching nest or tap the answer.')
    const rules = source.trim().split('\n').at(-1)!
    expect(rules).toContain('If two or more people lose timing on Bluetooth alone, retest route calibration and fallback first.')
    expect(section(guide, '## Decide on changes')).toContain(rules)
    for (const rule of rules.split(/(?<=\.) /)) expect(results).toContain(rule)
  })

  it('reproduces all eight targets and changes', () => {
    expect(targets).toHaveLength(9)
    expect(table(guide, 'Target')).toEqual(targets)
    const report = table(results, 'Target')
    expect(report.map(row => [row[0], row[3]])).toEqual(targets)
  })

  it('has one source-shaped observation row for each participant and setup', () => {
    const rows = tables(observations)[0]!
    expect(rows[0]).toEqual(sheet[0])
    expect(rows.slice(1).map(row => row[0])).toEqual(
      setups.flatMap(([id, ...routes]) => routes.map(route => `${id} / 1 / ${route}`)))
    expect(table(section(observations, '## Day 3'), 'ID / visit / input / output').slice(1).map(row => row[0]))
      .toEqual(setups.map(([id, route]) => `${id} / 3 / ${route}`))
    for (const heading of ['## Answers after the concert', '## Guided finishes', '## Interruption and variable delay']) {
      expect(tables(section(observations, heading))[0]!.slice(1).map(row => row[0]), heading).toEqual(ids)
    }
  })

  it('separates absences, unavailable timing, missing responses and denominators', () => {
    expect(table(results, 'Measure')[0]).toEqual(
      ['Measure', 'Invited', 'Absent', 'Timing unavailable', 'Missing response', 'Actual denominator'])
    expect(table(results, 'Finish')[0]).toEqual(['Finish', 'Independent', 'Guided', 'Not finished'])
    expect(table(results, 'Input / output').slice(1).map(row => row[0])).toEqual(
      ['touch / speakers', 'touch / Bluetooth', 'keyboard / speakers', 'keyboard / Bluetooth'])
  })

  it('counts only first attempts at new examples and keeps timing diagnostics by setup', () => {
    const day3 = section(guide, '## Day-3 visit').split('\n')
    for (const [practice, next] of [['Easier retry', 'Next pair'], ['Two steps at a time', 'Next rhythm']]) {
      const step = day3.find(line => line.includes(`**${practice}**`))!
      expect(step).toContain('do not count it')
      expect(step).toContain(`once **${next}** appears`)
      expect(section(results, '## First attempts')).toContain(`**${practice}**`)
    }
    const attempts = table(results, 'First attempt')
    expect(attempts[0]).toEqual(
      ['First attempt', 'Correct', 'Not correct', 'Absent', 'Timing unavailable', 'Missing response'])
    expect(attempts.slice(1).map(row => row[0])).toEqual([
      'Walk, first setup', 'Echo, first setup', 'Echo, second setup',
      'Day 3, first bird', 'Day 3, second bird', 'Day 3, first new echo', 'Day 3, second new echo'])
    const diagnostics = tables(section(results, '## Timing diagnostics'))[0]!
    expect(diagnostics.slice(1).map(row => row[0])).toEqual(
      ['touch / speakers', 'touch / Bluetooth', 'keyboard / speakers', 'keyboard / Bluetooth'])
  })

  it('keeps Try again out of the first attempts and opens Mix from the Map unless the result is Right', () => {
    expect(section(guide, '### First setup')).toContain(
      '**Try again** repeats the same example, so do not count that round as a first attempt.')
    expect(section(results, '## First attempts')).toMatch(/\*\*Try again\*\*.* repeats the same example, so leave it out\./)
    expect(section(guide, '### Second setup')).toContain(
      'If the result says Right, press **Mix**. Otherwise open **Map** and start **Mix**.')
  })

  it.each(['README.md', 'docs/sound-garden.md', 'src/texts/en.ts'])('%s names the buttons after an answer', path => {
    for (const name of ['Try again', 'Hear it again', 'Try slower']) expect(read(path)).toContain(name)
  })

  it('covers unavailable timing, a pause after the switch and reused patterns', () => {
    const [available, unavailable] = section(guide, '### Separate practice round')
      .split('\nWhen timing is available:\n')[1]!.split('\nWhen timing is unavailable:\n') as [string, string]
    expect(available).toContain('Expect “Garden paused”')
    // An old failed check can hide behind “Check timing again for this setup.”, so the pause may never come.
    const noPause = available.slice(available.indexOf('\n1. '), available.indexOf('\n2. '))
    expect(noPause).toContain('If no “Garden paused” appears and the round ends with “Not scored”, timing was unavailable.')
    expect(noPause).toContain('Do not repeat the round.')
    expect(noPause).toContain('steps 2 and 3 of the list for unavailable timing')
    expect(unavailable).toMatch(/\n2\. Open \*\*Timing\*\* again\..*\n3\. .*“none, timing unavailable”/)
    expect(unavailable).toContain('Expect no pause')
    expect(unavailable).toContain('without a pass or a miss')
    expect(unavailable).toContain('“none, timing unavailable”')
    const main = read('src/texts/en.ts')
    for (const message of ['The timing varied.', 'One more consistent check', 'Two consistent checks are needed.']) {
      expect(guide).toContain(`“${message}”`)
      expect(main).toContain(message)
    }

    const second = section(guide, '### Second setup')
    expect(second).toContain('Garden paused')
    expect(second.indexOf('Press **Resume**')).toBeGreaterThan(second.indexOf('Garden paused'))
    expect(second.indexOf('**Calibrate**')).toBeGreaterThan(second.indexOf('Press **Resume**'))

    const used = ['rhythm-1011', ...patterns]
    expect(freshPattern(used, () => 0).id).toMatch(/\/2$/)
    const fresh = section(guide, '## Decide on changes')
    expect(fresh).toContain('An ending such as `/2` marks a reused pattern. Do not record that round as a fresh first attempt.')
    expect(fresh).toContain('`detail.used`')
  })

  it('leaves every result field blank', () => {
    const labels = new Set(['Change if missed'])
    for (const [name, text] of Object.entries({ observations, results })) {
      const all = tables(text)
      expect(all.length, name).toBeGreaterThan(5)
      for (const [header, ...rows] of all) {
        for (const row of rows) {
          expect(row).toHaveLength(header!.length)
          // Only the row name and the copied change are filled in.
          row.forEach((cell, i) => {
            const named = i === 0 && cell !== '___'
            if (!named && !labels.has(header![i]!)) expect(cell, `${name}: ${row[0]} / ${header![i]}`).toBe('___')
          })
        }
      }
    }
    for (const row of table(results, 'Yes').slice(1)) expect(new Set(row)).toEqual(new Set(['___']))
    const fields = results.split('\n').filter(line => line.startsWith('- '))
    expect(fields).toHaveLength(4)
    for (const field of fields) expect(field).toMatch(/: ___$/)
  })

  it('names only controls the garden has', () => {
    const garden = read('index.html') + read('src/texts/en.ts')
    const controls = new Set([...guide.matchAll(/\*\*([^*]+)\*\*/g)].map(match => match[1]!))
    expect(controls.size).toBeGreaterThan(10)
    expect(controls).toContain('Map')
    expect([...controls].filter(control => /Stage \d/.test(control))).toEqual([])
    for (const control of controls) expect(garden, control).toContain(control)
    for (const caption of ["Want to hear who's here?", "That's your garden!", 'Garden paused', 'Your turn.']) {
      expect(guide).toContain(`“${caption}”`)
      expect(garden).toContain(caption)
    }
  })
})
