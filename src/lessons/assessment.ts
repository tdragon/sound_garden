import { sentences, type Line } from '../language'

export interface Trial {
  id: string
  correct: boolean
  independent: boolean
  guided: boolean
}

export interface Progress {
  used: string[]
  trials: Trial[]
}

// Where the open set of a level stands. A set always has its full number of rounds.
export interface Count {
  size: number
  required: number
  right: number
  needed: number
  left: number
  // Right answers of the set that ended with the latest counted round.
  last?: number
  mastered: boolean
  // A round of Named notes holds two notes, and each one counts.
  unit?: 'note'
}

export const countText = (count: Count): Line => t => t.count.text(count)
export const cardText = (count: Count): Line => t => t.count.card(count)
export const reviewNote: Line = t => t.common.review

export class Assessment {
  private used: Set<string>
  private trials: Trial[]
  private current?: { id: string, independent: boolean }
  private independent = true

  constructor(readonly size: number, readonly required: number, progress?: Progress, private unit?: 'note') {
    this.trials = progress?.trials.map(t => ({ ...t })) ?? []
    this.used = new Set([...progress?.used ?? [], ...this.trials.map(t => t.id)])
  }

  begin(id: string) {
    this.current = { id, independent: !this.used.has(id) }
    this.independent = this.current.independent
    this.used.add(id)
  }

  // An example heard in a review or answered without a score is never new to this set.
  use(id: string) { this.used.add(id) }

  // A practice example counts as used only from its answer.
  practise(id: string) { this.current = { id, independent: false } }

  help() {
    if (this.current) this.current.independent = this.independent = false
  }

  // A round of Named notes ends with one answer for each of its notes.
  finish(correct: boolean | readonly boolean[], guided = false) {
    if (!this.current) throw new Error('No active trial')
    const { id, independent } = this.current
    this.current = undefined
    this.used.add(id)
    const answers = typeof correct === 'boolean' ? [correct] : correct
    const trials = answers.map(correct => ({ id, correct, guided, independent: independent && !guided }))
    this.trials.push(...trials)
    this.independent = trials[0]!.independent
    return { ...trials[0]! }
  }

  get remaining() { return this.count.left }

  // The counted answers of the open set.
  get open() {
    const scored = this.trials.filter(t => t.independent)
    return scored.slice(scored.length - scored.length % this.size)
  }

  get count(): Count {
    const { size, required, mastered, unit } = this
    const scored = this.trials.filter(t => t.independent)
    const done = scored.length % size
    const correct = (from: number) => scored.slice(from).filter(t => t.correct).length
    const right = correct(scored.length - done)
    return {
      size, required, right, mastered, needed: Math.max(0, required - right), left: size - done,
      last: !done && scored.length ? correct(scored.length - size) : undefined,
      ...unit && { unit },
    }
  }

  // The count line of a result, for the latest round.
  get summary() {
    return sentences(!this.independent && (t => t.common.practice), countText(this.count))
  }

  get mastered() {
    const scored = this.trials.filter(t => t.independent)
    for (let end = this.size; end <= scored.length; end += this.size) {
      if (scored.slice(end - this.size, end).filter(t => t.correct).length >= this.required) return true
    }
    return false
  }

  snapshot(): Progress {
    return { used: [...this.used], trials: this.trials.map(t => ({ ...t })) }
  }
}
