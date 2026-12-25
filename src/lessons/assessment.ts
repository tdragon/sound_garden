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

const several = (n: number, unit = 'round') => `${n} ${unit}${n === 1 ? '' : 's'}`
const rightOf = (right: number, unit?: 'note') => unit ? `${right} right ${right === 1 ? unit : unit + 's'}` : `${right} right`

export function countText({ size, required, right, needed, left, last, mastered, unit }: Count) {
  if (mastered) return `Mastered: at least ${required} of ${size}${unit ? ` ${unit}s` : ''} right in one set.`
  const before = last === undefined ? '' : `That set ended with ${rightOf(last, unit)}, ${required} needed. New set: `
  const so = `${before}${rightOf(right, unit)} so far. ${needed || 'No'} more needed, ${several(left, unit)} left`
  return needed <= left ? `${so} in this set.` :
    `${so}: this set can no longer reach its goal. A new set starts after ${left === 1 ? 'that' : 'those'} ${unit ?? 'round'}${left === 1 ? '' : 's'}.`
}

export function cardText({ size, required, right, needed, left, mastered, unit }: Count) {
  if (mastered) return 'Mastered'
  return `${rightOf(right, unit)} in this set, ${required} of ${size} needed` +
    (needed <= left ? '' : `. Too few ${unit ?? 'round'}s left: a new set starts after ${several(left, unit)}`)
}

export const reviewNote = "Review: this does not change the level's count."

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
    return (this.independent ? '' : 'Practice: this round does not count. ') + countText(this.count)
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
