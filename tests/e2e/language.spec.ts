import { expect, test, type Page } from '@playwright/test'
import { ownChords } from '../../src/lessons/band'
import { tunes } from '../../src/lessons/songbook'
import type { Saved } from '../../src/progress'
import type { Answer } from '../../src/stats'
import { en } from '../../src/texts/en'
import { ru } from '../../src/texts/ru'
import { latinIn } from '../russian'
import { saved } from './fixtures'
import { bar, caption, listen, open, play, run } from './visit'

// Unlike the other files, these tests open the game as a player does: in Russian.
test.describe.configure({ mode: 'parallel' })

const cards = Object.keys(ru.map.lines) as (keyof typeof ru.map.lines)[]
const today = new Date(2026, 2, 2, 10)
const mary = tunes[1]!
const learned = { phrases: { 0: 'timed', 1: 'timed', 2: 'timed', 3: 'timed' }, whole: 'timed' } as const
const button = (page: Page, value: 'en' | 'ru') => page.locator(`.languages [value=${value}]`)

async function garden(page: Page, save: Saved = {}) {
  await page.clock.setFixedTime(today)
  await page.addInitScript(text => {
    if (!localStorage.getItem('sound-garden')) localStorage.setItem('sound-garden', text)
  }, JSON.stringify(save))
  await open(page)
}
// Opens an activity from the map up to its instruction, then starts it.
async function choose(page: Page, id: string) {
  await page.click('#map-open')
  await page.locator(`#cards [data-activity="${id}"] button`).click()
  await expect(page.locator('#instruction')).toBeVisible()
}
async function begin(page: Page, id: string) {
  await choose(page, id)
  await page.click('#start')
  await expect(page.locator('#instruction')).toBeHidden()
}

// Every text that a player can see or a screen reader can say now.
const texts = (page: Page) => page.evaluate(() => {
  const all = [document.title]
  // With an open window nothing behind it can be reached.
  const root = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body
  const seen = (node: Element) => node.checkVisibility({ visibilityProperty: true })
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const { parentElement: parent, textContent } = walker.currentNode
    if (parent && !parent.closest('script, style') && seen(parent) && textContent!.trim()) all.push(textContent!.trim())
  }
  for (const node of root.querySelectorAll('[aria-label], [title], [aria-valuetext], [aria-description]')) {
    if (seen(node)) for (const name of ['aria-label', 'title', 'aria-valuetext', 'aria-description']) all.push(node.getAttribute(name) ?? '')
  }
  return all.filter(Boolean)
})
const own = ['ENG', 'RUS', 'ENG, English', 'RUS, Русский']
async function inRussian(page: Page, where: string) {
  const all = (await texts(page)).filter(text => !own.includes(text))
  expect(all.length, where).toBeGreaterThan(3)
  expect(all.filter(text => latinIn(text).length), where).toEqual([])
}
async function inEnglish(page: Page, where: string) {
  const all = (await texts(page)).filter(text => !own.includes(text))
  expect(all.filter(text => /[а-яё]/i.test(text)), where).toEqual([])
  expect(all.length, where).toBeGreaterThan(3)
}

