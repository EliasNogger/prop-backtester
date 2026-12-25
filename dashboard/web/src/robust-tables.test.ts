import { describe, expect, it } from 'vitest'
import type { BoardRow } from './robust'
import { asGood, families, keyNumber, lostNote, outOf100, passes, runLine } from './robust-tables'

const holds = { settings: 'holds', shuffle: 'holds', noise: 'holds', late: 'holds', regime: 'holds', walk: 'holds' } as const
const row = (part: Partial<BoardRow>): BoardRow => ({ id: 'a', logonly: false, verdicts: holds, pf: 1.2, equal: 1, share: 1, middle: 1, chance: 1 / 1001, shuffled: 1000, kept: 0.9, money: 1, late: 1.2, slip: 1.1, worst: 1.05, walk: 100, fixed: 100, pick: 0.5, ...part })

describe('robust tables', () => {
  it('filters on all six checks', () => {
    expect(passes(row({}), 'holds')).toBe(true)
    expect(passes(row({ verdicts: { regime: 'holds' } }), 'holds')).toBe(false)
    expect(passes(row({ verdicts: { ...holds, late: 'fails' } }), 'fails')).toBe(true)
    expect(passes(undefined, 'fails')).toBe(false)
  })
  it('sorts inside each family, unchecked last', () => {
    const list = [{ id: 'x', group: 'g' }, { id: 'a', group: 'g' }, { id: 'b', group: 'g' }]
    const rows = new Map([['a', row({ pf: 1.1 })], ['b', row({ pf: 1.3 })]])
    expect(families(['g', 'h'], list, rows, 'all').map((f) => f.list.map((s) => s.id))).toEqual([['b', 'a', 'x']])
  })
  it('says when the strategy itself lost in some years', () => {
    const bad = { ...holds, settings: 'fails' } as const
    expect(lostNote('settings', row({ verdicts: bad, lost: ['2010 to 2015'] }))!.short).toBe('lost in 2010–2015')
    expect(lostNote('settings', row({ verdicts: bad }))).toBeNull()
    expect(lostNote('settings', row({ lost: ['2010 to 2015'] }))).toBeNull()
  })
  it('words the numbers', () => {
    expect(asGood(1 / 1001, 1000)).toBe('0')
    expect(asGood(124 / 1001, 1000)).toBe('12')
    expect(asGood(15 / 1001, 1000)).toBe('1.4')
    expect(keyNumber('late', row({}))!.value).toBe('1.10')
    expect(keyNumber('noise', row({ kept: null }))).toBeNull()
    expect(outOf100(0.999)).toBe('more than 99 of 100')
    expect(runLine({ state: 'stopped', done: 0, total: 0, errors: 0 }).text).toBe('Paused.')
  })
})
