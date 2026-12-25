import { expect, it } from 'vitest'
import type { Market } from './filter-core'
import { CUTS, deepest, gapped, median, samples } from './regime-core'
import { tag } from './tags'

it('draws the limits where the tags have them', () => {
  for (const [id, k] of [['vix', 'vix'], ['adx', 'adx'], ['trend', 'ma50']] as const) {
    const cuts = CUTS[k]
    expect(tag(id).groups.length).toBe(cuts.length + 1)
    for (let n = -2000; n <= 9000; n++) {
      const v = n / 100
      if (cuts.includes(v)) continue
      const m: Market = { days: [], at: () => v }
      expect(tag(id).day!(m, ''), `${id} ${v}`).toBe(cuts.filter((c) => v > c).length)
    }
  }
})
it('takes the deepest falls, each from its high until the high is back', () => {
  const e = [100, 110, 110, 90, 105, 110, 120, 115, 121, 60, 70]
  expect(deepest(e, 'depth')).toEqual([
    { from: 8, to: 10, open: true, depth: 61, pct: 1 - 60 / 121 },
    { from: 2, to: 5, open: false, depth: 20, pct: 1 - 90 / 110 },
    { from: 6, to: 8, open: false, depth: 5, pct: 1 - 115 / 120 },
  ])
  expect(deepest([1, 2, 3], 'depth')).toEqual([])
  // In percent an early small loss can outrank a later larger one.
  expect(deepest([100, 50, 100, 1000, 900], 'pct', 1)[0].from).toBe(0)
  expect(deepest([100, 50, 100, 1000, 900], 'depth', 1)[0].from).toBe(3)
})
it('leaves missing values out and never fills them', () => {
  expect(median([3, null, 1, 2])).toBe(2)
  expect(median([4, 1, 2, 3])).toBe(2.5)
  expect(median([null])).toBeNull()
  expect(samples(10, 5)).toEqual([0, 2, 4, 6, 8, 9])
  expect(samples(1800).length).toBeLessThanOrEqual(901)
  expect(gapped([1, null, 3, 4, 5], [0, 2, 4])).toEqual([1, null, 5])
})
