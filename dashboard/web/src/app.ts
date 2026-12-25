// The settings every page follows, and what the server knows about the strategies.
import { createContext, useContext } from 'react'
import type { BacktestResponse } from './types'

export type Period = { id: string; name: string; from?: string; to?: string; begin?: string; all?: boolean; combo?: boolean; sizes?: number[] }
export type Facts = { trades: number; hasStop: boolean; trails: boolean; hasMae: boolean; hasMfe: boolean; held: number; nights: number; atNight: number; over: number; hedged: number; unreadable: number; joint: boolean; est: number; beyond: number; prop: string[]; noClock: string[] }
export type StrategyInfo = {
  id: string; name: string; group: string; noprop: boolean; pair: string[] | null
  inst: { code: string; micro: string; point: number; tick: number }; cost: { fee: number; ticks: number; limit: string | null }
  periods: Period[]; start: string; size: string; sizes: Record<string, number[]>; unseen: string | null; example?: boolean; tried: number
  first: string; last: string; end: string; notes: [string, string][]; unit: { pt: number; tick: number; up: number; cost: number; slip: number }; facts: Facts
}
/** A prop plan, as in design/funded.js. inst: an instant account (Vest); trail: the floor follows the best end-of-day balance. */
export type Plan = { id: string; firm: string; name: string; cap: number; nq: number; mnq: number; flat: string | null; goal: number; loss: number; trail?: number; cons?: number; k: number; inst?: number; fee?: number; split?: number; lev?: number; wlev?: number; taker?: number } & Partial<Researched>
/** What only the researched plans have (dashboard/plans.py). rules: by fee choice and payout choice, 'ss' first. comm: commission for one NQ and one MNQ, in and out. */
export type Researched = { /** Set by planFor. */ kept?: boolean; onSale?: boolean; rules: Record<string, PlanRules>; instant: boolean; rounds: number; comm: [number, number]; priced: boolean; /** Account type and the switches of the firm's checkout, for plans that are versions of one account. */ family?: string; opts?: Record<string, string>; plan: string; size: string; news: string; idle: string; notes: string[]; sources: string[] }
type Loss = { amount: number; type: 'eod' | 'intraday' | 'static'; lock: number | null }
/** The longest pause between two days with a trade. */
export type Idle = { max: number; unit: 'days' | 'tradingDays' | 'weeks' | 'months' } | null
type Daily = { amount: number; hard: boolean; /** Hard only when it leaves the account below the start; otherwise it stops the day. */ above?: boolean } | null
/** min: minutes before and after; cap: most micros for a new trade, null: no position at all. Once funded, one cap for each contract level. */
export type News = { min: number; kinds: string[]; cap: number | number[] | null } | null
export type FundedRules = { news?: News; loss: Loss; daily: Daily; idle: Idle; scale: [number | null, number, number][]; split: number; tiers: [number | null, number][] | null; days: number; dayMin: number | null; cons: number[] | null; basis: 'cycle' | 'life' | 'bestlife'; min: number; cap: number[] | null; share: number; buffer: number; wait: number; first: number; later: number; fresh: number | null; floor: number | null; gross: boolean; most: number | null; total: number | null; fee: number; live: number | null; dayCap: number | null; endGross: number | null }
export type PlanRules = { news?: News; steps: { target: number; days: number; cons: number | null; max: number | null }[]; loss: Loss; daily: Daily; idle: Idle; nq: number; mnq: number; price: number | null; /** What the firm asked on December 24, 2026, when it had a sale. */ sale?: number | null; monthly: boolean; act: number; reset: number | null; /** How often an account can be reset, in its first round only. Not set: always. */ resets?: number; fixed: number | null; funded: FundedRules | null }
export type Catalog = { strategies: StrategyInfo[]; firms: Plan[]; groups: string[] }

/** acc which account is looked at: the normal $100,000 one ('live') or the prop plan. s strategy, plan prop plan, per period. sz: '3' micros, 'N1' full contracts, 'R500' dollars of risk. risk: percent of the balance per trade ('0' off), only on the $100,000 account.
 *  slip: extra ticks per side on top of the 1 already in the results. stop: own daily loss limit in dollars ('0' none), only on the prop plan. pay: payout rules, 's' standard or 'c' consistency. fee: 's' with activation fee, 'n' without. */
