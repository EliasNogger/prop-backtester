// The switches of accounts that are sold in versions.
import { expect, it } from 'vitest'
import { nearest, versionsOf, type Plan } from './app'
import plans from './plans.test.json'

const all = plans as unknown as Plan[], sold = all.filter((p) => p.opts)
it('every version is one combination of switches, and can be reached', () => {
  expect(sold.length).toBe(144)
  for (const p of sold) {
    const v = versionsOf(all, p)
    expect(v.filter((q) => JSON.stringify(q.opts) === JSON.stringify(p.opts))).toEqual([p])
    expect(nearest(v, p.opts)).toBe(p)
    // A switch always does what it says, and leaves the others alone where the firm sells that.
    for (const k of Object.keys(p.opts!)) for (const x of new Set(v.map((q) => q.opts![k]))) {
      const want = { ...p.opts!, [k]: x }, got = nearest(v, want, k)
      expect(got.opts![k]).toBe(x)
      if (v.some((q) => JSON.stringify(q.opts) === JSON.stringify(want))) expect(got.opts).toEqual(want)
    }
  }
})
it('a combination that is not sold falls back to 40% consistency', () => {
  const p = all.find((q) => q.id === 'lucid-daily-50k-intraday-intraday-no-dll-c50')!
  expect(nearest(versionsOf(all, p), { ...p.opts, Drawdown: 'end of day' }, 'Drawdown').id).toBe('lucid-daily-50k-eod-eod-no-dll')
})
