import { expect, type Page } from '@playwright/test'
import { readPitch } from '../../src/lessons/examples'
import { solution } from '../../src/lessons/pitch'
import type { Saved } from '../../src/progress'
import { pitchStages, type PitchStage } from '../../src/review'
import { back, enter, hide, keyboardPlayer, named, players, resume, saved, visit, type Player } from './fixtures'
import { caption, inEnglish, run, targetsAreClear, test } from './visit'

test.describe.configure({ mode: 'parallel' })

declare global {
  interface Window { heard: number[] }
}

const [higher, order, tune] = pitchStages
const keys = { [higher]: 'higher', [order]: 'order', [tune]: 'tune' } as const
// Longer than any phrase of these games, also with a count-in or the replay of a wrong row.
const phrase = 11_000

async function garden(page: Page, player: Player, save: Saved = {}) {
  await page.addInitScript(text => {
    if (!localStorage.getItem('sound-garden')) localStorage.setItem('sound-garden', text)
    // Every note a player hears, as the number of its buffer.
    window.heard = []
    const buffers: AudioBuffer[] = []
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function(at) {
      const buffer = this.buffer!
      if (!buffers.includes(buffer)) buffers.push(buffer)
      if (Math.round(buffer.duration * 1000) === 600) window.heard.push(buffers.indexOf(buffer))
      start.call(this, at)
    }
  }, JSON.stringify(save))
  await enter(page, player)
}

// The keyboard with the draws of the touch player.
const leftKeys: Player = { ...keyboardPlayer, side: 0 }

const round = async (page: Page, stage: PitchStage) => readPitch((await saved(page))[keys[stage]]!.used.at(-1)!)
const heard = (page: Page) => page.evaluate(() => window.heard.splice(0))
const birds = (page: Page) => page.locator('.perch:visible b').allTextContents()

// Gives the right answer to the open question, or a wrong one, with the player's own controls.
async function answer(page: Page, player: Player, stage: PitchStage, right = true) {
  const example = await round(page, stage)
  const wanted = solution(stage, example)
  if (stage === higher) {
    await player.nest(page, (right ? wanted[0]! : 1 - wanted[0]!) as 0 | 1)
    return player.press(page.locator('#choose'))
  }
  if (stage === tune) {
    for (const [i, move] of wanted.entries()) {
      const pick = right ? move : move ? -move : 1
      await player.press(page.locator('.move').nth(i).getByRole('button', { name: { 1: 'Up', 0: 'Same', [-1]: 'Down' }[pick], exact: true }))
    }
    return player.press(named(page, 'Confirm'))
  }
  const row = example.notes.map((_, bird) => bird)
  for (const [place, bird] of (right ? wanted : [...wanted].reverse()).entries()) {
    const from = row.indexOf(bird)
    if (player.input === 'keyboard') await page.keyboard.press(String(from + 1))
    else await player.press(page.locator('.perch').nth(from))
    for (let at = from; at > place; at--) await player.press(named(page, 'Move left'))
    row.splice(place, 0, ...row.splice(from, 1))
  }
  await player.press(named(page, 'Confirm'))
}

