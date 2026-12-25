// What the Best strategy page works out from the found choices: what counts, the order, and whether older years said anything about later ones.
import { SPLITS, holds, type Figures, type Found, type Goal, type Split } from '../best-core'
import { LAST, LAST_SHORT } from '../last-day'

export const NAMES = {
  '2022': { pick: '2020–2022', judge: `2023 to ${LAST_SHORT}`, pickShort: '2020–22', judgeShort: `2023–${LAST.slice(2, 4)}` },
  '2023': { pick: '2020–2023', judge: `2024 to ${LAST_SHORT}`, pickShort: '2020–23', judgeShort: `2024–${LAST.slice(2, 4)}` },
} as const
const stretches = (x: Found, split: Split): [string, Figures][] => [[NAMES[split].pick, x.pick], [NAMES[split].judge, x.judge]]

/** The words for passing. An instant account has no evaluation: there it is earning the price back. */
export function wording(instant: boolean) {
  return instant
    ? { chance: 'Price earned back', column: 'Earned back', goal: 'Price earned back', days: 'Days to earn it back', flip: 'chance to earn the price back' }
    : { chance: 'Pass chance', column: 'Pass', goal: 'Best chance to pass', days: 'Days to pass', flip: 'pass chance' }
}

/** What keeps a choice from meeting the rule, in words. Empty: it meets the rule and no robustness check failed. */
export function misses(x: Found, fails: boolean, instant = false, split: Split = '2022'): string[] {
  const lost = stretches(x, split).filter(([, f]) => !(f.mid > 0)).map(([n]) => n), often = stretches(x, split).filter(([, f]) => !(f.buys <= 12)).map(([n]) => n)
  const out = [
    lost.length ? `no money in a usual year of ${lost.join(' and ')}` : '',
    often.length ? `more than 12 accounts a year in ${often.join(' and ')}` : '',
    !x.flip || x.judge.pass - x.flip.pass < 0.1 ? `${wording(instant).flip} less than 10 points above the coin flip` : '',
    fails ? 'fails a robustness check' : '',
  ].filter(Boolean)
  // holds() is the rule; the words above only explain it.
  return !out.length && !holds(x) ? ['does not meet the rule'] : out
}

/** The one line on how far a goal's first pick can be trusted. */
export function trust(goal: Goal, instant: boolean): string {
  if (goal === 'money') return 'Do not count on this amount: the strategy that made the most in the years picked on usually makes far less afterwards.'
  if (goal === 'safe') return 'Few losing years in the past say little about the next one, so this choice adds less than it seems.'
  return instant ? 'Usually the steadiest of the three. Earning the price back is not earning money.' : 'Usually the steadiest of the three. Passing is not earning money.'
}

/** The sizes one step below and above, from the list the search tries. */
export const neighbours = (sizes: string[], sz: string) => { const i = sizes.indexOf(sz); return i < 0 ? [] : [sizes[i - 1], sizes[i + 1]].filter((v): v is string => v !== undefined) }
/** "4 and 8 MNQ" from ["4 MNQ", "8 MNQ"]. */
export function listSizes(names: string[], word = 'and') {
  if (names.length < 2) return names.join('')
  const [a, b] = names, space = b.indexOf(' '), unit = space < 0 ? '' : b.slice(space)
  return `${unit && a.endsWith(unit) ? a.slice(0, -unit.length) : a} ${word} ${b}`
}
/** The figures next door, low to high: they are not tied to one size or the other. */
export function span(values: number[], show: (v: number) => string) {
  const [a, b] = [...values].sort((x, y) => x - y).map((v) => show(v))
  return values.length < 2 ? a : a === b ? `${a} at both` : `between ${a} and ${b}`
}

/** How many of 100 stretches of 12 months lose money, in words. */
export const of100 = (share: number) => (share > 0 && share < 0.005 ? 'under 1' : share < 1 && share > 0.995 ? 'over 99' : String(Math.round(100 * share)))

/** The figure a goal looks at; larger is better. */
export const score = (f: Figures, goal: Goal) => (goal === 'money' ? f.mid : goal === 'safe' ? -f.lost : f.pass)
/** The weakest of a choice's stretches of years for the goal. */
export const weakest = (x: Found, goal: Goal) => Math.min(...stretches(x, '2022').map(([, f]) => score(f, goal)))
/** Best first: the weakest stretch, then the judge years. */
export const order = (a: Found, b: Found, goal: Goal) => weakest(b, goal) - weakest(a, goal) || score(b.judge, goal) - score(a.judge, goal) || b.judge.mid - a.judge.mid

/** A sharp peak: a size next to the chosen one did less than 60% as well in the judge years (pass chance for that goal, money otherwise). Their figures, or null. */
export function peak(x: Found, goal: Goal): number[] | null {
  const key = goal === 'pass' ? 'pass' : 'mid', own = x.judge[key], near = x.near.map((n) => n[key])
  return own > 0 && near.length && near.some((v) => v < 0.6 * own) ? near : null
}

export type Ranked = { s: string; before: number; after: number }
/** The k best of the pick years, with where each stood among all of them then and in the judge years. */
export function ranks(list: Found[], goal: Goal, k: number): Ranked[] {
  const by = (of: 'pick' | 'judge') => [...list].sort((a, b) => score(b[of], goal) - score(a[of], goal) || b[of].mid - a[of].mid || a.s.localeCompare(b.s)).map((x) => x.s)
  const later = by('judge')
  return by('pick').slice(0, k).map((s, i) => ({ s, before: i + 1, after: later.indexOf(s) + 1 }))
}
/** Of the k best in the pick years, how many were still among the k best in the judge years, and how many chance alone would give. null: too few to say. */
export function stayed(list: Found[], goal: Goal) {
  const n = list.length, k = Math.min(10, Math.floor(n / 3))
  if (k < 3) return null
  const rows = ranks(list, goal, k)
  return { k, n, still: rows.filter((r) => r.after <= k).length, luck: (k * k) / n, rows }
}

/** Moves label heights, given from top to bottom, so that they are at least gap apart and stay between lo and hi. */
export function spread(ys: number[], gap: number, lo: number, hi: number): number[] {
  const out: number[] = []
  for (const y of ys) out.push(Math.max(y, out.length ? out[out.length - 1] + gap : lo))
  for (let i = out.length - 1; i >= 0; i--) out[i] = Math.min(out[i], i === out.length - 1 ? hi : out[i + 1] - gap)
  return out
}

/** The period of a strategy that lies in the judge years and covers the most of them. With the '2023' split it is J, 2024 to the log's last day, which can run past the judge years. */
export function judgePeriod<P extends { id: string; from?: string; to?: string }>(periods: P[], split: Split = '2022'): P | undefined {
  const [a, z] = SPLITS[split].judge, days = (p: P) => Date.parse(p.to!) - Date.parse(p.from!)
  const inside = periods.filter((p) => p.from && p.to && p.from >= a && p.to <= z).sort((x, y) => days(y) - days(x))[0]
  return (split === '2023' ? periods.find((p) => p.id === 'J') : undefined) ?? inside
}
