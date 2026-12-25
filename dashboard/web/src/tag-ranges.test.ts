import { describe, expect, it } from 'vitest'
import { place, row, scale } from './tag-ranges'

const x = (n: number, m: number, half: number) => ({ n, m, lo: m - half, hi: m + half, t: 0 })
describe('average trade by kind of market', () => {
  it('colours only a range wholly on one side of zero', () => {
    expect(row('a', x(50, 40, 10), 20).side).toBe('up')
    expect(row('a', x(50, -40, 10), 20).side).toBe('down')
    expect(row('a', x(50, 5, 10), 20).side).toBeNull()
  })
  it('marks a range wholly away from the overall average', () => {
    expect(row('a', x(50, 40, 10), 20).away).toBe(true)
    expect(row('a', x(50, 5, 10), 20).away).toBe(true)
    expect(row('a', x(50, 25, 10), 20).away).toBe(false)
  })
  it('claims nothing under 30 trades, or with none', () => {
    expect(row('a', x(29, 400, 10), 20)).toMatchObject({ side: null, away: false })
    expect(row('a', undefined, 20)).toMatchObject({ n: 0, side: null, away: false })
    expect(row('a', null, 20).n).toBe(0)
  })
  it('takes the scale from the groups with 30 or more trades', () => {
    const { domain } = scale([row('a', x(30, 50, 40), 20), row('b', x(5, 5000, 3000), 20)], 20)
    expect(domain[0]).toBeLessThanOrEqual(0)
    expect(domain[1]).toBeGreaterThanOrEqual(90)
    expect(domain[1]).toBeLessThan(200)
  })
  it('falls back to the averages when no group has enough', () => {
    expect(scale([row('a', x(5, -300, 900), 20)], 20).domain[0]).toBeLessThanOrEqual(-300)
  })
  it('says when a value is off the scale', () => {
    expect(place(50, [0, 100])).toEqual({ at: 50, off: 0 })
    expect(place(-5, [0, 100])).toEqual({ at: 0, off: -1 })
    expect(place(500, [0, 100])).toEqual({ at: 100, off: 1 })
  })
})
