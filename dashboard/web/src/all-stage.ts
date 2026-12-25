// Stage plans: what they look like, and the workers that run them.
// Topstep 50K and Vest run the project's own stage plan (design/stages.js); every other plan runs its rules (plan-rules.js, through stage-rules.ts).
import { useSyncExternalStore } from 'react'
import { once } from './api'
import { blocked, isReady, STAGE_REST, type Compare, type Win } from './all-data'
import type { Plan, StrategyInfo } from './app'
import { riskTop } from './own-limit'

/** One stage: strategy, size ('5' micros, 'N1' full contracts or 'R500' dollars of risk), profit at which the day ends (0 never), most micros. */
export type Stage = { id: string; sz: string; day: number; most: number }
/** st: one per stage, stagesOf(plan) of them. from: profit above the funded start where the last stage takes over, in dollars of this account (Vest: of the $50,000 account).
 *  path, fee: the payout and fee choice. when: 'f' waits until the full payout cap can be taken. ask, take: Topstep and Vest only. */
export type StagePlan = { st: Stage[]; from: number; slip?: number; ask?: number; path?: 's' | 'c'; fee?: 's' | 'n'; take?: string; v?: number; when?: 'a' | 'f' }
/** The page's own switches. */
export type Opts = { keep: '0' | '1'; deal: '0' | '1'; news: '0' | '1' }
export type StageKind = 'eval' | 'funded' | 'both'
export type Run = { from: string; end: string; n: number; pass: number; open: number; days: number; p1: number; mid: number; lo: number; hi: number; avg: number; lost: number; worst: number; none: number; fast: number; evals: number; pays: number }
export type State = 'holds' | 'shaky' | 'breaks' | 'none'
export type Verdict = 'tough' | 'care' | 'fragile' | 'unsafe'
export type Test = { k: string; name: string; why: string; mid?: number; lo?: number; lost?: number; state: State }
export type Check = {
  base: { mid: number; lo: number; hi: number; lost: number; none: number; need: number; pays: number; first: number[]; fan: number[][] }
  coin: { mid: number; lo: number; lost: number }; T: Test[]; edge: number; holds: number; breaks: number; n: number; verdict: Verdict
}
type Short = { mid: number; lo: number; hi: number; pays: number; fast: number; lost: number }
/** Plans found by searching (design/build_plans.js and build_plans_vest.js, or searchPlans), with their results in every stretch of years. */
export type Found = { P: StagePlan; r: Record<Win, Short | null>; c: Partial<Record<Win, { verdict: Verdict; holds: number; n: number; mid: number; lo: number }>> }
export type FoundPlans = { made: string; goals: string[]; by: Record<string, Record<Win | 'mn', { tried: number; best: Found[] }>> }
/** best: in the order money, safe, pays, fast. */
export type Searched = { tried: number; best: Found[] }

export type Ask =
  | { kind: 'base'; vest: boolean }
  | { kind: 'run'; plan: Plan; P: StagePlan; a: string; b: string; flip?: boolean; opts: Opts }
  | { kind: 'check'; plan: Plan; P: StagePlan; a: string; b: string; others: string[][]; opts: Opts }
  | { kind: 'search'; plan: Plan; slip: number; w: Win; win: Compare['win']; opts: Opts; strategies: StrategyInfo[] }

/** Stages of a plan. 3: evaluation, funded below `from`, funded from it on. 2 (funded at once, Vest): below and from `from`. 1: a challenge with a fixed payout, nothing to switch. */
export const stagesOf = (plan: Plan): 1 | 2 | 3 => {
  const r = plan.rules && Object.values(plan.rules)[0]
  return plan.inst || plan.instant ? 2 : r && (r.fixed || !r.funded) ? 1 : 3
}

