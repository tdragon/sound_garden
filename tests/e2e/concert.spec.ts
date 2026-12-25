import { expect, test, type Page } from '@playwright/test'
import { caption, captionIsClear, clear, enter, open, run, starts, targetsAreClear, toConcert } from './visit'

test.describe.configure({ mode: 'parallel' })

const named = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function toMix(page: Page) {
  await open(page)
  await toConcert(page)
  await page.click('#assist')
  await run(page, 16_700)
  await clear(page)
  await enter(page, '#next', 'Mix')
}

// Knock steps of the bars that start after the count-in.
async function knocks(page: Page) {
  const zero = (await starts(page, 'step'))[0]! + 3000
  return (await starts(page, 'knock')).map(at => (at - zero) / 750)
}

test('the mixer swaps the woodpecker on a downbeat, restores it and keeps mastery untouched', async ({ page }) => {
  await toMix(page)
  const saved: string[] = []
  await page.exposeFunction('saved', (name: string) => saved.push(name))
  await page.evaluate(() => {
    for (const name of ['garden-birds','garden-pulse','garden-rhythm']) {
      document.addEventListener(name, () => (window as unknown as { saved(name: string): void }).saved(name))
    }
  })
  await page.click('[data-part=woodpecker] .creature')
  await expect(page.locator('[data-part=woodpecker] .creature')).toHaveAttribute('aria-pressed', 'true')
  await run(page, 4000)
  await named(page, 'Swap').click()
  await expect(caption(page)).toHaveText('The woodpecker changes on the next bar.')
  await run(page, 3000)
  await expect(caption(page)).toHaveText('New pattern for the woodpecker.')
  await named(page, 'Restore').click()
  await run(page, 3000)
  await expect(caption(page)).toHaveText('Everyone is back as they began.')
  await run(page, 1500)
  expect(await knocks(page)).toEqual([0,1,3, 4,6, 8,9,11])
  expect(await starts(page, 'step')).toHaveLength(4)
  expect(saved).toEqual([])
})

test('Solo gives back earlier mutes, and pause, Timing and master mute keep the mix and volume', async ({ page }) => {
  await toMix(page)
  await page.click('[data-part=woodpecker] .creature')
  await named(page, 'Swap').click()
  await named(page, 'Mute cello').click()
  await named(page, 'Solo cello').click()
  await expect(named(page, 'Solo cello')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.creature.silent')).toHaveCount(2)
  await named(page, 'Solo cello').click()
  await expect(page.locator('.creature.silent')).toHaveCount(1)
  await expect(named(page, 'Unmute cello')).toBeVisible()
  await named(page, 'Increase volume').click()
  await run(page, 6500)

  async function returned() {
    await run(page, 6500)
    expect(await starts(page, 'step')).toHaveLength(4)
    expect((await knocks(page)).slice(0, 2)).toEqual([0,2])
    await expect(named(page, 'Unmute cello')).toBeVisible()
    await expect(page.getByRole('slider')).toHaveValue('15')
  }
  await page.keyboard.press('Escape')
  await expect(named(page, 'Swap')).toBeDisabled()
  await clear(page)
  await run(page, 5000)
  expect(await starts(page, 'knock')).toEqual([])
  await page.keyboard.press('Escape')
  await expect.poll(async () => {
    await run(page, 50)
    return (await starts(page, 'step')).length
  }, { intervals: [10] }).toBe(1)
  await returned()

  await page.click('#timing')
  await clear(page)
  await run(page, 5000)
  expect(await starts(page, 'knock')).toEqual([])
  await page.getByText('Back to garden').click()
  await returned()

  await page.click('#mute')
  await expect(page.locator('#mixer')).toBeHidden()
  await page.click('#mute')
  await named(page, 'Decrease volume').click()
  await page.click('#listen')
  await expect.poll(async () => {
    await run(page, 50)
    return page.locator('#wake').isVisible()
  }, { intervals: [10] }).toBe(true)
  await named(page, 'Increase volume').click()
  await clear(page)
  await enter(page, '#onward', 'Mix')
  await returned()

  await enter(page, '#onward', 'Find the bird')
  await expect(page.locator('#mixer')).toBeHidden()
  await expect(page.locator('.left')).toBeVisible()
  await expect(page.locator('#again')).toBeFocused()
})

test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 800 } })
  test('the mixer keeps large separate targets on a narrow screen', async ({ page }) => {
    await toMix(page)
    await run(page, 3500)
    await captionIsClear(page)
    await targetsAreClear(page)
  })
})

for (const viewport of [{ width: 1280, height: 720 }, { width: 1440, height: 900 }, { width: 900, height: 700 }]) {
  test(`mixer controls stay apart at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await toMix(page)
    await run(page, 3500)
    await targetsAreClear(page)
  })
}

test('real output stays under the preview ceiling, mutes to silence and returns whole on a downbeat', async ({ page }) => {
  await page.goto('/')
  await page.click('h1')
  const peaks = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path)
    const { GardenAudio } = await load('/src/audio.ts') as typeof import('../../src/audio')
    const { Mixer, bar } = await load('/src/mixer.ts') as typeof import('../../src/mixer')
    const { Interruption } = await load('/src/interruption.ts') as typeof import('../../src/interruption')
    let output!: AnalyserNode
    const connect = AudioNode.prototype.connect as (this: AudioNode, node: AudioNode) => AudioNode
    AudioNode.prototype.connect = function(this: AudioNode, node: AudioNode) {
      if (node === this.context.destination) {
        output = new AnalyserNode(this.context, { fftSize: 8192 })
        connect.call(this, output)
      }
      return connect.call(this, node)
    } as typeof AudioNode.prototype.connect
    const audio = new GardenAudio(() => {})
    await audio.activate()
    audio.synchronize()
    let start = 0
    const garden = { showConcert() {}, parts() {}, beat() {}, caption() {}, result() {} }
    const mixer = new Mixer(garden, {
      play(cues) { start = audio.play(cues) },
      open(parts, at) { audio.open(parts, at) },
    }, new Interruption(audio), () => {})
    mixer.again()
    const samples = new Float32Array(output.fftSize)
    async function peak(from: number, to: number) {
      let most = 0
      while (audio.reading().audio < start + to) {
        await new Promise(resolve => setTimeout(resolve, 50))
        if (audio.reading().audio < start + from + 200) continue
        output.getFloatTimeDomainData(samples)
        most = Math.max(most, ...samples.map(Math.abs))
      }
      return most
    }
    const count = await peak(0, bar - 300)
    const full = await peak(bar, 2 * bar - 200)
    for (const part of ['whistle','buzz','woodpecker'] as const) mixer.conduct({ type: 'part-mute', part })
    // Measure from the moment the mutes landed, however busy the machine is.
    const muted = audio.reading().audio - start
    const silent = await peak(muted, 2 * bar + 1000)
    mixer.conduct({ type: 'restore' })
    const waiting = await peak(2 * bar + 1000, 3 * bar - 500)
    // Include the attack on beat one. Everything before it was silent.
    const back = await peak(3 * bar - 200, 3 * bar + 700)
    audio.pause()
    return { count, full, silent, waiting, back }
  })
  // Master volume is 10%, so the 0.9 ceiling is 0.09.
  expect(peaks.full).toBeLessThan(.09)
  expect(peaks.full).toBeGreaterThan(.03)
  expect(peaks.full / peaks.count).toBeLessThan(2)
  expect(peaks.silent).toBeLessThan(.001)
  expect(peaks.waiting).toBeLessThan(.001)
  expect(peaks.back).toBeGreaterThan(.03)
})
