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

export class Assessment {
  private used: Set<string>
  private trials: Trial[]
  private current?: { id: string, independent: boolean }

  constructor(readonly size: number, readonly required: number, progress?: Progress) {
    this.trials = progress?.trials.map(t => ({ ...t })) ?? []
    this.used = new Set([...progress?.used ?? [], ...this.trials.map(t => t.id)])
  }

  begin(id: string) {
    this.current = { id, independent: !this.used.has(id) }
    this.used.add(id)
  }

  // An example heard in a review is never new to this set.
  use(id: string) { this.used.add(id) }

  help() {
    if (this.current) this.current.independent = false
  }

  finish(correct: boolean, guided = false) {
    if (!this.current) throw new Error('No active trial')
    const { id, independent } = this.current
    this.current = undefined
    const trial = { id, correct, guided, independent: independent && !guided }
    this.trials.push(trial)
    return { ...trial }
  }

  get remaining() {
    const count = this.trials.filter(t => t.independent).length
    return this.size - count % this.size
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