for (const player of players) {
  test.describe(player.name, () => {
    test.use(player.use)

    for (const stage of pitchStages) {
      test(`${stage} goes from the map to a result, and help leaves the count alone`, async ({ page }) => {
        await garden(page, player)
        await visit(page, player, stage)
        await run(page, phrase)
        const count = async () => {
          await player.press(named(page, 'Map'))
          const text = await page.locator(`[data-activity="${stage}"] .progress`).textContent()
          await player.press(page.locator('#map').getByRole('button', { name: 'Close' }))
          return text
        }
        await targetsAreClear(page)
        await answer(page, player, stage)
        await run(page, phrase)
        await expect(page.locator('#verdict')).toHaveText('Right')
        await expect(page.locator('#count')).toContainText('1 right so far. 4 more needed, 5 rounds left in this set.')
        await expect(page.locator('#next')).toHaveText('Next round')
        const one = '1 right in this set, 5 of 6 needed'
        expect(await count()).toBe(one)

        for (const help of ['#again', '#slow', '#assist']) {
          await player.press(page.locator('#next'))
          await run(page, phrase)
          await player.press(page.locator(help))
          await run(page, 2 * phrase)
          if (help !== '#assist') await answer(page, player, stage)
          await run(page, 2 * phrase)
          await expect(page.locator('#count'), help).toContainText('Practice: this round does not count.')
          expect(await count(), help).toBe(one)
          if (help === '#slow') {
            // Slower stays on until the player turns it off, and only a round shows it.
            await player.press(page.locator('#next'))
            await player.press(page.locator('#slow'))
            await run(page, phrase)
            await answer(page, player, stage)
            await run(page, phrase)
          }
        }

        await player.press(page.locator('#next'))
        await run(page, phrase)
        const retry = page.locator('#retry')
        await expect(retry).toBeHidden()
        await expect(page.locator('#again')).toHaveText('Again')
        const { id } = await round(page, stage)
        await answer(page, player, stage, false)
        // Try again is there during the replay already.
        await expect(page.locator('#again')).toHaveText('Hear it again')
        await player.press(retry)
        await expect(page.locator('#verdict')).toBeHidden()
        await expect(retry).toBeHidden()
        await expect(page.locator('#again')).toBeFocused()
        await run(page, phrase)
        await answer(page, player, stage, false)
        await run(page, phrase)
        expect((await round(page, stage)).id).toBe(id)
        await expect(retry).toBeFocused()
        await expect(retry).toHaveClass('leaf')
        await expect(page.locator('#next')).not.toHaveClass(/leaf/)
        // Hear it again only plays.
        await player.press(page.locator('#again'))
        await expect(page.locator('#verdict')).toHaveText('Not quite')
        await run(page, phrase)
        await expect(page.locator('#verdict')).toHaveText('Not quite')
        const missed = await count()
        expect(missed).toBe('1 right in this set, 5 of 6 needed')
        await expect(page.locator('#next')).toHaveText('Easier retry')
        await player.press(page.locator('#next'))
        await run(page, phrase)
        await answer(page, player, stage)
        await run(page, phrase)
        await expect(page.locator('#count')).toContainText('Practice: this round does not count. 1 right so far. 4 more needed, 4 rounds left')
        await targetsAreClear(page)
      })
    }
  })
}

test('keys 1 to 4 play and select the bird at that place, also after a move', async ({ page }) => {
  const trials = [0, 1, 2, 3].map(i => ({ id: `order-flute-60-64-69/${i + 2}`, correct: true, guided: false, independent: true }))
  await garden(page, keyboardPlayer, { order: { used: trials.map(trial => trial.id), trials, mastered: false } })
  await visit(page, keyboardPlayer, order)
  // Before every bird has sung, a key does nothing.
  await page.keyboard.press('1')
  await run(page, phrase)
  const songs = await heard(page)
  expect(new Set(songs).size).toBe(4)
  const marks = await birds(page)
  expect(new Set(marks).size).toBe(4)
  const press = async (key: number) => {
    await page.keyboard.press(String(key))
    await run(page, 900)
    await expect(page.locator('.perch[aria-pressed=true]')).toHaveCount(1)
    await expect(page.locator('.perch').nth(key - 1)).toHaveAttribute('aria-pressed', 'true')
    return heard(page)
  }
  for (const key of [1, 2, 3, 4]) expect(await press(key)).toEqual([songs[key - 1]])

  await press(1)
  await keyboardPlayer.press(named(page, 'Move right'))
  await page.keyboard.press('Enter')
  expect(await birds(page)).toEqual([marks[1], marks[2], marks[0], marks[3]])
  await expect(page.locator('#place')).toHaveText(`${marks[0]}: place 3 of 4`)
  for (const [i, bird] of [1, 2, 0, 3].entries()) expect(await press(i + 1)).toEqual([songs[bird]])
  // At the end of the row the button keeps the focus and moves nothing.
  await press(3)
  await keyboardPlayer.press(named(page, 'Move right'))
  await page.keyboard.press('Enter')
  await expect(named(page, 'Move right')).toBeFocused()
  expect(await birds(page)).toEqual([marks[1], marks[2], marks[3], marks[0]])
})

