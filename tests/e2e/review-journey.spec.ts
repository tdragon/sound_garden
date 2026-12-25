import { expect, test, type Page } from '@playwright/test'
import {
  back, birdRound, calibrate, echoRound, enter, guideScript, leaveTiming, named, openingBirds, pattern, players, saved, walkRound,
  type Player,
} from './fixtures'
import { caption, run } from './visit'

test.describe.configure({ mode: 'parallel' })

const day = (n: number) => new Date(2026, 2, 1 + n, 10)

// One independent round in each stage sets every review date.
async function firstVisit(page: Page, player: Player) {
  await openingBirds(page, player)
  await calibrate(page, player)
  await leaveTiming(page, player)
  await player.press(named(page, 'Stage 1'))
  await birdRound(page, player)
  await player.press(named(page, 'Stage 2'))
  await walkRound(page, player)
  await player.press(named(page, 'Stage 3'))
  await echoRound(page, player)
  await player.press(named(page, 'Next rhythm'))
  await echoRound(page, player)
  await expect(caption(page)).toContainText('at both speeds')
}

for (const player of players) {
  test.describe(player.name, () => {
    test.use(player.use)

    test('a day-3 visit opens silently, offers Review and brings only new birds and echoes', async ({ page }) => {
      await page.clock.setFixedTime(day(0))
      await enter(page, player)
      await firstVisit(page, player)
      const before = await saved(page)
      for (const stage of ['Stage 1', 'Stage 2', 'Stage 3'] as const) {
        expect(before.reviews![stage]!.due).toEqual(['2026-03-02', '2026-03-04', '2026-03-08'])
      }

      await back(page, player, day(3))
      expect(await saved(page)).toEqual(before)
      await expect(caption(page)).toHaveText('The birds have a new call. Try Review.')
      await player.press(named(page, 'Review'))
      await run(page, 2400)
      await expect(caption(page)).toHaveText('Which window had the call?')
      await player.press(page.locator(player.side ? '#second' : '#first'))
      await player.press(page.locator('#choose'))
      await run(page, 3200)
      const reviewed = await saved(page)
      expect(reviewed.reviews!['Stage 1']!.due).toEqual(['2026-03-04', '2026-03-08'])
      expect(reviewed.birds!.trials).toEqual(before.birds!.trials)

      await player.press(named(page, 'Stage 1'))
      await birdRound(page, player)
      await player.press(named(page, 'Next pair'))
      await birdRound(page, player)
      const { birds } = await saved(page)
      expect(birds!.trials.slice(before.birds!.trials.length)).toMatchObject([
        { correct: true, independent: true }, { correct: true, independent: true },
      ])
      // The opening voices, then every recording once.
      expect(new Set(birds!.used).size).toBe(birds!.used.length)
      expect(birds!.used).toHaveLength(before.birds!.used.length + 3)

      // Timing is not kept between visits.
      await calibrate(page, player)
      await leaveTiming(page, player)
      await run(page, 9000)
      await player.press(named(page, 'Stage 2'))
      await walkRound(page, player)
      await player.press(named(page, 'Stage 3'))
      for (const next of [true, false]) {
        const bits = await pattern(page)
        expect(bits).toContain('0')
        expect(before.rhythm!.used).not.toContain('rhythm-' + bits)
        await echoRound(page, player)
        await expect(caption(page)).toContainText('at both speeds')
        if (next) await player.press(named(page, 'Next rhythm'))
      }
      const { rhythm } = await saved(page)
      expect(rhythm!.trials.slice(-2)).toMatchObject([{ correct: true, independent: true }, { correct: true, independent: true }])
      expect(new Set(rhythm!.used).size).toBe(rhythm!.used.length)
    })

    test('the recorder from the playtest guide captures timing diagnostics and first attempts', async ({ page }) => {
      await enter(page, player)
      await page.evaluate(guideScript('Record diagnostics'))
      await firstVisit(page, player)
      const log = await page.evaluate(() =>
        JSON.parse(JSON.stringify((window as unknown as { playtest: unknown }).playtest)) as
          { seconds: number, name: string, detail: Record<string, unknown> }[])
      const of = (name: string) => log.filter(entry => entry.name === name).map(entry => entry.detail)
      const [timing] = of('calibration')
      expect(timing).toMatchObject({ input: player.input, output: 'speakers', tight: 12, validated: 8, valid: true })
      expect(timing!.raw).toHaveLength(12)
      expect(timing!.correction).toBe(timing!.median)
      expect(of('birds').at(-1)!.trials).toHaveLength(1)
      expect(of('pulse').at(-1)!.trials).toHaveLength(1)
      expect(of('rhythm').at(-1)!.trials).toHaveLength(2)
      expect(of('action').some(action => action.type === 'choose')).toBe(true)
      expect(log.map(entry => entry.seconds)).toEqual(log.map(entry => entry.seconds).sort((a, b) => a - b))
    })
  })
}