let count = 0
const spawn = () => new Worker(new URL('./all-stage.worker.ts', import.meta.url), { type: 'module' })
const meter = () => {
  let v = 0
  const watchers = new Set<() => void>()
  return { set: (n: number) => { v = n; watchers.forEach((f) => f()) }, use: () => useSyncExternalStore((f) => { watchers.add(f); return () => watchers.delete(f) }, () => v) }
}
const checking = meter(), searching = meter()
type Waiting = { ok: (v: unknown) => void; bad: (e: Error) => void; check: boolean }
function hub(progress: (n: number) => void) {
  let worker: Worker | null = null
  const waiting = new Map<number, Waiting>()
  const stop = (why: string) => { waiting.forEach((w) => w.bad(new Error(why))); waiting.clear(); worker?.terminate(); worker = null }
  function ask<T>(m: Ask): Promise<T> {
    if (!worker) {
      worker = spawn()
      worker.onmessage = ({ data }) => {
        if (data.done !== undefined) return waiting.has(data.id) ? progress(data.done) : undefined
        const w = waiting.get(data.id)
        waiting.delete(data.id)
        if (data.error) w?.bad(new Error(data.error))
        else w?.ok(data.data)
      }
      worker.onerror = () => stop('The calculation stopped. Load the page again and start it once more.')
    }
    const id = ++count
    // Only one safety check at a time: a newer one stops the one before it.
    if (m.kind === 'check') {
      waiting.forEach((w, k) => { if (w.check) { waiting.delete(k); w.bad(new Error('stopped')) } })
      progress(0)
    }
    return new Promise<T>((ok, bad) => {
      waiting.set(id, { ok: ok as (v: unknown) => void, bad, check: m.kind === 'check' })
      worker!.postMessage({ id, ...m })
    })
  }
  return { ask, stop, busy: () => waiting.size > 0 }
}
const main = hub(checking.set), finder = hub(searching.set)
/** Tests done of the running safety check. */
export const useProgress = checking.use
/** Share of the running search done, 0 to 1. */
export const useSearchProgress = searching.use

/** The plan to start from. Rules plans get a plain example that was not tuned: one usable strategy in every stage, about a quarter of the loss limit as risk. */
export const basePlan = (plan: Plan, strategies: StrategyInfo[], _opts: Opts): Promise<StagePlan> => {
  if (isReady(plan)) return once(`stage|base|${!!plan.inst}`, () => main.ask<StagePlan>({ kind: 'base', vest: !!plan.inst }))
  const usable = strategies.filter((s) => !blocked(s, plan).length), s = usable.find((x) => x.facts.hasStop) ?? usable[0]
  if (!s) return Promise.reject(new Error('No strategy can be used on this plan.'))
  const key = Object.keys(plan.rules!)[0], st: Stage = { id: s.id, sz: s.facts.hasStop ? `R${Math.min(Math.round(plan.loss / 4), riskTop(plan))}` : '1', day: 0, most: Math.max(10 * plan.nq, plan.mnq) }
  return Promise.resolve({ st: Array.from({ length: stagesOf(plan) }, () => ({ ...st })), from: plan.loss, fee: key[0] as 's' | 'n', path: key[1] as 's' | 'c', when: 'a' })
}
const key = (plan: Plan, opts: Opts) => [plan.id, opts.keep, opts.deal, opts.news]
export const runPlan = (plan: Plan, P: StagePlan, c: Compare, w: Win, opts: Opts, flip = false) =>
  once(`stage|run|${JSON.stringify([key(plan, opts), P, w, flip])}`, () => main.ask<Run>({ kind: 'run', plan, P, a: c.win[w][0], b: c.win[w][1], flip, opts }))
export const checkPlan = (plan: Plan, P: StagePlan, c: Compare, w: Win, opts: Opts) =>
  once(`stage|check|${JSON.stringify([key(plan, opts), P, w])}`, () => main.ask<Check>({ kind: 'check', plan, P, a: c.win[w][0], b: c.win[w][1], others: STAGE_REST[w].map((q) => [c.win[q][2], c.win[q][0], c.win[q][1]]), opts }))

const found = new Map<string, Promise<Searched>>()
/** The live search for plans with rules: one plan per goal, picked on the years w alone. */
export function searchPlans(plan: Plan, slip: number, c: Compare, w: Win, opts: Opts, strategies: StrategyInfo[]): Promise<Searched> {
  const k = JSON.stringify([key(plan, opts), slip, w, strategies.map((s) => s.id)])
  let p = found.get(k)
  if (p) return p
  // A newer search stops the older one.
  if (finder.busy()) finder.stop('stopped')
  searching.set(0)
  p = finder.ask<Searched>({ kind: 'search', plan, slip, w, win: c.win, opts, strategies })
  found.set(k, p)
  // The worker holds a copy of every strategy's log, so it is closed once done.
  p.then(() => { if (!finder.busy()) finder.stop('done') }, () => found.delete(k))
  return p
}
/** Whether the plan had trades in (almost) the whole stretch of years. */
export const whole = (r: Run, c: Compare, w: Win) => Date.parse(r.from) - Date.parse(c.win[w][0]) <= 200 * 864e5 && Date.parse(c.win[w][1]) - Date.parse(r.end) <= 40 * 864e5