test.describe('the first visit', () => {
  test.use({ locale: 'en-US' })

  test('opens in Russian and shows no English text before it', async ({ page }) => {
    await page.addInitScript(() => {
      const seen: string[] = []
      Object.assign(window, { seen })
      const look = () => seen.push(document.title, document.documentElement.lang, document.body?.innerText ?? '')
      new MutationObserver(look).observe(document, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['lang'] })
      const frame = () => {
        look()
        requestAnimationFrame(frame)
      }
      frame()
    })
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru')
    await expect(page).toHaveTitle('Звуковой сад')
    await expect(page.locator('h1')).toHaveText('Звуковой сад')
    await expect(page.locator('#map-open')).toHaveText('Карта')
    await expect(caption(page)).toHaveText('Хочешь узнать, кто здесь живёт?')
    await expect(page.locator('#listen')).toHaveText('Слушать')
    await expect(button(page, 'ru')).toHaveAttribute('aria-pressed', 'true')
    await page.waitForTimeout(300)
    const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen)
    expect(seen.length).toBeGreaterThan(3)
    expect([...new Set(seen.flatMap(text => latinIn(text)))].filter(word => !['ENG', 'RUS', 'ru'].includes(word))).toEqual([])
    expect(await page.evaluate(() => localStorage.length)).toBe(0)
  })

  test('an old save opens in Russian and keeps its progress', async ({ page }) => {
    const old = { place: 'Stage 2', played: ['Birds', 'Walk'], pulse: { used: ['walk-80', 'walk-72'], trials: [{ id: 'walk-72', correct: true, guided: false, independent: true }], mastered: false } } as Saved
    await garden(page, old)
    expect(await saved(page)).toMatchObject({ ...old })
    expect(await saved(page)).not.toHaveProperty('language')
    await page.click('#map-open')
    await expect(page.locator('#cards [data-activity="Stage 2"] .progress')).toHaveText('1 верный ответ в этой серии, нужно 3 из 4')
    await expect(page.locator('#cards [data-activity="Walk"] .progress')).toHaveText('Пройдено')
    await inRussian(page, 'the map')
  })
})

test('ENG and RUS change the texts without a reload, with the keyboard alone, and the choice is kept', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => Object.assign(window, { still: true }))
  const group = page.getByRole('group', { name: 'Язык' })
  const [english, russian] = [page.getByRole('button', { name: 'ENG, English', exact: true }), page.getByRole('button', { name: 'RUS, Русский', exact: true })]
  await expect(group.getByRole('button')).toHaveText(['ENG', 'RUS'])
  const reach = async (target: typeof english) => {
    for (let i = 0; i < 10 && !await target.evaluate(node => node === document.activeElement); i++) await page.keyboard.press('Tab')
    await expect(target).toBeFocused()
  }
  await reach(english)
  await page.keyboard.press('Enter')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page).toHaveTitle('Sound Garden')
  await expect(page.locator('h1')).toHaveText('Sound Garden')
  await expect(caption(page)).toHaveText("Want to hear who's here?")
  await expect(page.getByRole('group', { name: 'Language' })).toBeVisible()
  await expect(english).toHaveAttribute('aria-pressed', 'true')
  await expect(russian).toHaveAttribute('aria-pressed', 'false')
  await inEnglish(page, 'the garden')
  expect(await page.evaluate(() => 'still' in window)).toBe(true)
  expect(await saved(page)).toEqual({ language: 'en' })

  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(caption(page)).toHaveText("Want to hear who's here?")
  await expect(english).toHaveAttribute('aria-pressed', 'true')
  await reach(russian)
  await page.keyboard.press('Enter')
  await expect(page).toHaveTitle('Звуковой сад')
  await expect(caption(page)).toHaveText('Хочешь узнать, кто здесь живёт?')
  await expect(russian).toHaveAttribute('aria-pressed', 'true')
  await expect(english).toHaveAttribute('aria-pressed', 'false')
  await inRussian(page, 'the garden')
  expect(await saved(page)).toEqual({ language: 'ru' })
})

