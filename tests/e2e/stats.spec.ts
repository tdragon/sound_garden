import { expect, type Page } from '@playwright/test'
import type { Saved } from '../../src/progress'
import type { Answer, SavedStats } from '../../src/stats'
import { go, keyboardPlayer, named, saved } from './fixtures'
import { listen, open, run, start, test } from './visit'

test.describe.configure({ mode: 'parallel' })

const map = (page: Page) => page.locator('#map')
const results = (page: Page) => page.locator('#results')
const game = (page: Page, name: string) => results(page).locator('#skills li').filter({ has: page.getByRole('heading', { name, exact: true }) }).locator('p')
const skill = (page: Page, name: string) => results(page).locator('#skills section').filter({ has: page.getByRole('heading', { name, level: 3, exact: true }) }).locator('> p')

const answers = (n: number, change: (i: number) => Partial<Answer>): Answer[] =>
  Array.from({ length: n }, (_, i) => ({ day: '2026-03-01', right: true, help: false, review: false, asked: [], slips: [], ...change(i) }))
const group = (alone: Answer[], helped: Answer[] = []) =>
  ({ alone: { answers: alone, older: { right: 0, all: 0 } }, helped: { answers: helped, older: { right: 0, all: 0 } } })
const stats: SavedStats = {
  // The 20 answers before the latest 20 have 12 right ones.
  'Stage 2': group([...answers(20, i => ({ right: i < 12 })), ...answers(20, i => ({ right: i >= 5, slips: i < 7 ? ['late'] : [] }))],
    answers(5, i => ({ help: true, right: i < 3, day: '2026-03-02' }))),
  Intervals: group(answers(12, i => ({ right: i >= 5, asked: ['major third'], slips: i < 5 ? ['major third > minor third'] : [] }))),
  Scales: group(answers(10, i => ({ right: i >= 9 }))),
  Songbook: group(answers(5, () => ({}))),
}

async function garden(page: Page, save: Saved = { stats }) {
  await page.clock.setFixedTime(new Date(2026, 2, 2, 10))
  await page.addInitScript(text => {
    if (!localStorage.getItem('sound-garden')) localStorage.setItem('sound-garden', text)
  }, JSON.stringify(save))
  await open(page)
}
async function show(page: Page) {
  await page.click('#map-open')
  await named(page, 'Your results').click()
  await expect(results(page)).toBeVisible()
}

test('the page opens over the map, shows its parts in order and leads back to the map', async ({ page }) => {
  await garden(page)
  await show(page)
  await expect(map(page)).toHaveAttribute('open', '')
  await expect(results(page).getByRole('heading', { level: 2 })).toHaveText('Your results')
  await expect(results(page).getByRole('heading', { level: 3 })).toHaveText(
    ['Train next', 'Voices', 'Beat and rhythm', 'Pitch', 'Notes and intervals', 'Blend', 'Scales and chords', 'Tunes'])
  await expect(results(page).locator('#weak p')).toHaveText([
    '1 of your latest 10 answers in Scales was right.', 'You mix up a major and a minor third: 5 of 12.', 'You often tap late: in 7 of your latest 20 rounds of Keep the beat.'])
  await expect(results(page).locator('#weak h4')).toHaveText(['Scales', 'Intervals', 'Keep the beat'])
  await expect(results(page).locator('#weak-note')).toBeHidden()
  await expect(results(page).locator('#skills h4')).toHaveCount(18)
  await expect(skill(page, 'Beat and rhythm')).toHaveText('15 of 20 right without help.')
  await expect(skill(page, 'Voices')).toHaveText('0 answers without help. Not enough rounds yet.')
  await expect(game(page, 'Keep the beat')).toHaveText(['15 of the latest 20 right. 12 of the 20 before them.', 'Latest answer: 2 March 2026.', 'With help: 3 of 5 right.'])
  await expect(game(page, 'Songbook')).toHaveText(['5 of the latest 5 right. Not enough rounds yet.', 'Latest answer: 1 March 2026.'])
  await expect(results(page).locator('> p')).toHaveText("These results stay in this browser. Clearing this site's data removes them.")
  // The weak areas stand first and the line about the browser last.
  const tops = await results(page).locator('#weak, #skills, > p').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().top))
  expect(tops).toEqual([...tops].sort((a, b) => a - b))

  await results(page).getByRole('button', { name: 'Close' }).click()
  await expect(results(page)).toBeHidden()
  await expect(map(page)).toBeVisible()
  await expect(named(page, 'Your results')).toBeFocused()
  await named(page, 'Your results').click()
  await page.keyboard.press('Escape')
  await expect(results(page)).toBeHidden()
  await expect(map(page)).toBeVisible()
})

