// The ready numbers of all strategies (design/strategies/*.js, made by tools/update.py) and the years they are compared on.
import { useState } from 'react'
import { once, useAsync } from './api'
import { FIRST, LAST } from './last-day'
import { useApp, type Period, type Plan, type PlanRules, type StrategyInfo } from './app'

/** n: 2023 to the last day, m: 2020–2022, o: before 2020, t: all of them; e: 2020–2023 to pick on and r: 2024 to the last day to judge on. */
export type Win = 'n' | 'm' | 'o' | 't' | 'e' | 'r'
/** One strategy in one stretch of years, with one full contract. sz, pass and coin belong to the Topstep evaluation; v to a Vest account. */
export type Result = { n: number; net: number; pf: number | null; dd: number; yr: number; t: number; sh: number; sz: number; pass: number; coin: number; cal: number; v: [number, number, number]; days: number; tries: number; to?: string; from?: string }
export type Row = { id: string; name: string; prop: boolean; tried: number; q: Record<Win, Result | null>; band: number[][]; eq: number[] }
export type Compare = { made: string; win: Record<Win, [string, string, string]>; rows: Row[]; cor: Record<Win, number[][]>; luck: Record<Win, { adj: number[]; q50: number; q95: number }>; ns: number[] }

/** A data file in design/. It only sets one variable, which comes back. */
export const oldFile = <T,>(file: string, name: string, key = file) =>
  once(`old|${key}`, async () => {
    const r = await fetch(`/old/design/${file}`)
    if (!r.ok) throw new Error(`The file design/${file} is missing.`)
    return new Function(`${await r.text()}\nreturn ${name}`)() as T
  })
export const useCompare = () => useAsync('compare', () => oldFile<Compare>('strategies/compare.js', 'COMPARE'))

export const WINS: Win[] = ['r', 'e', 'n', 'm', 'o', 't']
/** The stretches that share no day with this one. */
export const REST: Record<Win, Win[]> = { n: ['o', 'm'], m: ['o', 'n'], o: ['m', 'n'], t: ['o', 'm', 'n'], e: ['o', 'r'], r: ['o', 'e'] }
/** Stage plan leaves 2010–2019 out everywhere: prop firms were hardly around then. Its longest stretch, t, starts in 2020. */
export const STAGE_WINS: Win[] = ['r', 'e', 'n', 'm', 't']
export const STAGE_REST: Record<Win, Win[]> = { n: ['m'], m: ['n'], o: [], t: ['m', 'n'], e: ['r'], r: ['e'] }
export const stageData = (c: Compare): Compare => ({ ...c, win: { ...c.win, t: [c.win.e[0], c.win.r[1], `2020–${c.win.r[2].split('–')[1]}`] } })
const SPAN: Record<Win, [string, string]> = { r: ['2024-01-01', LAST], e: ['2020-01-01', '2023-12-31'], n: ['2023-01-01', LAST], m: ['2020-01-01', '2022-12-31'], o: [FIRST, '2019-12-31'], t: [FIRST, LAST] }
const time = (d: string) => Date.parse(d)
/** The stretch that has the most in common with a strategy's own period. */
export function nearest(p: Period): Win {
  if (p.all) return 't'
  const a = time(p.from ?? SPAN.t[0]), b = time(p.to ?? SPAN.t[1])
  const fit = (w: Win) => {
    const [c, d] = SPAN[w].map(time), both = Math.max(0, Math.min(b, d) - Math.max(a, c))
    return both / (b - a + d - c - both)
  }
  return WINS.reduce((x, w) => (fit(w) > fit(x) ? w : x))
}
export const sameYears = (p: Period, w: Win) => (p.all ? w === 't' : p.to === SPAN[w][1] && (p.from ?? '').slice(0, 4) === SPAN[w][0].slice(0, 4))

let picked: { w: Win; s: string; per: string } | null = null
/** The years these pages show: those nearest to the period in the sidebar, until others are picked here. A new period in the sidebar counts again. */
export function useWindow(only: Win[] = WINS): [Win, (w: Win) => void] {
  const { set, period } = useApp()
  const [, redraw] = useState(0)
  if (picked && picked.per !== set.per) picked = null
  if (picked) picked = { w: picked.w, s: set.s, per: set.per }
  const w = picked?.w ?? nearest(period)
  // Years from before 2020 in the sidebar: the stretch to pick on, where a page does not offer them.
  return [only.includes(w) ? w : 'e', (w) => { picked = { w, s: set.s, per: set.per }; redraw((n) => n + 1) }]
}

/** What stops a strategy on a plan, counted in its log. Empty: nothing found. */
export const blocked = (info: StrategyInfo | undefined, plan: Plan) => (info ? (plan.flat ? info.facts.prop : info.facts.noClock) : [])
export const correlation = (c: Compare, w: Win, i: number, j: number) => (i === j ? 100 : c.cor[w][Math.max(i, j)][Math.min(i, j)])
export const strength = (v: number) => (v >= 90 ? 'almost the same' : v >= 70 ? 'strong' : v >= 40 ? 'medium' : v >= 20 ? 'weak' : v > -20 ? 'almost none' : 'opposite')
export const chance = (p: number) => (p < 0.001 ? '<0.1%' : p < 0.1 ? `${(p * 100).toFixed(1)}%` : `${Math.round(p * 100)}%`)
/** Dollars that keep their cents on the smallest accounts. */
export const cash = (v: number | null | undefined, sign = false) => {
  if (v == null || !Number.isFinite(v)) return '—'
  const a = Math.abs(v), text = a < 20 && Math.round(a * 100) % 100 ? a.toFixed(2) : Math.round(a).toLocaleString('en-US')
  return `${v < 0 && a >= 0.005 ? '−' : sign && v > 0 ? '+' : ''}$${text}`
}
/** The ready-made numbers (compare.js, plans.js) exist for Topstep 50K and Vest only. */
export const READY = 'ts50', isReady = (plan: Plan) => plan.id === READY || !!plan.inst
/** Whether a plan lets you choose between two kinds of payout. */
export const twoPays = (plan: Plan) => (plan.rules ? Object.keys(plan.rules).some((k) => k[1] === 'c') : !plan.inst)
export const priceText = (r: PlanRules) => (r.price === null ? 'price unknown' : `${cash(r.price)}${r.monthly ? ' a month' : ' once'}`) + (r.act ? `, ${cash(r.act)} activation` : '')