// Each round calls `turn` where the player switches the language. The same round runs once without it.
type Turn = (where: string) => Promise<void>
const key = (page: Page, pitch: number) => page.locator('#claviature button').nth(pitch - 60)
const rounds: Record<string, { save?: Saved, play: (page: Page, turn: Turn) => Promise<void> }> = {
  'a bird round and its open result': {
    async play(page, turn) {
      await begin(page, 'Stage 1')
      await run(page, 1000)
      await turn('while the visitor sings')
      await run(page, 5500)
      await page.locator('.left').click()
      await run(page, 300)
      await turn('with a chosen bird')
      await page.click('#second')
      await page.click('#choose')
      await run(page, 400)
      await turn('while the comparison plays')
      await run(page, 9000)
      await expect(page.locator('#next')).toBeVisible()
      await turn('on the result')
      await run(page, 1000)
    },
  },
  'a beat round': {
    save: { pulse: { used: ['walk-80'], trials: [], mastered: false } },
    async play(page, turn) {
      await begin(page, 'Stage 2')
      const tap = (page: Page) => page.locator('#stump').dispatchEvent('pointerdown', { isPrimary: true, button: 0 })
      const beat = 60_000 / Number((await saved(page)).pulse!.used.at(-1)!.split('/')[0]!.slice(5))
      await play(page, tap, bar([0, 1], 4 * beat, beat), 5.5 * beat)
      await turn('between two taps')
      await play(page, tap, bar([0, 1, 2], .5 * beat, beat), 3 * beat)
      await turn('after five taps')
      await run(page, 14 * beat)
      await turn('while the replay plays')
      await run(page, 14 * beat)
      await turn('on the result')
    },
  },
  'Order the notes': {
    async play(page, turn) {
      await begin(page, 'Order the notes')
      await run(page, 700)
      await turn('while the birds sing')
      await run(page, 5000)
      await page.locator('#row button').nth(1).click()
      await run(page, 800)
      await page.click('#move-left')
      await turn('with a bird moved')
      await page.click('#confirm')
      await run(page, 600)
      await turn('while the answer plays')
      await run(page, 9000)
      await turn('on the result')
    },
  },
  'a piano round': {
    save: { notes: { used: [], trials: [], mastered: false, taught: 2 } },
    async play(page, turn) {
      await begin(page, 'Named notes')
      await run(page, 800)
      await turn('while the notes sound')
      await run(page, 4000)
      await key(page, 62).click()
      await page.locator('#names button').nth(1).click()
      await run(page, 500)
      await turn('with a key and a name entered')
      await page.locator('#spots button').nth(1).click()
      await page.click('#settle')
      await turn('before the second note')
      await key(page, 64).click()
      await page.locator('#names button').nth(2).click()
      await page.locator('#spots button').nth(2).click()
      await page.click('#settle')
      await run(page, 500)
      await turn('while the correction plays')
      await run(page, 12_000)
      await turn('on the result')
    },
  },
  'a take of a tune': {
    async play(page, turn) {
      await begin(page, 'Songbook')
      await turn('on the list of tunes')
      await page.locator('#songs button').nth(1).click()
      await turn('on the list of phrases')
      await page.locator('#songs button').nth(0).click()
      await run(page, 1000)
      await turn('while the phrase plays')
      await run(page, 7000)
      await page.click('#take')
      await run(page, 1500)
      for (const pitch of [64, 62]) {
        await key(page, pitch).dispatchEvent('pointerdown', { isPrimary: true, button: 0, pointerId: 5 })
        await run(page, 400)
        await page.locator('body').dispatchEvent('pointerup', { isPrimary: true, button: 0, pointerId: 5 })
        await run(page, 350)
      }
      await turn('in the middle of a take')
      await run(page, 9000)
      if (await page.locator('#take').isVisible()) await page.click('#take')
      await run(page, 9000)
      await turn('on the result')
    },
  },
}

// Everything that a switch must leave alone, except the texts.
const state = (page: Page) => page.evaluate(() => ({
  controls: [...document.querySelectorAll<HTMLInputElement | HTMLButtonElement>('button, input, select, #songs, #piano, #score, #graph, #picture')]
    .filter(node => !node.closest('.languages')).map(node => [node.id, node.className, node.value, node.hidden, node.disabled, node.getAttribute('aria-pressed'), node.checkVisibility(), node.dataset]),
  main: document.querySelector('main')!.className,
  marks: document.querySelectorAll('#graph i, #score i, #claviature i, #staff g').length,
  sounds: window.sounds.length,
}))

