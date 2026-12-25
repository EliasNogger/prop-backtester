// "Does it hold up?": the settings in use in every separate period of a strategy, against the same without the switches.
import type { Period, Settings, StrategyInfo } from './app'
import { basePeriods, span } from './filter-core'

/** Settings that say what is tested. Every other setting that is not '0' is a switch the plain version turns off, so a new switch is picked up by itself. */
const FIXED = new Set(['acc', 's', 'plan', 'per', 'sz', 'risk', 'slip', 'pay', 'fee', 'keep', 'deal', 'news'])
export const switchesOn = (set: Settings) => (Object.keys(set) as (keyof Settings)[]).filter((k) => !FIXED.has(k) && set[k] !== '0' && set[k] !== '')
export const plainOf = (set: Settings): Settings => ({ ...set, ...Object.fromEntries(switchesOn(set).map((k) => [k, '0'])) })

/** Periods that share no trades: not all years, not combined ranges, and none that holds another. */
export function separatePeriods(info: StrategyInfo): Period[] {
  const list = basePeriods(info), holds = (a: Period, b: Period) => {
    const [a0, a1] = span(info, a), [b0, b1] = span(info, b)
    return a0 <= b0 && a1 >= b1
  }
  return list.filter((p, i) => !list.some((q, j) => i !== j && holds(p, q) && (!holds(q, p) || j < i)))
}

// The verdict rule. Written before any result of this panel was seen. Do not loosen it after seeing results.
// A period counts only when it covers a year or more, has 100 start days or more, under 5% of its trades on estimated prices,
// and under a quarter of the accounts still open at its end. A difference counts only from 10 points of pass chance:
// neighbouring start days share most of their trades, so smaller ones are noise. Days to pass do not enter the verdict.
export const RULE = { days: 100, span: 365, est: 0.05, open: 0.25, points: 10 }

export type Side = { pass: number; flip: number; open: number; days: number }
/** n start days; now: the settings in use, plain: without the switches. null: too few start days to work anything out. */
export type Result = { n: number; est: number; now: Side | null; plain: Side | null }
export const spanDays = (info: StrategyInfo, p: Period) => { const [a, z] = span(info, p); return (Date.parse(z) - Date.parse(a)) / 864e5 + 1 }
/** Why a period does not count; empty when it does. */
export function doubts(days: number, r: Result): string[] {
  return [
    !r.now || !r.plain || r.n < RULE.days ? 'too few start days' : '',
    days < RULE.span ? 'under a year' : '',
    r.est >= RULE.est ? 'partly estimated' : '',
    Math.max(r.now?.open ?? 0, r.plain?.open ?? 0) >= RULE.open ? 'many accounts still open' : '',
  ].filter(Boolean)
}
/** 1 better, -1 worse, 0 no more than noise. */
export const side = (a: number, b: number): 1 | 0 | -1 => {
  const d = Math.round((a - b) * 1000) / 10
  return d >= RULE.points ? 1 : d <= -RULE.points ? -1 : 0
}

const of = (k: number, n: number) => (k === n ? (n === 2 ? 'both periods' : `all ${n} periods`) : `${k} of ${n} periods`)
/** counted: the results of the periods that count. what: the switches in words, '' when none is on. chance: "pass chance". */
export function verdict(counted: Result[], what: string, chance: string, several = false): string {
  const n = counted.length, does = (verb: string) => (several ? verb : `${verb}s`), What = what && what[0].toUpperCase() + what.slice(1)
  if (!n) return 'No period is long and complete enough to judge this.'
  const sides = counted.map((r) => (what ? side(r.now!.pass, r.plain!.pass) : side(r.now!.pass, r.now!.flip)))
  const up = sides.filter((v) => v > 0).length, down = sides.filter((v) => v < 0).length
  const only = n === 1 ? ' Only one period can be judged, so nothing confirms it.' : ''
  if (!what) {
    const lead = `The ${chance}`, gap = `${RULE.points} points or more`
    if (n === 1) return `${lead} is ${up ? `${gap} above` : down ? `${gap} below` : `within ${RULE.points} points of`} the coin flip.${only}`
    if (up === n) return `${lead} beats the coin flip by ${gap} in ${of(n, n)}.`
    if (down === n) return `${lead} is ${gap} below the coin flip in ${of(n, n)}.`
    if (!up && !down) return `${lead} stays within ${RULE.points} points of the coin flip in ${of(n, n)}.`
    if (!up) return `${lead} is ${gap} below the coin flip in ${of(down, n)} and beats it by that much in none.`
    return `${lead} beats the coin flip by ${gap} in only ${of(up, n)}${down ? ` and is that far below it in ${down}` : ''}.`
  }
  if (!up && !down) return `${What} ${does('change')} the ${chance} by less than ${RULE.points} points in ${n === 1 ? 'the one period that can be judged' : of(n, n)}, which is no more than noise.`
  if (n === 1) return `${What} ${does(up ? 'help' : 'hurt')} in the one period that can be judged, so nothing confirms it.`
  if (up === n || down === n) return `${What} ${does(up ? 'help' : 'hurt')} in ${of(n, n)}.`
  if (up && down) return `${What} ${does('help')} in ${of(up, n)} and ${does('hurt')} in ${down}, so it depends on the years.`
  if (down) return `${What} ${does('hurt')} in ${of(down, n)} and ${does('help')} in none.`
  return `${What} ${does('help')} in ${of(up, n)}${up * 2 <= n ? ', so it may be luck' : ', not in all'}.`
}