export type Settings = { acc: 'live' | 'prop'; s: string; plan: string; per: string; sz: string; risk: string; slip: string; stop: string; pay: 's' | 'c'; fee: 's' | 'n'; /** '1': a tiny trade in time keeps a quiet account open, so the firm's rule on not trading never closes it. Its result is not counted. */ keep: '0' | '1'; /** '1': the sale price of the day it was looked up, where known. */ deal: '0' | '1'; /** '1': the firm's rules around big news are followed, so trades that would break them are left out or closed early. */ news: '0' | '1'; /** '1': in an evaluation with a consistency rule, a day is stopped before it can break the rule. */ cut: '0' | '1' }
/** Why "Cut winners" cannot work here (null: it can), and what a day is then stopped at, one amount per round with a consistency rule. */
export function cutFor(plan: Plan, info: StrategyInfo): { why: string | null; levels: number[] } {
  const evaluation = !plan.inst && !plan.instant, first = plan.rules && Object.values(plan.rules)[0]
  const rounds: [number | null | undefined, number][] = !evaluation ? [] : first ? first.steps.map((s) => [s.cons, s.target]) : [[plan.cons, plan.goal]]
  const levels = [...new Set(rounds.flatMap(([share, target]) => (share ? [Math.round(share * target * 100) / 100] : [])))]
  return { why: !evaluation ? 'no evaluation' : !levels.length ? 'no consistency rule' : !info.facts.hasMfe ? 'no best profit in log' : null, levels }
}
/** "$1,650", or the amounts of several rounds. */
export const cutText = (levels: number[]) => levels.map((v) => usd(v)).join(' or ')
/** Every version of the same account: same firm, type and size. */
/** The loss floor rises with the best open profit, in the evaluation or once funded. */
export const risesInTrade = (p: Plan) => Object.values(p.rules ?? {}).some((r) => r.loss.type === 'intraday' || r.funded?.loss.type === 'intraday')
export const versionsOf = (all: Plan[], p: Plan) => (p.opts ? all.filter((q) => q.opts && q.firm === p.firm && q.family === p.family && q.size === p.size) : [p])
/** The version closest to the wanted switches. Not every combination is sold: `must` is kept first, then as many others as possible, then the firm's standard version. */
export function nearest(list: Plan[], want: Record<string, string> = {}, must?: string): Plan {
  const score = (p: Plan) => Object.entries(want).reduce((n, [k, v]) => n + (p.opts?.[k] === v ? (k === must ? 100 : 1) : 0), 0)
  return list.reduce((a, b) => (score(b) - score(a) || a.id.length - b.id.length) > 0 ? b : a)
}
export const hasSale = (p: Plan) => !!p.rules && Object.values(p.rules).some((r) => r.sale)
/** Whether a firm closes accounts of this plan that do not trade. */
export const hasNews = (p: Plan) => (p.rules ? Object.values(p.rules).some((r) => r.news || r.funded?.news) : p.id === 'ts50')
export const hasIdle = (p: Plan) => (p.rules ? Object.values(p.rules).some((r) => r.idle || r.funded?.idle) : !p.inst)
/** The plan as the settings want it: with '1' its accounts never close for not trading. */
export function planFor(plan: Plan, { keep, deal }: { keep?: string; deal?: string }): Plan {
  let p = plan
  if (deal === '1' && hasSale(p)) {
    const rules = Object.fromEntries(Object.entries(p.rules!).map(([k, r]) => [k, { ...r, price: r.sale ?? r.price }])), r = Object.values(rules)[0]
    p = { ...p, rules, onSale: true, ...(p.instant ? { goal: Math.round((r.price! / r.funded!.split) * 100) / 100, fee: r.price! } : {}) }
  }
  return keep !== '1' || !hasIdle(p) ? p
  : { ...p, kept: true, ...(p.rules ? { rules: Object.fromEntries(Object.entries(p.rules).map(([k, r]) => [k, { ...r, idle: null, funded: r.funded && { ...r.funded, idle: null } }])) } : {}) }
}

export type App = {
  catalog: Catalog; info: StrategyInfo; plan: Plan; period: Period; set: Settings
  change: (part: Partial<Settings>) => void
  page: string; go: (page: string) => void
  theme: 'dark' | 'light'
}
export const AppContext = createContext<App | null>(null)
export const useApp = () => useContext(AppContext)!

/** What the $100,000 account's requests need. Prop-only settings are left out, so changing those asks nothing. */
export const accountQuery = (s: Settings) => ({ s: s.s, per: s.per, sz: s.sz, risk: s.risk, slip: s.slip })

export type Account = { name: string; period: string; final: number; net: number; broke: string | null; skipped: number; trades: number; tpy: number; pf: number | null; won: number; avg: number; avg_win: number | null; avg_loss: number | null; costs: number; worst_drop: number; worst_drop_pct: number; best_trade: number; worst_trade: number; size: [number, number, number]; est: number }
export type Backtest = BacktestResponse & { account: Account; log: { cols: string[]; rows: (string | number | null)[][] } }

export const sizeName = (sz: string, micro = 'MNQ', code = 'NQ') => (sz[0] === 'R' ? `$${Number(sz.slice(1)).toLocaleString('en-US')} risk` : sz[0] === 'N' ? `${sz.slice(1)} ${code}` : `${sz} ${micro}`)
export const usd = (v: number | null | undefined, sign = false) => {
  if (v == null || !Number.isFinite(v)) return '—'
  const r = Math.round(v)
  return `${r < 0 ? '−' : sign && r > 0 ? '+' : ''}$${Math.abs(r).toLocaleString('en-US')}`
}
/** A median number of days as a whole one, rounded up: by then half of them had passed. */
export const wholeDays = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '—' : Math.ceil(v - 1e-9).toLocaleString('en-US'))
export const pc = (v: number | null | undefined, digits = 0) => (v == null || !Number.isFinite(v) ? '—' : v > 0 && v < 0.5 / 10 ** (2 + digits) ? `<${(1 / 10 ** digits).toFixed(digits)}%` : v < 1 && v > 1 - 0.5 / 10 ** (2 + digits) ? `>${(100 - 1 / 10 ** digits).toFixed(digits)}%` : `${v < 0 ? '−' : ''}${Math.abs(v * 100).toFixed(digits)}%`)
/** 'long' day like 5 Mar 2024 from 2024-03-05. */
export const day = (d: string) => new Date(d + 'T12:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
export const tone = (v: number | null | undefined) => (v == null || v === 0 ? '' : v > 0 ? 'text-emerald-300' : 'text-red-300')