for (const [name, { save, play }] of Object.entries(rounds)) {
  test(`a switch during ${name} changes only the texts`, async ({ browser, baseURL }) => {
    const playing = async (switching: boolean) => {
      const page = await browser.newPage({ baseURL, viewport: { width: 1280, height: 800 } })
      await garden(page, { ...save, volume: 5 } as Saved)
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      await page.evaluate(() => { window.sounds = [] })
      let turns = 0
      await play(page, async where => {
        if (!switching) return
        const [before, old] = [await state(page), await saved(page)]
        const english = turns++ % 2 === 0
        await button(page, english ? 'en' : 'ru').click()
        await (english ? inEnglish : inRussian)(page, `${name}, ${where}`)
        expect(await state(page), where).toEqual(before)
        const { language: _, ...rest } = old
        const { language, ...now } = await saved(page)
        expect(now, where).toEqual(rest)
        expect(language, where).toBe(english ? 'en' : 'ru')
        // What the sound says later is in the new language too.
        await run(page, 0)
      })
      if (switching) await (turns % 2 ? inEnglish : inRussian)(page, `${name}, at the end`)
      expect(errors).toEqual([])
      const { language: _, ...result } = await saved(page)
      const sounds = await page.evaluate(() => window.sounds.map(({ at, length }) => [Math.round((at - window.sounds[0]!.at) / 10), length]))
      const verdict = await page.locator('#verdict').evaluate(node => node.className + (node.parentElement?.className ?? ''))
      await page.close()
      return { result, sounds, verdict }
    }
    const [plain, switched] = await Promise.all([playing(false), playing(true)])
    expect(plain.sounds.length).toBeGreaterThan(3)
    expect(switched).toEqual(plain)
  })
}

test('a caption that comes later in a playing sound is in the new language', async ({ page }) => {
  await garden(page)
  await begin(page, 'Birds')
  await run(page, 200)
  await expect(caption(page)).toHaveText(ru.garden.captions.visitor)
  await button(page, 'en').click()
  await expect(caption(page)).toHaveText('Listen to our visitor.')
  await run(page, 5400)
  await expect(caption(page)).toHaveText('Which bird sang it back?')
})

test('pause, mute, speed and volume stay when the language changes', async ({ page }) => {
  await garden(page)
  await begin(page, 'Stage 1')
  await run(page, 1000)
  await page.click('#slow')
  await page.click('#louder')
  const volume = await page.locator('.volume input').inputValue()
  await page.click('#pause-toggle')
  await button(page, 'en').click()
  await expect(caption(page)).toHaveText('Garden paused')
  await expect(page.locator('#pause-toggle')).toHaveText('Resume')
  await expect(page.locator('.volume input')).toHaveValue(volume)
  await page.click('#mute')
  await button(page, 'ru').click()
  await expect(page.locator('#mute')).toHaveText('Со звуком')
  await inRussian(page, 'muted and paused')
  await page.click('#mute')
  await expect(page.locator('#slow')).toHaveAttribute('aria-pressed', 'true')
})

test('M on a Russian keyboard layout mutes the sound and turns it on again', async ({ page }) => {
  await garden(page)
  // Playwright presses only the keys of a US layout.
  const press = () => page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ь', code: 'KeyM', bubbles: true, cancelable: true })))
  await expect(page.locator('#mute')).toHaveText(ru.garden.mute)
  await press()
  await expect(page.locator('#mute')).toHaveText(ru.garden.unmute)
  await expect(caption(page)).toHaveText(ru.garden.muted)
  await press()
  await expect(page.locator('#mute')).toHaveText(ru.garden.mute)
  await expect(page.locator('#listen')).toBeVisible()
})

