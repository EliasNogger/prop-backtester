// What the parts of the Stage plan page share: the choices a plan offers and how they are said.
import { planFor, sizeName, type Plan, type Settings, type StrategyInfo } from '../app'
import { cash, type Compare, type Win } from '../all-data'
import { stagesOf, type Opts, type StagePlan, type Verdict } from '../all-stage'
import { sizesOf } from '../finder-core'
import { riskTop } from '../own-limit'
import { rulesOf } from '../prop'

/** plan: as chosen, for the calculations. shown: as the switches want it, for prices and rules in words. old: Topstep 50K and Vest, with their own calculation; vest: its amounts are of the $50,000 account and shrink by k. */
export type Ctx = {
  data: Compare; w: Win; P: StagePlan; plan: Plan; shown: Plan; opts: Opts; old: boolean; vest: boolean; k: number; n: number
  strategies: StrategyInfo[]; name: (id: string) => string; U: (v: number | null | undefined) => string; size: (sz: string, id: string) => string; most: (v: number) => string
}
export function context(plan: Plan, set: Settings, strategies: StrategyInfo[], data: Compare, w: Win, P: StagePlan): Ctx {
  const old = !plan.rules, vest = old && !!plan.inst, k = vest ? plan.k : 1, of = (id: string) => strategies.find((s) => s.id === id)
  const U = (v: number | null | undefined) => cash(v == null ? v : v * k), micros = (v: number) => Number((v * k).toPrecision(6))
  return {
    data, w, P, plan, shown: planFor(plan, set), opts: { keep: set.keep, deal: set.deal, news: set.news }, old, vest, k, n: stagesOf(plan), strategies, U,
    name: (id) => of(id)?.name ?? id,
    size: (sz, id) => (sz[0] === 'R' ? `${U(Number(sz.slice(1)))} risk` : old ? `${micros(Number(sz))} MNQ` : sizeName(sz, of(id)?.inst.micro || undefined, of(id)?.inst.code)),
    most: (v) => (old || v <= plan.mnq ? `${micros(v)} MNQ` : `${v / 10} NQ`),
  }
}
export function stageName(c: Ctx, i: number, P = c.P) {
  const at = c.U(P.from)
  return (c.n === 1 ? ['Challenge'] : c.n === 2 ? [`Below ${at}`, `From ${at}`] : ['Evaluation', `Funded, below ${at}`, `Funded, from ${at}`])[i]
}

const withNow = (list: number[], now: number) => (list.includes(now) ? list : [...list, now].sort((a, b) => a - b))
const neat = (v: number) => (v >= 1000 ? Math.round(v / 50) * 50 : v >= 100 ? Math.round(v / 5) * 5 : Math.round(v * 2) / 2)
// Shares of the loss limit, so a small and a large account get steps of their own size. At $2,000 they are the amounts Topstep 50K always had.
const RISKS = [0.05, 0.075, 0.1, 0.125, 0.15, 0.2, 0.25, 0.3, 0.375, 0.5, 0.625, 0.75, 1], STOPS = [0, 0.075, 0.1, 0.15, 0.25, 0.375, 0.5, 0.625, 0.75, 0.825, 1, 1.5], FROMS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4]
const OLD_SIZES = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50], VEST_FROM = [250, 500, 1000, 1500, 2000, 2500, 3000, 4000], TOP_FROM = [1000, 1500, 2000, 2500, 3000, 4000, 5000, 6000, 8000]
const steps = (c: Ctx, shares: number[]) => [...new Set(shares.map((s) => neat(s * (c.old ? 2000 : c.plan.loss))))]
/** The own daily limit on plans where the firm's ends the account (FTMO Pro): no risk above it is offered. Infinity elsewhere. */
export const topRisk = (c: Ctx) => (c.old ? Infinity : riskTop(c.plan, c.P.path, c.P.fee))
export const risks = (c: Ctx, sz: string) => { const top = topRisk(c), all = steps(c, RISKS).filter((v) => v <= top), list = Number.isFinite(top) && !all.includes(top) ? [...all, top] : all; return withNow(list, sz[0] === 'R' ? Number(sz.slice(1)) : list[0]).map((v) => `R${v}`) }
/** Numbers of contracts the plan allows, for the instrument of this strategy. */
export function contracts(c: Ctx, sz: string, id: string): string[] {
  if (c.old) return withNow(OLD_SIZES, sz[0] === 'R' ? 1 : Number(sz)).map(String)
  const list = sizesOf(c.plan, !!c.strategies.find((s) => s.id === id)?.inst.micro)
  return sz[0] === 'R' || list.includes(sz) ? list : [...list, sz]
}
export const dayStops = (c: Ctx, now: number) => withNow(steps(c, STOPS), now)
export const froms = (c: Ctx, now: number) => withNow(c.old ? (c.vest ? VEST_FROM : TOP_FROM) : steps(c, FROMS), now)
export function mosts(c: Ctx, now: number) {
  const top = c.old ? 50 : Math.max(c.plan.mnq, 10 * c.plan.nq)
  return withNow([...new Set([0.1, 0.2, 0.3, 0.4, 0.6, 0.8, 1].map((s) => Math.max(1, Math.round(s * top))))], now)
}
/** A market without a micro contract cannot be traded on a plan that only allows micros. */
export const untradable = (c: Ctx, id: string) => !c.old && !c.plan.nq && !c.strategies.find((s) => s.id === id)?.inst.micro
/** A stage with a size the strategy and plan can trade: a risk amount needs a stop for every trade. */
export function fitted(c: Ctx, sz: string, id: string): string {
  const info = c.strategies.find((s) => s.id === id)
  if (sz[0] === 'R') return info?.facts.hasStop ? sz : c.old ? '10' : (contracts(c, sz, id)[Math.floor(contracts(c, sz, id).length / 3)] ?? '1')
  if (c.old) return sz
  const list = sizesOf(c.plan, !!info?.inst.micro)
  return list.includes(sz) ? sz : (list[0] ?? sz)
}

