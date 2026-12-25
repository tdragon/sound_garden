import { readFileSync } from 'node:fs'
import { expect, type Locator, type Page } from '@playwright/test'
import type { Saved } from '../../src/progress'
import { bar, caption, listen, open, play, run, space, starts, type Tap, test, touch } from './visit'

declare global {
  interface Window { contexts: AudioContext[] }
}

export interface Player {
  name: string
  input: 'pointer' | 'keyboard'
  use: Parameters<typeof test.use>[0]
  // Every example puts its match in this nest and window.
  side: 0 | 1
  tap: Tap
  press(target: Locator): Promise<void>
  nest(page: Page, position: 0 | 1): Promise<void>
}

export const touchPlayer: Player = {
  name: 'narrow touch',
  input: 'pointer',
  use: { hasTouch: true, isMobile: true, viewport: { width: 360, height: 800 } },
  side: 0,
  tap: touch,
  press: target => target.tap(),
  nest: (page, position) => page.locator(position ? '.right' : '.left').tap(),
}

// Reaches every control with Tab and Enter. The pointer is never used.
export const keyboardPlayer: Player = {
  name: 'desktop keyboard',
  input: 'keyboard',
  use: { viewport: { width: 1280, height: 800 } },
  side: 1,
  tap: space,
  async press(target) {
    await expect(target).toBeEnabled()
    const focused = () => target.evaluate(node => node === document.activeElement)
    for (let i = 0; i < 40 && !await focused(); i++) await target.page().keyboard.press('Tab')
    await expect(target).toBeFocused()
    await target.press('Enter')
  },
  nest: (page, position) => page.keyboard.press(position ? '2' : '1'),
}

export const players = [touchPlayer, keyboardPlayer]

export const named = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
export const saved = (page: Page): Promise<Saved> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('sound-garden') ?? '{}'))
export const count = (page: Page, sound: Parameters<typeof starts>[1]) => starts(page, sound).then(all => all.length)

// Opens an activity from a button of the garden and starts it from its instruction.
export async function go(page: Page, player: Player, target: Locator, title?: string) {
  await player.press(target)
  const instruction = page.locator('#instruction')
  await expect(instruction).toBeVisible()
  if (title) await expect(instruction.getByRole('heading')).toHaveText(title)
  await player.press(instruction.getByRole('button', { name: 'Start' }))
  await expect(instruction).toBeHidden()
}

export async function visit(page: Page, player: Player, name: string) {
  await player.press(named(page, 'Map'))
  await go(page, player, named(page, 'Start ' + name))
}

export async function enter(page: Page, player: Player) {
  await page.addInitScript(() => {
    const resume = AudioContext.prototype.resume
    AudioContext.prototype.resume = function() {
      window.contexts = [this]
      return resume.call(this)
    }
  })
  await open(page)
  await choosing(page, player)
}

// A reload is silent until Listen.
export async function back(page: Page, player: Player, date?: Date) {
  if (date) await page.clock.setFixedTime(date)
  await page.reload()
  await run(page, 5000)
  await expect(caption(page)).toHaveText("Want to hear who's here?")
  expect(await page.evaluate(() => window.sounds)).toEqual([])
  await listen(page)
  await choosing(page, player)
}

const choosing = (page: Page, { side }: Player) => page.evaluate(draw => { Math.random = () => draw }, side ? .9 : 0)

// Plays both opening pairs. Returns on the invitation to walk.
export async function openingBirds(page: Page, player: Player) {
  await go(page, player, page.locator('#wake'), 'Meet the birds')
  for (const next of ['Next pair', 'Walk with the beetle']) {
    await run(page, 5400)
    await expect(caption(page)).toHaveText('Which bird sang it back?')
    await player.nest(page, player.side)
    await player.press(page.locator('#choose'))
    await run(page, 900)
    await expect(page.locator('#next')).toHaveText(next)
    if (next === 'Next pair') await player.press(page.locator('#next'))
  }
}