// Reports what leaves the screen, its button or a free place beside another part.
const misfits = (page: Page, scope: string) => page.evaluate(root => {
  const out: string[] = []
  const box = document.querySelector(root)!
  if (document.documentElement.scrollWidth > innerWidth) out.push(`the page is ${document.documentElement.scrollWidth} wide`)
  if (box.scrollWidth > box.clientWidth + 1 && box.tagName === 'DIALOG') out.push(`${root} scrolls sideways`)
  const inner = (node: Element) => {
    const range = document.createRange()
    range.selectNodeContents(node)
    return range.getBoundingClientRect()
  }
  // A bubble may stand before a nest that rests.
  const texts = 'h1, h2, h3, h4, p, dt, dd, #caption, #verdict, #count, #sign'
  const parts = [...box.querySelectorAll(`button:not(.nest:disabled, #stump:disabled), .volume, ${texts}`)].filter(node => node.checkVisibility({ visibilityProperty: true }) && (node.matches('button, .volume') || !node.closest('button')) && node.textContent!.trim())
    .map(node => {
      const text = node.matches(texts)
      const { top, bottom } = node.getBoundingClientRect()
      const { left, right } = (text ? inner(node) : node.getBoundingClientRect())
      return { node, name: (node.id || node.textContent!.trim()).slice(0, 40), text, left, right, top, bottom, inner: inner(node) }
    })
  for (const [i, a] of parts.entries()) {
    if (a.left < -1 || a.right > innerWidth + 1) out.push(`${a.name} leaves the screen: ${Math.round(a.left)}–${Math.round(a.right)}`)
    // The text of a key lies partly under it, so only plain buttons are measured.
    const clipped = [...a.node.querySelectorAll('*')].some(child => getComputedStyle(child).position === 'absolute')
    if (!a.text && !clipped && a.node.matches('button') && !a.node.closest('#claviature, .nest, #stump') && (a.inner.width > a.right - a.left + 1 || a.inner.height > a.bottom - a.top + 1)) {
      out.push(`${a.name} is larger than its button`)
    }
    if (a.node.closest('#claviature')) continue
    for (const b of parts.slice(i + 1)) {
      if (b.node.closest('#claviature') || a.node.contains(b.node) || b.node.contains(a.node)) continue
      if (Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom) < -1) out.push(`${a.name} covers ${b.name}`)
    }
  }
  return out
}, scope)

const sizes = [[360, 800], [820, 1180], [844, 390], [568, 320], [1280, 800]] as const
// Nothing in this part leaves its place on any of the screens.
async function fits(page: Page, scope: string, where: string) {
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    expect.soft(await misfits(page, scope), `${where} at ${width}x${height}`).toEqual([])
  }
  await page.setViewportSize({ width: 1280, height: 720 })
}

// Answers the open question of any game somehow, so that a result with its slips follows.
async function answer(page: Page) {
  for (let i = 0; i < 12 && !await page.locator('#next').isVisible(); i++) {
    for (const [selector, nth] of [['#songs button', 0], ['.left', 0], ['#second', 0], ['#names button', 1], ['#spots button', 2], ['#claviature button:enabled', 3], ['#claviature button:enabled', 5],
      ['#chords button', 1], ['#moves button', 1], ['#moves button', 3], ...Array.from({ length: 8 }, () => ['#steps-choice button', 0] as const)] as const) {
      const target = page.locator(selector).nth(nth)
      if (await target.isVisible() && await target.isEnabled()) await target.click({ timeout: 2000 }).catch(() => {})
    }
    await run(page, 400)
    for (const id of ['#choose', '#settle', '#confirm', '#check', '#take']) {
      const target = page.locator(id)
      if (await target.isVisible() && await target.isEnabled()) {
        await target.click()
        await run(page, 1000)
        await inRussian(page, 'an answer')
      }
    }
    await run(page, 9000)
  }
}

test('the longest names of the intervals fit their buttons', async ({ page }) => {
  const trials = Array.from({ length: 6 }, (_, i) => ({ id: `leap-violin-60-${i % 2 ? 62 : 67}/${i + 9}`, correct: true, independent: true, guided: false }))
  await garden(page, { notes: { used: [], trials: [], mastered: false, taught: 2 }, intervals: { used: [], trials, mastered: false, taught: 5, second: [] } })
  await begin(page, 'Intervals')
  await run(page, 7000)
  await expect(page.locator('#names')).toContainText('большая секунда')
  await fits(page, 'main', 'the question')
})