const TAKE = (c: Ctx, d = 2000): [string, string][] => [['a', 'every day that ends in profit'], ['h', 'all profit, once it is half the price'], ['1', `all profit, once it is ${cash(d * c.k)}`], ['2', `all profit, once it is ${cash(2 * d * c.k)}`], ['b1', `what is above ${cash(d * c.k)}, from ${cash(1.5 * d * c.k)}`], ['b2', `what is above ${cash(2 * d * c.k)}, from ${cash(2.5 * d * c.k)}`]]
type Choice = { key: 'take' | 'path' | 'ask' | 'fee' | 'when'; label: string; value: string; options: [string, string][] }
/** The payout and fee choices this plan really has. */
export function choices(c: Ctx, P = c.P): Choice[] {
  if (c.vest) return [{ key: 'take', label: 'Take out', value: P.take ?? '1', options: TAKE(c) }]
  if (c.old) return [
    { key: 'path', label: 'Payouts', value: P.path ?? 's', options: [['s', 'standard'], ['c', 'consistency']] },
    { key: 'ask', label: 'Asked for from a balance of', value: String(P.ask), options: withNow([250, 1000, 2000, 4000, 6000], P.ask ?? 1000).map((v) => [String(v), c.U(v)]) },
    { key: 'fee', label: 'Fees', value: P.fee ?? 's', options: [['s', '$49 a month plus $149 activation'], ['n', '$95 a month, no activation']] },
  ]
  const keys = Object.keys(c.shown.rules!), paths = [...new Set(keys.map((k) => k[1]))] as ('s' | 'c')[], fees = [...new Set(keys.map((k) => k[0]))] as ('s' | 'n')[]
  const out: Choice[] = [], capped = Object.values(c.shown.rules!).some((r) => r.funded?.cap)
  if (paths.length > 1) out.push({ key: 'path', label: 'Payouts', value: P.path ?? paths[0], options: paths.map((p) => [p, p === 'c' ? 'consistency' : 'standard']) })
  if (fees.length > 1) out.push({ key: 'fee', label: 'Fees', value: P.fee ?? fees[0], options: fees.map((f) => { const r = rulesOf(c.shown, P.path ?? paths[0], f)!; return [f, r.price === null ? 'price unknown' : `${cash(r.price)}${r.monthly ? ' a month' : ' once'}${r.act ? ` plus ${cash(r.act)} activation` : ''}`] }) })
  if (capped) out.push({ key: 'when', label: 'Payout asked', value: P.when ?? 'a', options: [['a', 'as soon as possible'], ['f', 'when the full cap can be taken']] })
  return out
}
/** The same choices as one line, for a found plan. */
export function chosen(c: Ctx, P: StagePlan): string {
  const list = choices(c, P), of = (key: Choice['key']) => { const x = list.find((y) => y.key === key); return x?.options.find(([v]) => v === x.value)?.[1] }
  if (c.vest) return `Take out ${of('take')}`
  if (c.old) return `${P.path === 'c' ? 'Consistency' : 'Standard'} payouts from ${c.U(P.ask)}, ${P.fee === 's' ? '$49 + $149' : '$95'} fees`
  const text = [of('path') && `${of('path')} payouts`, of('fee'), of('when') && `payout asked ${of('when')}`].filter(Boolean).join(', ')
  return text && text[0].toUpperCase() + text.slice(1)
}
/** How much of the price has to be there before profit is taken out, as WHENV in design/funded.js. */
export const TAKEN_FROM: Record<string, number> = { a: 0, h: 0.5, 1: 1, 2: 2, b1: 1.5, b2: 2.5 }
/** Firms that only allow trades placed by hand say so in the plan's notes. */
export const noRobots = (plan: Plan) => !!plan.notes?.some((n) => /^bots are not allowed/i.test(n))
/** The one payout of a challenge without a funded account. */
export const fixedPay = (plan: Plan) => Object.values(plan.rules ?? {})[0]?.fixed ?? null
export const VERDICT: Record<Verdict, [string, string]> = { tough: ['Holds', 'text-emerald-300'], care: ['Mostly holds', 'text-neutral-100'], fragile: ['Fragile', 'text-red-300'], unsafe: ['Not safe', 'text-red-300'] }
