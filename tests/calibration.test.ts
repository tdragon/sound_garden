import { describe, expect, it } from 'vitest'
import { Calibration, estimate, measure } from '../src/calibration'
import { said } from './lesson'

function pass(delay: number, measured = 12, validation = 8) {
  return Array.from({ length: 24 }, (_, i) => i)
    .filter(i => i < measured + 4 || (i >= 16 && i < 16 + validation))
    .map(i => 1000 + i * 750 + (i < 4 ? -200 : delay))
}

describe('calibration', () => {
  it('ignores four warmups, measures twelve signed offsets and checks eight clicks', () => {
    expect(measure(1000, pass(-100))).toMatchObject({
      raw: Array(12).fill(-100), median: -100, validated: 8, valid: true,
    })
    expect(estimate([100,120,140,220]).median).toBe(130)
  })

  it('requires ten usable offsets, 80% within 55 ms and seven validation hits', () => {
    expect(measure(1000, pass(140,10,7)).valid).toBe(true)
    expect(measure(1000, pass(140,9)).valid).toBe(false)
    expect(measure(1000, pass(140,12,6)).valid).toBe(false)
    const taps = pass(140,10,7)
    taps[4]! += 100
    taps[5]! -= 100
    taps[6]! -= 55
    taps[14]! += 112.5
    expect(measure(1000,taps).valid).toBe(true)
    taps[6]!--
    expect(measure(1000,taps).valid).toBe(false)
  })

  it('rejects ambiguous midpoints, split alignment and duplicate candidates', () => {
    expect(measure(1000,pass(375)).ambiguous).toBe(true)
    expect(measure(1000,pass(400)).ambiguous).toBe(true)
    const taps = pass(320)
    taps[6]! -= 640
    expect(measure(1000,taps).ambiguous).toBe(true)
    expect(measure(1000,[...pass(50),4050]).ambiguous).toBe(true)
  })

  it('rejects a shifted pass even when the last validation tap is missing', () => {
    const cal = new Calibration('pointer', 'bluetooth')
    const shifted = cal.finish(1000, pass(400, 12, 7))
    expect(shifted).toMatchObject({ ambiguous: true, valid: false, correction: undefined })
    expect(cal.uncertain).toBe(true)
    expect(cal.finish(1000, pass(140)).correction).toBeUndefined()
    expect(cal.finish(1000, pass(150)).correction).toBe(150)
    const early = pass(-100)
    early.splice(6, 2)
    expect(measure(1000, early)).toMatchObject({ valid: true, median: -100 })
  })

  it('requires two validated passes after uncertainty and uses only the latest raw median', () => {
    const cal = new Calibration('keyboard','bluetooth')
    const finish = (delay: number, hits = 8) => cal.finish(1000, pass(delay,12,hits)).correction
    expect(finish(140,6)).toBeUndefined()
    expect(finish(140)).toBeUndefined()
    expect(finish(150)).toBe(150)
    expect(finish(206)).toBeUndefined()
    expect(finish(151)).toBe(151)
    cal.suspend()
    expect(finish(100)).toBeUndefined()
    expect(finish(105,6)).toBeUndefined()
    expect(finish(110)).toBeUndefined()
    cal.change('pointer','bluetooth')
    expect(finish(-30)).toBe(-30)
    cal.change('keyboard','speakers')
    expect(cal.correction).toBeUndefined()
    expect(finish(10)).toBe(10)
    expect(said(cal.compareOutputs())).toContain('steadier on speakers')
    cal.suspend()
    expect(said(cal.compareOutputs())).toContain('cause is unclear')
    cal.change('keyboard','bluetooth')
    expect(cal.correction).toBeUndefined()
    expect(finish(180)).toBeUndefined()
    expect(finish(181)).toBe(181)
  })
})