for (const id of cards) {
  test(`${id} has no Latin word and fits every screen, from the instruction to a result`, async ({ page }) => {
    await garden(page, { songbook: { mary: learned }, notes: { used: [], trials: [], mastered: false, taught: 2 } })
    await choose(page, id)
    await expect(page.locator('#instruction-title')).toHaveText(ru.names[id])
    await inRussian(page, 'the instruction')
    await fits(page, '#instruction', 'the instruction')
    await page.click('#start')
    await expect(page.locator('#instruction')).toBeHidden()
    await inRussian(page, 'the first screen')
    await run(page, 7000)
    await inRussian(page, 'the question')
    await fits(page, 'main', 'the question')
    if (id === 'Concert') return
    if (['Slide two tones', 'Hidden notes', 'Play the keys', 'Mix'].includes(id)) {
      for (const target of await page.locator('.experiment button:visible:enabled, #free button:visible:enabled, #mixer button:visible:enabled, #claviature button:visible:enabled').all()) {
        if (await target.isVisible() && await target.isEnabled()) await target.click({ timeout: 2000 }).catch(() => {})
        await run(page, 2500)
        await inRussian(page, 'after a press')
        if (await page.locator('#instruction').isVisible()) break
      }
      return fits(page, await page.locator('#instruction').isVisible() ? '#instruction' : 'main', 'after the presses')
    }
    await answer(page)
    await run(page, 30_000)
    await expect(page.locator('#next')).toBeVisible()
    await inRussian(page, 'the result')
    await fits(page, 'main', 'the result')
    if (await page.locator('#next').isVisible() && await page.locator('#next').isEnabled()) {
      await page.locator('#next').click()
      if (await page.locator('#start').isVisible()) return inRussian(page, 'the next instruction')
      await run(page, 7000)
      await inRussian(page, 'the next round')
      if (!await page.locator('#assist').isVisible()) return
      await page.click('#assist')
      await run(page, 45_000)
      await inRussian(page, 'the guided result')
      await fits(page, 'main', 'the guided result')
    }
  })
}

for (const stage of Object.keys(ru.map.reviews) as (keyof typeof ru.map.reviews)[]) {
  test(`the review instructions of ${stage} have no Latin word`, async ({ page }) => {
    await garden(page)
    for (const [i, day] of ([1, 3, 7] as const).entries()) {
      const due = ['2026-03-02', '2026-03-04', '2026-03-08'].slice(0, 3 - i)
      await page.evaluate(text => localStorage.setItem('sound-garden', text), JSON.stringify({ reviews: { [stage]: { completed: '2026-02-20', due, step: 0, missed: false } } }))
      await page.reload()
      await listen(page)
      await page.click('#map-open')
      await inRussian(page, 'the map')
      await page.locator('#cards [data-activity="Review"] button').click()
      await expect(page.locator('#instruction-title')).toHaveText(ru.map.review(stage))
      await expect(page.locator('#instruction dd').first()).toHaveText(new RegExp('^' + ru.map.reviews[stage][day][0].slice(0, 20)))
      await inRussian(page, `day ${day}`)
      await page.click('#start')
      await run(page, 5000)
      await inRussian(page, `the review of day ${day}`)
    }
  })
}

const answers = (n: number, change: (i: number) => Partial<Answer>): Answer[] =>
  Array.from({ length: n }, (_, i) => ({ day: '2026-03-01', right: true, help: false, review: false, asked: [], slips: [], ...change(i) }))
const group = (alone: Answer[], helped: Answer[] = []) => ({ alone: { answers: alone, older: { right: 0, all: 0 } }, helped: { answers: helped, older: { right: 0, all: 0 } } })
const stats: Saved['stats'] = {
  'Stage 2': group([...answers(20, i => ({ right: i < 12 })), ...answers(20, i => ({ right: i >= 5, slips: i < 7 ? ['late'] : [] }))], answers(5, i => ({ help: true, right: i < 3, day: '2026-03-02' }))),
  Intervals: group(answers(12, i => ({ right: i >= 5, asked: ['major third'], slips: i < 5 ? ['major third > minor third'] : [] }))),
  Scales: group(answers(10, i => ({ right: i >= 9 }))),
}