export async function guidedOpening(page: Page, player: Player) {
  await go(page, player, page.locator('#wake'), 'Meet the birds')
  for (const round of [0, 1]) {
    await player.press(page.locator('#assist'))
    await run(page, 5400)
    if (!round) await player.press(page.locator('#next'))
  }
  await go(page, player, page.locator('#next'), 'Walk with the beetle')
  await player.press(page.locator('#assist'))
  await run(page, 6200)
  await go(page, player, page.locator('#next'), 'Echo the woodpecker')
  await player.press(page.locator('#assist'))
  await run(page, 9200)
  await go(page, player, named(page, 'Concert'), 'Concert')
  await player.press(page.locator('#assist'))
  await run(page, 16_700)
  await expect(caption(page)).toHaveText("That's your garden!")
}

// Opens Timing if needed, picks this setup and taps every click late by the same delay.
export async function calibrate(page: Page, player: Player,
  { output = 'speakers', delay = 0, status = 'Timing ready for this setup.' } = {}) {
  if (!await page.locator('#setup').isVisible()) await player.press(page.locator('#timing'))
  await page.selectOption('#input-route', player.input)
  await page.selectOption('#output-route', output)
  await player.press(page.locator('#calibrate'))
  const clicks = Array.from({ length: 20 }, (_, i) => i)
  await play(page, player.tap, bar(clicks, 3000 + delay, 750), 18_400)
  await expect(page.locator('#timing-status')).toContainText(status)
}

export const leaveTiming = (page: Page, player: Player) => player.press(named(page, 'Back to garden'))

export async function birdRound(page: Page, player: Player, side = player.side) {
  await run(page, 2400)
  await player.press(page.locator(player.side ? '#second' : '#first'))
  await player.nest(page, side)
  await player.press(page.locator('#choose'))
  await run(page, 6000)
}

export async function walkRound(page: Page, player: Player, delay = 0) {
  // The practice walk counts as used only after its answer.
  const beat = 60_000 / Number(((await saved(page)).pulse!.used.at(-1) ?? 'walk-80').split('/')[0]!.slice(5))
  await play(page, player.tap, bar([0,1,2,3,4,5,6,7], 4 * beat + delay, beat), 12 * beat + 150 + delay)
}

// The teaching bar counts as used only after its answer.
export const pattern = async (page: Page) => ((await saved(page)).rhythm!.used.at(-1) ?? 'rhythm-1011').split('/')[0]!.slice(7)
const hitsOf = (bits: string) => [...bits].flatMap((hit, step) => hit === '1' ? [step] : [])

// Echoes the open pattern at 80 and 100 bpm. An extra count-in follows an interruption.
export async function echoRound(page: Page, player: Player, { delay = 0, lead = 0 } = {}) {
  const bits = await pattern(page)
  const hits = hitsOf(bits)
  // The first pattern names the rhythm between its two takes.
  const second = 11_400 + (bits === '1011' ? 3000 : 0) + delay
  await play(page, player.tap, [
    ...bar(hits, lead + 6000 + delay, 750), ...bar(hits, lead + second + delay, 600),
  ], lead + second + 2600 + delay)
}

export function hide(page: Page, hidden: boolean) {
  return page.evaluate(value => {
    Object.defineProperty(document, 'hidden', { configurable: true, value })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)
}

// Presses Resume and runs until sound restarts, or Timing opens.
export async function resume(page: Page, player: Player) {
  const before = await page.evaluate(() => window.sounds.length)
  await player.press(named(page, 'Resume'))
  await expect.poll(async () => {
    if (await page.locator('#setup').isVisible()) return true
    await run(page, 25)
    return await page.evaluate(() => window.sounds.length) > before
  }, { intervals: [10] }).toBe(true)
}

// The facilitator pastes these blocks into the browser console. Tests run the same text.
export function guideScript(heading: string) {
  const guide = readFileSync(new URL('../../docs/playtest-guide.md', import.meta.url), 'utf8')
  const script = guide.split(`### ${heading}\n`)[1]?.split(/^#{2,3} /m)[0]?.match(/^```js\n([\s\S]*?)^```$/m)?.[1]
  if (!script) throw new Error(`No script under ${heading}`)
  return script
}
