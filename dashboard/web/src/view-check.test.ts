import { expect, test } from 'vitest'
import { arrived } from './view-check'

const d = (s: string) => Date.parse(s) / 1e3
test('a view that snapped to candles counts, one clamped to the end of the loaded candles does not', () => {
  const [a, b] = [d('2023-04-29'), d('2023-05-06')]
  expect(arrived({ from: d('2023-05-01T13:30Z'), to: d('2023-05-05T19:30Z') }, a, b)).toBe(true)
  expect(arrived({ from: d('2023-12-19'), to: d('2023-12-27') }, a, b)).toBe(false)
  // Only the later half had arrived, or far too much is in view.
  expect(arrived({ from: d('2023-04-01'), to: d('2023-06-01') }, a, b)).toBe(false)
  expect(arrived({ from: d('2023-01-01'), to: d('2023-03-01') }, d('2023-01-01'), d('2023-06-01'))).toBe(false)
  expect(arrived(null, a, b)).toBe(false)
})