test('the map, Your results, the guide, Timing and the concert have no Latin word and fit every screen', async ({ page }) => {
  await garden(page, { stats, played: ['Birds'] })
  await page.click('#map-open')
  await inRussian(page, 'the map')
  await fits(page, '#map', 'the map')
  await page.click('#results-open')
  await expect(page.locator('#weak li')).toHaveCount(3)
  await expect(page.locator('#results')).toContainText('2 марта 2026 г.')
  await expect(page.locator('#results')).toContainText('1 марта 2026 г.')
  await inRussian(page, 'Your results')
  await fits(page, '#results', 'Your results')
  await page.locator('#results form button').click()
  await page.locator('#map form button').last().click()

  await page.click('#guide')
  await inRussian(page, 'the guide')
  await fits(page, '[aria-labelledby=help-title]', 'the guide')
  await page.keyboard.press('Escape')
  await page.click('#timing')
  await inRussian(page, 'Timing')
  await fits(page, '#setup', 'Timing')
  await page.click('#calibrate')
  await run(page, 1000)
  await inRussian(page, 'the clicks')
  await run(page, 25_000)
  await inRussian(page, 'Timing without taps')
  await page.click('#untimed').catch(() => {})
  await inRussian(page, 'after Timing')
})

test('the concert says every line in Russian', async ({ page }) => {
  await garden(page)
  await begin(page, 'Concert')
  for (let i = 0; i < 12; i++) {
    await run(page, 2500)
    await inRussian(page, `the concert after ${(i + 1) * 2.5} s`)
  }
  for (const target of await page.locator('#mixer button:visible:enabled').all()) {
    if (await target.isVisible() && await target.isEnabled()) await target.click()
    await run(page, 2500)
    await inRussian(page, 'after a press')
  }
})

for (const [width, height] of sizes) {
  test(`the header holds the switch at ${width}x${height}, also when paused, muted and at the piano`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await garden(page)
    const header = async (where: string) => {
      for (const language of ['en', 'ru'] as const) {
        await button(page, language).click()
        expect(await misfits(page, 'header'), `${where}, ${language}`).toEqual([])
        for (const value of ['en', 'ru'] as const) {
          const { width: wide, height: high } = (await button(page, value).boundingBox())!
          expect(Math.min(wide, high), where).toBeGreaterThanOrEqual(44)
        }
        if (height > 500) continue
        const rows = await page.locator('header').evaluate(node => [...node.querySelectorAll('h1, button')].map(part => part.getBoundingClientRect()).map(({ top, bottom }) => (top + bottom) / 2))
        expect(Math.max(...rows) - Math.min(...rows), `${where} has one row`).toBeLessThan(12)
        // A button that shows only its icon keeps its name.
        const t = language === 'en' ? en : ru
        await expect(page.locator('header').getByRole('button', { name: t.page.map, exact: true })).toBeVisible()
        await expect(page.locator('#mute')).toHaveAccessibleName(where === 'paused and muted' ? t.garden.unmute : t.garden.mute)
      }
    }
    await header('the garden')
    await page.click('#pause-toggle')
    await page.click('#mute')
    await header('paused and muted')
    await page.click('#mute')
    await page.click('#pause-toggle')
    // The sound comes back with the first chirp.
    await listen(page)
    await begin(page, 'Named notes')
    await header('at the piano')
  })
}

test('a chord chosen for a box and its list button keep their words apart in both languages', async ({ page }) => {
  await garden(page, { songbook: { mary: learned } })
  await begin(page, 'Add the chords')
  await expect(page.locator('#contents')).toBeHidden()
  await page.locator('#songs button').first().click()
  await expect(page.locator('#contents')).toHaveText(ru.page.allTunes)
  for (const step of ownChords(mary)) await page.locator(`#steps-choice [value="${step}"]`).click()
  await button(page, 'en').click()
  await expect(page.locator('#contents')).toHaveText(en.page.allTunes)
  await page.click('#check')
  // The main button does not lead to the list, so the list keeps its own button.
  await expect(page.locator('#verdict')).toHaveText('Right')
})
