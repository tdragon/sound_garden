import { describe, expect, it } from 'vitest'
import { Calibration, type TimingSetup } from '../src/calibration'
import { Store } from '../src/progress'

const pass = (delay: number) => Array.from({ length: 24 }, (_, i) => 1000 + i * 750 + delay)

describe('timing setup', () => {
  it('keeps one result for each pair of input and output', () => {
    const cal = new Calibration('pointer', 'speakers')
    cal.finish(1000, pass(20))
    cal.change('keyboard', 'speakers')
    expect(cal.correction).toBeUndefined()
    cal.finish(1000, pass(60))
    cal.change('pointer', 'speakers')
    expect(cal.correction).toBe(20)
    cal.change('pointer', 'bluetooth')
    expect(cal.correction).toBeUndefined()
    cal.change('keyboard', 'speakers')
    expect(cal.correction).toBe(60)
  })

  // Both inputs on speakers and touch on Bluetooth are set up. Touch on speakers is chosen.
  function ready() {
    const cal = new Calibration('pointer', 'bluetooth')
    cal.finish(1000, pass(150), 150)
    cal.change('keyboard', 'speakers')
    cal.finish(1000, pass(60), 20)
    cal.change('pointer', 'speakers')
    cal.finish(1000, pass(20), 20)
    return cal
  }
  const corrections = (cal: Calibration) => ([['pointer', 'speakers'], ['keyboard', 'speakers'], ['pointer', 'bluetooth']] as const).map(([input, output]) => {
    cal.change(input, output)
    return cal.correction
  })

  it('a device change drops the results of its output for both inputs and brings none back', () => {
    const cal = ready()
    cal.recheck()
    expect(cal.correction).toBeUndefined()
    expect(corrections(cal)).toEqual([undefined, undefined, 150])
    cal.change('pointer', 'speakers')
    expect(cal.finish(1000, pass(30)).correction).toBe(30)
  })

  it('a stall drops the results of its output and asks for two checks', () => {
    const cal = ready()
    cal.suspend()
    expect(corrections(cal)).toEqual([undefined, undefined, 150])
    cal.change('pointer', 'speakers')
    expect(cal.finish(1000, pass(20)).correction).toBeUndefined()
    expect(cal.finish(1000, pass(20)).correction).toBe(20)
  })

  it('a failed check drops only its own setup', () => {
    const cal = ready()
    cal.finish(1000, [])
    expect(corrections(cal)).toEqual([undefined, 60, 150])
  })

  it('another reported delay drops the result for good, an unknown one does not', () => {
    const cal = ready()
    expect([0, 20, 75].map(latency => cal.outdated(latency))).toEqual([false, false, false])
    expect(cal.outdated(76)).toBe(true)
    expect(cal.outdated(20)).toBe(false)
    expect(corrections(cal)).toEqual([undefined, undefined, 150])
  })

  it('the store returns results, dropped results and the chosen pair on the next visit', () => {
    const items = new Map<string, string>()
    const store = () => new Store(() => ({
      getItem: name => items.get(name) ?? null, setItem: (name, value) => { items.set(name, value) },
    }))
    const load = () => {
      const place = store()
      const { input, output, routes }: TimingSetup = place.get('timing') ?? { input: 'pointer', output: 'speakers', routes: {} }
      return new Calibration(input, output, routes, value => place.set('timing', value))
    }
    const first = load()
    first.finish(1000, pass(20))
    first.change('keyboard', 'bluetooth')
    first.finish(1000, pass(150))
    const second = load()
    expect([second.input, second.output, second.correction]).toEqual(['keyboard', 'bluetooth', 150])
    second.suspend()
    const third = load()
    expect([third.uncertain, third.correction]).toEqual([true, undefined])
    third.change('pointer', 'speakers')
    expect(third.correction).toBe(20)
  })
})
