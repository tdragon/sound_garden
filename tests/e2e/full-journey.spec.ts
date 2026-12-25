import { expect, type Page } from '@playwright/test'
import {
  birdRound, calibrate, echoRound, enter, go, guidedOpening, leaveTiming, named, openingBirds, pattern, players, saved,
  walkRound, type Player,
} from './fixtures'
import { bar, caption, clear, play, progress, run, starts, test } from './visit'

test.describe.configure({ mode: 'parallel' })

const other = ({ side }: Player) => side ? 0 : 1

// Reports whether the guide finished the opening concert.
async function watchFinish(page: Page) {
  const finishes: boolean[] = []
  await page.exposeFunction('finished', (guided: boolean) => finishes.push(guided))
  await page.addInitScript(() => document.addEventListener('garden-concert', e => {
    if (e instanceof CustomEvent) (window as unknown as { finished(guided: boolean): void }).finished(e.detail.guided)
  }))
  return finishes
}

async function conclude(page: Page, player: Player) {
  await run(page, 6100)
  // The wrong creature plays, can be heard and is undone.
  await player.press(named(page, 'Mute flute'))
  await run(page, 3100)
  await expect(caption(page)).toHaveText('That was the flute. Unmute it, then mute the woodpecker.')
  await player.press(named(page, 'Unmute flute'))
  await player.press(named(page, 'Mute woodpecker'))
  await run(page, 3100)
  await player.press(named(page, 'Unmute woodpecker'))
  await player.press(named(page, 'Replay'))
  await run(page, 6100)
  await expect(caption(page)).toHaveText("That's your garden!")
}

async function remix(page: Page, player: Player) {
  await clear(page)
  await go(page, player, named(page, 'Mix'), 'Mix')
  await run(page, 3500)
  await player.press(named(page, 'Solo cello'))
  await expect(named(page, 'Solo cello')).toHaveAttribute('aria-pressed', 'true')
  await player.press(named(page, 'Solo cello'))
  await player.press(named(page, 'Woodpecker'))
  await player.press(named(page, 'Try next pattern'))
  await player.press(named(page, 'Swap'))
  await run(page, 3000)
  await expect(caption(page)).toHaveText('New pattern for the woodpecker.')
  expect((await saved(page)).mix!.swapped).toEqual(['woodpecker'])
  await player.press(named(page, 'Restore'))
  await run(page, 3000)
  await expect(caption(page)).toHaveText('Everyone is back as they began.')
  expect((await saved(page)).mix).toMatchObject({ muted: [], swapped: [] })
  const first = (await starts(page, 'step'))[0]! + 3000
  const steps = (await starts(page, 'knock')).map(at => (at - first) / 750)
  expect(steps.slice(0, 5)).toEqual([0,1,3, 4,6])
}

