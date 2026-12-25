import { scoreTaps } from './scoring'
import { beatMs, latencyChanged, type Input } from './timing'

export const beat = beatMs(80)
export const warmups = 4
export const measurements = 12
export const validations = 8
export const total = warmups + measurements + validations

export type Output = 'speakers' | 'bluetooth' | 'other'

export function estimate(offsets: readonly number[]) {
  const sorted = [...offsets].sort((a, b) => a - b)
  const half = Math.floor(sorted.length / 2)
  const median = sorted.length ? (sorted[half]! + sorted[sorted.length - 1 - half]!) / 2 : 0
  const tight = sorted.filter(offset => Math.abs(offset - median) <= 55).length
  const consistent = sorted.length >= 10 && tight >= sorted.length * .8
  return { median, tight, consistent }
}

export function measure(start: number, taps: readonly number[]) {
  const offsets = new Map<number, number>()
  const validation: number[] = []
  let ambiguous = false
  for (const tap of taps) {
    const index = Math.round((tap - start) / beat)
    if (index < warmups) continue
    const offset = tap - (start + index * beat)
    if (Math.abs(offset) === beat / 2) ambiguous = true
    if (index >= warmups + measurements) validation.push(tap)
    else {
      if (offsets.has(index)) ambiguous = true
      offsets.set(index, offset)
    }
  }
  const raw = [...offsets.values()]
  const stats = estimate(raw)
  // Without the first measured click, early taps could be late by one more beat.
  if (stats.median < 0 && !offsets.has(warmups)) ambiguous = true
  // A cluster split across the half-beat boundary has two possible alignments.
  if (Math.max(...raw) - Math.min(...raw) >= beat / 2) ambiguous = true
  const expected = Array.from({ length: validations }, (_, i) => start + (warmups + measurements + i) * beat)
  const result = scoreTaps(expected, validation, beat, stats.median)
  if (result.extras.some(hit => hit.corrected >= start + (total - .5) * beat)) ambiguous = true
  const validated = validations - result.misses.length
  return { ...stats, raw, ambiguous, validated, valid: !ambiguous && stats.consistent && validated >= 7 }
}

interface Route {
  uncertain: boolean
  previous?: number
  correction?: number
  // The output delay in ms that the browser reported during the check, 0 if it reported none.
  latency?: number
}

export interface TimingSetup {
  input: Input
  output: Output
  // One result for each input/output pair.
  routes: Record<string, Route>
}

export class Calibration {
  private routes: Map<string, Route>
  constructor(public input: Input, public output: Output,
    routes: TimingSetup['routes'] = {}, private changed: (setup: TimingSetup) => void = () => {}) {
    this.routes = new Map(Object.entries(routes))
  }

  private save() {
    this.changed({ input: this.input, output: this.output, routes: Object.fromEntries(this.routes) })
  }

  private get route() {
    const key = this.input + '/' + this.output
    let route = this.routes.get(key)
    if (!route) {
      route = { uncertain: false }
      this.routes.set(key, route)
    }
    return route
  }

  get correction() { return this.route.correction }
  get uncertain() { return this.route.uncertain }

  compareOutputs() {
    const speakers = this.routes.get(this.input + '/speakers')
    const bluetooth = this.routes.get(this.input + '/bluetooth')
    if (!speakers || !bluetooth) return ''
    if (speakers.previous !== undefined && !speakers.uncertain && bluetooth.uncertain) {
      return 'Timing was steadier on speakers. The output may make a difference.'
    }
    if (speakers.uncertain && bluetooth.uncertain) {
      return 'Timing varied on both outputs. The cause is unclear.'
    }
    return ''
  }

  change(input: Input, output: Output) {
    this.input = input
    this.output = output
    this.save()
  }

  // The output is another device now, so no input keeps its result there.
  recheck() {
    for (const [key, route] of this.routes) {
      if (key.endsWith('/' + this.output)) route.correction = undefined
    }
    this.save()
  }

  // Drops a result that was measured with another delay, and tells whether it did.
  outdated(latency: number) {
    const { route } = this
    if (route.correction === undefined || !latencyChanged(route.latency ?? 0, latency)) return false
    this.recheck()
    return true
  }

  // Playback on this output can't be trusted. This setup then needs two checks.
  suspend() {
    this.distrust()
    this.recheck()
  }

  private distrust() {
    this.route.uncertain = true
    this.route.previous = undefined
    this.route.correction = undefined
  }

  finish(start: number, taps: readonly number[], latency = 0) {
    const pass = measure(start, taps)
    const route = this.route
    if (!pass.valid) this.distrust()
    else {
      const consistent = route.previous !== undefined && Math.abs(route.previous - pass.median) <= 55
      route.uncertain = !consistent && (route.uncertain || route.previous !== undefined)
      route.correction = route.uncertain ? undefined : pass.median
      route.previous = pass.median
      route.latency = latency
    }
    this.save()
    return { ...pass, correction: route.correction }
  }
}
