// Regime history: the worst falls of the profit line and the market readings during them.

/** The limits of tags.ts (regime.test.ts holds the two together). ADX 25 and trend 0 belong to the group below. */
export const CUTS = { vix: [15, 20, 30], adx: [20, 25], ma50: [0] }

/** from: the last day at the high before the fall. to: the day the high is reached again, or the last day. */
export type Stretch = { from: number; to: number; open: boolean; depth: number; pct: number }

/** The deepest falls from a high. Each runs until the high is back, so no two overlap. by: ranked in dollars or in percent of the high. */
export function deepest(equity: readonly number[], by: 'depth' | 'pct', most = 3): Stretch[] {
  const all: Stretch[] = []
  let peak = equity[0], at = 0, now: Stretch | null = null
  equity.forEach((v, i) => {
    if (v >= peak) {
      if (now) { all.push({ ...now, to: i, open: false }); now = null }
      peak = v; at = i
    } else {
      now ??= { from: at, to: i, open: true, depth: 0, pct: 0 }
      now.to = i; now.depth = Math.max(now.depth, peak - v); now.pct = Math.max(now.pct, 1 - v / peak)
    }
  })
  if (now) all.push(now)
  return all.sort((a, b) => b[by] - a[by]).slice(0, most)
}

/** The middle of the known values; null when none is. */
export function median(values: readonly (number | null)[]): number | null {
  const v = values.filter((x): x is number => x !== null).sort((a, b) => a - b), h = v.length >> 1
  return !v.length ? null : v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2
}

/** The days to draw: every step-th and the last, about `most` in all. */
export function samples(n: number, most = 900): number[] {
  const step = Math.ceil(n / most) || 1
  return Array.from({ length: n }, (_, i) => i).filter((i) => i % step === 0 || i === n - 1)
}
/** The value at each drawn day. A missing day since the one drawn before leaves a gap, so no line runs across it. */
export const gapped = (values: readonly (number | null)[], at: readonly number[]) => at.map((i, k) => (values.slice(k ? at[k - 1] + 1 : 0, i + 1).includes(null) ? null : values[i]))