for (const stage of pitchStages) {
  test(`${stage} shows the same page before the answer, whatever the notes are`, async ({ browser }) => {
    const key = keys[stage]
    const tail = { higher: '-72-higher', order: '-67-72', tune: '-67-72' }[key]
    const seen: { pages: unknown[], notes: readonly number[], rest: unknown }[] = []
    // The next round starts on another note than the last used one, so the notes differ and nothing else does.
    for (const last of [60, 64]) {
      const context = await browser.newContext()
      await inEnglish(context)
      const page = await context.newPage()
      const id = `${key}-violin-${last}${tail}`
      await garden(page, leftKeys, { [key]: { used: [id], trials: [], mastered: false } })
      await visit(page, leftKeys, stage)
      const pages: unknown[] = []
      const look = async () => pages.push([
        await page.locator('main').evaluate(main => main.outerHTML), await page.locator('main').ariaSnapshot(),
        await page.locator('button').evaluateAll(all => all.map(node => JSON.stringify(node.getBoundingClientRect()))),
        // The pulse light fades in real time, not on the simulated clock.
        await page.locator('main').evaluate(main => main.getAnimations({ subtree: true })
          .filter(({ effect }) => !(effect as KeyframeEffect).target!.closest('.pulse')).length),
      ])
      for (let i = 0; i < 8; i++) {
        await look()
        await run(page, 400)
      }
      await expect(caption(page)).toHaveText(/\?$|highest\.$/)
      await look()
      if (stage !== tune) {
        await page.keyboard.press('2')
        await run(page, 300)
        await look()
      }
      if (stage === order) await page.click('#move-left')
      if (stage === tune) await page.locator('.move').first().getByText('Down').click()
      await look()
      const { notes, voice, asked } = await round(page, stage)
      seen.push({ pages, notes, rest: { voice, asked, size: notes.length } })
      await context.close()
    }
    const [one, two] = seen
    expect(one!.notes).not.toEqual(two!.notes)
    expect(one!.rest).toEqual(two!.rest)
    expect(one!.pages).toEqual(two!.pages)
    expect(JSON.stringify(one!.pages)).not.toMatch(/low C|high C|data-height/)
  })

  test(`${stage} draws higher notes higher with their names and the answer, and plays them again`, async ({ page }) => {
    await garden(page, keyboardPlayer)
    await visit(page, keyboardPlayer, stage)
    await run(page, phrase)
    const songs = await heard(page)
    await expect(page.locator('#picture')).toBeHidden()
    await answer(page, keyboardPlayer, stage, false)
    await run(page, phrase)
    // The replay ends with every note of the round, for a row from lowest to highest.
    const again = (await heard(page)).slice(-songs.length)
    expect(stage === order ? [...again].sort() : again).toEqual(stage === order ? [...songs].sort() : songs)

    const { notes } = await round(page, stage)
    const names: Record<number, string> = { 60: 'low C', 62: 'D', 64: 'E', 67: 'G', 69: 'A', 72: 'high C' }
    const picture = page.locator('#picture')
    await expect(picture).toBeVisible()
    const drawn = await picture.locator('div').first().locator('g').evaluateAll(all =>
      all.map(node => ({ name: node.textContent, y: node.getBoundingClientRect().y })))
    const wanted = stage === order ? [...notes].sort((a, b) => a - b) : notes
    expect(drawn.map(point => point.name)).toEqual(wanted.map(note => names[note]))
    for (const [i, a] of drawn.entries()) {
      for (const [j, b] of drawn.entries()) expect(Math.sign(b.y - a.y), `${a.name} and ${b.name}`).toBe(Math.sign(wanted[i]! - wanted[j]!))
    }
    await expect(picture).toContainText(stage === order ? 'Your row' : 'Your answer')
    await expect(picture).toHaveAttribute('aria-label', /Your (answer|row): /)
    await expect(caption(page)).toHaveText(/^[A-Z][^.]+\.$/)
  })

  test(`${stage} replaces a heard unanswered round after a pause`, async ({ page }) => {
    await garden(page, keyboardPlayer)
    await visit(page, keyboardPlayer, stage)
    await run(page, phrase)
    const { id: first } = await round(page, stage)
    await page.keyboard.press('Escape')
    await expect(caption(page)).toHaveText('Garden paused')
    await resume(page, keyboardPlayer)
    await run(page, phrase)
    const { id: second } = await round(page, stage)
    expect(second).not.toBe(first)
    // A tab switch pauses as well.
    await hide(page, true)
    await hide(page, false)
    await resume(page, keyboardPlayer)
    await run(page, phrase)
    await answer(page, keyboardPlayer, stage)
    await run(page, phrase)
    const { used, trials } = (await saved(page))[keys[stage]]!
    expect(used).toHaveLength(3)
    expect(trials).toEqual([{ id: used[2], correct: true, guided: false, independent: true }])
    // After a reload the level goes on from the save.
    await back(page, keyboardPlayer)
    await expect(page.locator('#onward')).toHaveText(stage)
  })
}

