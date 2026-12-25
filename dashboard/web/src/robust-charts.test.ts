import { expect, test } from 'vitest'
import { bins, ceiling, median, spread, stack, within } from './robust-charts'

test('within counts only versions with enough trades inside the limit', () => {
  const s = { reach: [0.1, 0.2, 0.25, 0.3, 0.15], pf: [1.2, 0.9, null, 2, 3], worst: [1.1, 0.8, 0, 1.5, 2], n: [100, 100, 100, 100, 29], values: [], near: 0, share: 0, money: 0, middle: null, rank: null, few: 1 }
  const got = within(s, 0.25)
  expect(got.at).toEqual([0, 1, 2])
  expect(got.share).toBeCloseTo(1 / 3)
  expect(got.money).toBeCloseTo(1 / 3)
  expect(got.middle).toBeCloseTo(1.05)
  expect(within(s, 0.05)).toEqual({ at: [], share: null, money: null, middle: null })
})

test('bins keep every value, the ends included', () => {
  expect(bins([0, 0.5, 1, 2, -1], 0, 1, 2)).toEqual([2, 3])
  expect(median([])).toBeNull()
})

test('ceiling leaves a lone far value above the graph, and keeps an ordinary spread whole', () => {
  expect(ceiling([...Array<number>(999).fill(1.2), 4])).toBe(1.2)
  expect(ceiling([1, 1.2, 1.4])).toBe(1.4)
})

test('labels are moved apart and stacked', () => {
  expect(spread([100, 103], 30, 0, 300)).toEqual([100, 130])
  expect(spread([295, 298], 30, 0, 300)).toEqual([270, 300])
  expect(stack([[0, 50], [40, 90], [100, 140]])).toEqual([0, 1, 0])
})
