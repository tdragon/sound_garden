import { en, type Texts } from './texts/en'
import { ru } from './texts/ru'

export type { Texts }
export type Language = 'ru' | 'en'
// A text that is not yet in a language. Lessons hand these over, and the garden says them again when
// the language changes.
export type Line = (t: Texts) => string

export const catalogs: Record<Language, Texts> = { ru, en }
let current: Language = 'ru'
export const texts = () => catalogs[current]
export const language = () => current
export const say = (line: Line) => line(texts())

export function sentences(...lines: (Line | undefined | false)[]): Line {
  return t => lines.flatMap(line => line ? [line(t)] : []).join(' ')
}

// 'page.listen' and 'guide.map' are paths into the catalog.
export const textAt = (t: Texts, path: string) =>
  path.split('.').reduce<unknown>((part, key) => (part as Record<string, unknown>)[key], t) as string

// Puts a text beside the icon, key or box that an element also holds.
export function write(element: Element, text: string) {
  const last = element.lastChild
  if (!(last instanceof Text)) return element.append(text)
  const space = last.previousSibling && last.data.startsWith(' ') ? ' ' : ''
  if (last.data !== space + text) last.data = space + text
}

// Turns the page itself. The rest of the texts are drawn by the modules that hold them.
export function speak(language: Language) {
  current = language
  const t = texts()
  document.documentElement.lang = language
  document.title = t.title
  for (const element of document.querySelectorAll<HTMLElement>('[data-text]')) write(element, textAt(t, element.dataset.text!))
  for (const element of document.querySelectorAll<HTMLElement>('[data-label]')) element.setAttribute('aria-label', textAt(t, element.dataset.label!))
  document.querySelector('#shortcuts')!.replaceChildren(...Object.values(t.shortcuts).flatMap(([keys, what]) => {
    const [term, told] = [document.createElement('dt'), document.createElement('dd')]
    term.textContent = keys
    told.textContent = what
    return [term, told]
  }))
}