for (const [width, height] of [[360, 800], [375, 667], [844, 390], [780, 360], [740, 360], [667, 375], [820, 1180]] as const) {
  test(`every control of a round is in reach at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const trials = [0, 1, 2, 3].map(i => ({ id: `order-flute-60-64-69/${i + 2}`, correct: true, guided: false, independent: true }))
    await garden(page, leftKeys, { order: { used: trials.map(trial => trial.id), trials, mastered: false } })
    for (const stage of pitchStages) {
      await visit(page, leftKeys, stage)
      await run(page, phrase)
      const fits = async () => {
        await targetsAreClear(page)
        for (const button of await page.locator('main > :not(footer) button:visible').all()) {
          // A short screen scrolls, and scrolling can stop at a part of a pixel.
          await button.scrollIntoViewIfNeeded()
          await expect(button, `${stage} ${await button.textContent()}`).toBeInViewport({ ratio: .98 })
        }
        await page.evaluate(() => scrollTo(0, 0))
        const header = (await page.locator('.master').boundingBox())!
        const bubble = (await page.locator('.bubble').boundingBox())!
        const board = await page.locator('#board').boundingBox()
        expect(bubble.y).toBeGreaterThanOrEqual(header.y + header.height)
        expect(bubble.y + bubble.height).toBeLessThanOrEqual(height)
        if (board) expect(bubble.y + bubble.height).toBeLessThanOrEqual(board.y)
      }
      await fits()
      await answer(page, leftKeys, stage, false)
      await run(page, phrase)
      await expect(page.locator('#picture')).toBeInViewport({ ratio: 1 })
      await expect(page.locator('#retry')).toBeVisible()
      await fits()
      await page.screenshot({ path: test.info().outputPath(`${keys[stage]}.png`) })
    }
  })
}

test('the drawing sits beside the text on a small sideways phone', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 })
  await garden(page, leftKeys)
  await visit(page, leftKeys, higher)
  await run(page, phrase)
  await answer(page, leftKeys, higher, false)
  await run(page, phrase)
  const text = (await caption(page).boundingBox())!
  const picture = (await page.locator('#picture').boundingBox())!
  expect(picture.x).toBeGreaterThanOrEqual(text.x + text.width)
})