test('Start opens the instruction of the weak game', async ({ page }) => {
  await garden(page)
  await show(page)
  await results(page).getByRole('button', { name: 'Start Intervals' }).click()
  await expect(results(page)).toBeHidden()
  await expect(map(page)).toBeHidden()
  await start(page, 'Intervals')
  expect((await saved(page)).place).toBe('Intervals')
})

test('a muted garden shows the page but starts nothing', async ({ page }) => {
  await garden(page)
  await page.click('#mute')
  await show(page)
  const buttons = results(page).locator('#weak button')
  await expect(buttons).toHaveCount(3)
  for (const button of await buttons.all()) await expect(button).toBeDisabled()
})

test('an empty save says that there are not enough rounds yet', async ({ page }) => {
  await garden(page, {})
  await show(page)
  await expect(results(page).locator('#weak-note')).toHaveText('Not enough rounds yet.')
  await expect(results(page).locator('#weak li')).toHaveCount(0)
  await expect(game(page, 'Lead the band')).toHaveText(['0 answers without help. Not enough rounds yet.'])
})

test('an answer changes the page and is still there after a reload', async ({ page }) => {
  await garden(page, {})
  await page.click('#map-open')
  await named(page, 'Start Find the bird').click()
  await start(page)
  await run(page, 2400)
  await page.click('#first')
  await page.keyboard.press('1')
  await page.click('#choose')
  await run(page, 6000)
  const lines = ['1 of the latest 1 right. Not enough rounds yet.', 'Latest answer: 2 March 2026.']
  await show(page)
  await expect(game(page, 'Find the bird')).toHaveText(lines)
  await page.reload()
  await listen(page)
  await show(page)
  await expect(game(page, 'Find the bird')).toHaveText(lines)
  await expect(skill(page, 'Voices')).toHaveText('1 of 1 right without help. Not enough rounds yet.')
})

test('the keyboard alone opens the page, closes it and starts a weak area', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await garden(page)
  const { press } = keyboardPlayer
  await press(named(page, 'Map'))
  await press(named(page, 'Your results'))
  await press(results(page).getByRole('button', { name: 'Close' }))
  await expect(results(page)).toBeHidden()
  await press(named(page, 'Your results'))
  await go(page, keyboardPlayer, results(page).getByRole('button', { name: 'Start Scales' }), 'Scales')
})

for (const [width, height] of [[360, 800], [1280, 800]] as const) {
  test(`the page fits ${width}x${height}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height })
    await garden(page)
    await page.click('#map-open')
    const inside = async (selector: string) => {
      const sizes = await page.locator(selector).evaluate(node => [node.scrollWidth - node.clientWidth, node.getBoundingClientRect().left, node.getBoundingClientRect().right])
      expect(sizes[0]).toBeLessThanOrEqual(0)
      expect(sizes[1]).toBeGreaterThanOrEqual(0)
      expect(sizes[2]).toBeLessThanOrEqual(width)
    }
    await inside('#map')
    // The header of the map holds three things now.
    const header = await page.locator('#map form > *').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()))
    for (const [i, box] of header.entries()) if (i) expect(box.left).toBeGreaterThanOrEqual(header[i - 1].right)
    await named(page, 'Your results').click()
    await inside('#results')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    const sizes = await page.locator('#results button, #results-open').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()))
    expect(sizes).toHaveLength(5)
    for (const { width, height } of sizes) expect(Math.min(width, height)).toBeGreaterThanOrEqual(44)
    await page.screenshot({ path: info.outputPath('results.png') })
    await page.locator('#skills').evaluate(node => node.scrollIntoView())
    await page.screenshot({ path: info.outputPath('skills.png') })
  })
}
