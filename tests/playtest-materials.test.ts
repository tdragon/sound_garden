import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { freshPattern, patterns } from '../src/lessons/examples'
import { instruction } from '../src/map'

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

it.each(['README.md', 'docs/sound-garden.md'])('%s describes the activities, the instruction, the count and the bird steps', path => {
  const text = read(path)
  for (const to of ['Birds', 'Walk', 'Woodpecker', 'Concert', 'Stage 1', 'Stage 2', 'Stage 3', 'Mix'] as const) {
    expect(text).toContain(instruction(to).title)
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

describe('playtest materials', () => {
  it('assigns the source setups and switches both input and output', () => {
    expect(source).toContain('Start players 1 and 2 on touch with speakers, 3 on touch with Bluetooth headphones, ' +
      '4 on keyboard with speakers and 5 and 6 on keyboard with Bluetooth headphones.')
    expect(table(guide, 'ID').slice(1)).toEqual(setups)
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

  it.each(['README.md', 'docs/sound-garden.md', 'index.html'])('%s names the buttons after an answer', path => {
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
    const main = read('src/main.ts')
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
    const garden = read('index.html') + ['garden', 'map', 'concert', 'lessons/birds', 'lessons/pulse', 'lessons/rhythm']
      .map(file => read(`src/${file}.ts`)).join('')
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