for (const player of players) {
  test.describe(player.name, () => {
    test.use(player.use)

    test('an independent opening recovers from wrong choices and reaches the concert and the mix', async ({ page }) => {
      const finishes = await watchFinish(page)
      await enter(page, player)
      await go(page, player, page.locator('#wake'), 'Meet the birds')
      await run(page, 5400)
      await player.nest(page, other(player))
      await player.press(page.locator('#choose'))
      // Both nests stay closed through the comparison, then an easier pair waits.
      await expect(page.locator('.revealed')).toHaveCount(0)
      await run(page, 3500)
      await expect(page.locator('.revealed')).toHaveCount(0)
      await expect(page.locator('#verdict')).toHaveText('Not quite')
      await player.press(named(page, 'Easier retry'))
      await expect(caption(page)).toHaveText('Listen to our visitor.')
      await run(page, 7600)
      await expect(caption(page)).toHaveText('Which bird sang it back?')
      await player.nest(page, player.side)
      await player.press(page.locator('#choose'))
      await run(page, 900)
      await expect(page.locator('.revealed')).toHaveCount(1)
      await player.press(page.locator('#next'))
      await run(page, 5400)
      await player.nest(page, player.side)
      await player.press(page.locator('#choose'))
      await run(page, 900)
      await expect(caption(page)).toContainText('timbre')

      await calibrate(page, player)
      await leaveTiming(page, player)
      await go(page, player, named(page, 'Walk with the beetle'), 'Walk with the beetle')
      await play(page, player.tap, bar([4,5,6,7], 0, 750), 6200)
      await expect(caption(page)).toHaveText('You walked with the beetle. That steady step is the pulse.')
      await go(page, player, named(page, 'Echo the woodpecker'), 'Echo the woodpecker')
      await play(page, player.tap, bar([0,1,2,3], 6000, 750), 27_400)
      await expect(caption(page)).toHaveText('I waited on the third step. Try leaving it empty. That gap is a rest.')
      await player.press(named(page, 'Try again'))
      await play(page, player.tap, bar([0,1,3], 6000, 750), 9200)
      await expect(caption(page)).toContainText('You left a space on step three.')
      await go(page, player, named(page, 'Concert'), 'Concert')
      await conclude(page, player)
      expect(finishes).toEqual([false])
      await remix(page, player)
      // Opening rounds are never assessed.
      expect((await saved(page)).birds?.trials ?? []).toEqual([])
      expect((await saved(page)).rhythm).toBeUndefined()
    })

    test('a guided opening counts as guided, then all three levels are mastered alone', async ({ page }) => {
      const finishes = await watchFinish(page)
      await enter(page, player)
      await guidedOpening(page, player)
      expect(finishes).toEqual([true])
      await remix(page, player)
      await calibrate(page, player)
      await leaveTiming(page, player)
      await run(page, 500)

      await go(page, player, named(page, 'Find the bird'), 'Find the bird')
      for (let i = 0; i < 6; i++) {
        if (i) await player.press(named(page, 'Next pair'))
        // One wrong nest still leaves five of six.
        await birdRound(page, player, i === 2 ? other(player) : player.side)
        if (i === 2) {
          await expect(page.locator('#next')).toHaveText('Easier retry')
          await player.press(page.locator('#next'))
          // The easier retry leaves three beats between its windows.
          await run(page, 3200)
          await birdRound(page, player)
        }
      }
      await expect(page.locator('#next')).toHaveText('Mastered · Play again')
      const { birds } = await saved(page)
      expect(birds!.trials.filter(t => t.independent).map(t => t.correct)).toEqual([true,true,false,true,true,true])

      await go(page, player, named(page, 'Keep the beat'), 'Keep the beat')
      // The practice walk, then four that count.
      for (let i = 0; i < 5; i++) {
        if (i) await player.press(named(page, 'Next walk'))
        await walkRound(page, player)
        await expect(caption(page)).toContainText('You walked with the beetle.')
      }
      await expect(page.locator('#next')).toHaveText('Mastered · Walk again')

      await go(page, player, named(page, 'Echo the rhythm'), 'Echo the rhythm')
      const heard = new Set<string>()
      for (let i = 0; i < 6; i++) {
        if (i) await player.press(named(page, 'Next rhythm'))
        heard.add(await pattern(page))
        await echoRound(page, player)
        await expect(caption(page)).toContainText('at both speeds')
      }
      expect(heard.size).toBe(6)
      await expect(page.locator('#next')).toHaveText('Mastered · Play again')
      const { pulse, rhythm, reviews } = await saved(page)
      expect(pulse!.trials.map(t => t.independent)).toEqual([false,true,true,true,true])
      // The first pattern introduces the rest and is practice.
      expect(rhythm!.trials.map(t => t.independent)).toEqual([false,true,true,true,true,true])
      expect(Object.keys(reviews!)).toEqual(['Stage 1', 'Stage 2', 'Stage 3'])
      expect(await progress(page, 'garden-rhythm')).toEqual(rhythm)
    })
  })
}
