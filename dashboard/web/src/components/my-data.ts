// The stored accounts, what the typed text means, and the slow calculations one at a time.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import { cutFor, pc, usd, type App, type Period, type Plan, type Settings, type StrategyInfo } from '../app'
import { doubts, RULE, spanDays } from '../holds'
import { keepLimit } from '../own-limit'
import { noSize, type MyAccount, type Standing } from '../my-account'
import type { Chances } from './my-result'
import { sizeRule, sizesFor } from './Sidebar'

/** As many as server.py keeps. */
export const MOST = 5000
const read = async () => {
  const list = await api<unknown>('/api/my-accounts')
  if (!Array.isArray(list)) throw new Error('The stored accounts are not a list. Nothing was changed.')
  return list as MyAccount[]
}
/** Missing fields are filled in so that an old or hand-edited entry cannot break the page. */
export const whole = (a: Partial<MyAccount>): MyAccount => ({
  id: '', name: 'Account', plan: '', s: '', sz: '', stop: '0', cut: '0', keep: '0', round: 1, balance: NaN, floor: null, best: null, days: 0, first: null, last: null, ...a,
  log: Array.isArray(a.log) ? a.log : [],
})

/** Entries of another kind (the money lines) are not accounts. They stay in the stored list and are saved back as they are. */
export const accountsIn = (list: MyAccount[]) => list.filter((a) => a && typeof a === 'object' && a.id && !(a as { kind?: string }).kind).map(whole)

export function useAccountsStore() {
  const [list, setList] = useState<MyAccount[] | null>(null), [error, setError] = useState(''), [saving, setSaving] = useState(false)
  const load = useCallback(() => read().then((l) => { setList(l); setError('') }, (e: Error) => setError(e.message)), [])
  useEffect(() => void load(), [load])
  // Another tab may have saved since. A failed look changes nothing, and a message stays.
  useEffect(() => {
    const back = () => void read().then(setList, () => undefined)
    addEventListener('focus', back)
    return () => removeEventListener('focus', back)
  }, [])
  /** The change is made to the list as it is on disk now; when that cannot be read, nothing is written. */
  const save = async (change: (l: MyAccount[]) => MyAccount[]) => {
    setSaving(true)
    try {
      const old = await read(), next = change(old)
      // The server would silently drop what is over its limit.
      if (next.length > MOST && next.length > old.length) throw new Error(`The store holds ${MOST} entries, accounts and money lines together. Delete some first.`)
      await api('/api/my-accounts', next, 'PUT')
      setList(await read())
      setError('')
      return true
    } catch (e) {
      setError(`Not saved. ${(e as Error).message}`)
      await read().then(setList, () => undefined)
      return false
    } finally {
      setSaving(false)
    }
  }
  const shown = useMemo(() => (list ? accountsIn(list) : null), [list])
  const clear = useCallback(() => setError(''), [])
  return { list: shown, raw: list, error, saving, save, load, clear }
}

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
export const wording = (plan: Plan) => ({
  verb: plan.inst ? 'to earn the price back' : plan.instant ? 'to cover the price' : (plan.rounds ?? 1) > 1 ? 'to pass this round' : 'to pass',
  chance: plan.inst ? 'earn the price back from here' : plan.instant ? 'cover the price from here' : (plan.rounds ?? 1) > 1 ? 'pass all rounds from here' : 'pass from here',
  good: plan.inst ? 'Earned back' : plan.instant ? 'Covered the price' : 'Passed',
})

export const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10)
/** "51,200", "51 200" and "$51200.50"; signed: also "-300". null: not an amount. A dot is only ever the decimal point. */
export function amount(text: string, signed = false): number | null {
  let t = text.trim().replace(/[\u00a0\u202f]/g, ' ')
  const minus = signed && /^\$?\s*[-\u2212]/.test(t)
  if (minus) t = t.replace(/[-\u2212]\s*/, '')
  t = t.replace(/^\$\s*/, '')
  if (!/^(\d{1,3}(,\d{3})+|\d{1,3}( \d{3})+|\d+)(\.\d{1,2})?$/.test(t)) return null
  const v = Number(t.replace(/[ ,]/g, ''))
  return minus && v ? -v : v
}
/** Dollars, with cents on the smallest accounts. */
export const money = (plan: Plan | undefined) => (v: number | null | undefined) =>
  plan && plan.k < 0.1 && v != null && Number.isFinite(v) && Math.round(v * 100) % 100 ? `${v < 0 ? '−' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : usd(v)
/** How an amount is put into a field. */
export const text = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '' : v.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: Math.round(v * 100) % 100 ? 2 : 0 }))

/** The page's own years, not the sidebar's: the newest stretch of two years or more on real prices. */
export function defaultPeriod(info: StrategyInfo): Period {
  const long = info.periods.filter((p) => !p.all && p.from && p.to && !/estimated/.test(p.name) && Date.parse(p.to) - Date.parse(p.from) > 700 * 864e5)
  const newest = long.sort((a, b) => b.to!.localeCompare(a.to!) || b.from!.localeCompare(a.from!))[0]
  return newest ?? info.periods.find((p) => p.id === info.start) ?? info.periods[0]
}
export const sizesOn = (info: StrategyInfo, plan: Plan) => { const S = sizesFor(info, sizeRule(plan, 'prop')); return { ...S, all: [...S.micros, ...S.full, ...S.risk] } }
/** The strategy's usual size, as the same share of what the plan allows. */
export function usualSize(info: StrategyInfo, plan: Plan, sz = info.size) {
  const S = sizesOn(info, plan)
  if (S.all.includes(sz)) return sz
  const value = (z: string) => (z[0] === 'N' ? 10 * Number(z.slice(1)) : Number(z.replace('R', ''))), list = S.micros.length ? S.micros : S.full
  return list.reduce((a, b) => (Math.abs(value(b) - value(sz) * plan.k) < Math.abs(value(a) - value(sz) * plan.k) ? b : a), list[0] ?? sz)
}
/** Only the account and the page's years: nothing the sidebar holds changes a figure here. */
export function settingsFor(app: App, a: MyAccount, info: StrategyInfo, plan: Plan, per: string): Settings {
  return { ...app.set, acc: 'prop', s: info.id, plan: plan.id, per, sz: a.sz, risk: '0', slip: '0', news: '1', deal: '0', pay: a.pay ?? 's', fee: a.fee ?? 's', stop: keepLimit(a.stop, plan, info), cut: cutFor(plan, info).why ? '0' : a.cut, keep: a.keep }
}
/** A balance or floor the way this plan shows it: on a plan without a size, as profit from the start. */
export const balanceMoney = (plan: Plan | undefined) => (v: number | null | undefined) => money(plan)(v == null || !plan || !noSize(plan) ? v : v - plan.cap)
export const jobKey = (what: string, s: Settings, st: Standing) => JSON.stringify([what, s.s, s.plan, s.per, s.sz, s.stop, s.cut, s.keep, s.slip, s.news, s.deal, s.pay, s.fee, st.round, st.profit, st.floor, st.best, st.days])

const done = new Map<string, unknown>()
/** Lets the page draw and answer between two calculations. */
const rest = () => new Promise<void>((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok() }; c.port2.postMessage(0) })
export type Job<T> = { key: string; run: () => Promise<T> } | null
/** Each result as soon as it is there; undefined while it is not, an Error when it failed. */
export function useJobs<T>(jobs: Job<T>[]): (T | Error | undefined)[] {
  const [, draw] = useState(0), [failed, setFailed] = useState<Record<string, Error>>({})
  const key = jobs.map((j) => j?.key).join('\n')
  useEffect(() => {
    let live = true
    void (async () => {
      for (const j of jobs) {
        if (!j || done.has(j.key)) continue
        await rest()
        if (!live) return
        try {
          done.set(j.key, await j.run())
          if (done.size > 300) done.delete(done.keys().next().value!)
          if (live) draw((n) => n + 1)
        } catch (e) {
          if (live) setFailed((old) => ({ ...old, [j.key]: e as Error }))
        }
      }
    })()
    return () => { live = false }
    // The keys say what the jobs are.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return jobs.map((j) => (j ? (done.has(j.key) ? (done.get(j.key) as T) : failed[j.key]) : undefined))
}

/** Best strategy's "track this": kept until the add form it opens is saved or cancelled. Nothing is stored in the accounts by this. */
export type Prefill = { plan: string; s: string; sz: string; stop: string; cut: '0' | '1'; pay: 's' | 'c'; fee: 's' | 'n'; keep: '0' | '1' }
const NEW = 'sim-my-account-new'
export function startAccount(x: Prefill) { sessionStorage.setItem(NEW, JSON.stringify(x)) }
export function startedAccount(): Prefill | null {
  try { return JSON.parse(sessionStorage.getItem(NEW) ?? 'null') as Prefill | null } catch { return null }
}
export const forgetStarted = () => sessionStorage.removeItem(NEW)

/** A period's row is judged only with enough start days; doubts() then says why it does not count. */
export function judged(info: StrategyInfo, p: Period, r: Chances | Error | undefined) {
  const c = r && !(r instanceof Error) && !r.few ? r : null, f = c?.from ?? null
  const doubt = c && f ? doubts(spanDays(info, p), { n: f.n, est: c.est, now: f, plain: f }) : []
  return { f, doubt, shown: !!f && f.n >= RULE.days }
}
/** The lowest and highest chance in the other periods that count, '' when none does, null while they are worked out. */
export function otherYears(info: StrategyInfo, periods: Period[], results: (Chances | Error | undefined)[], current: string): string | null {
  if (results.some((r) => !r)) return null
  const v = periods.flatMap((p, i) => { const j = judged(info, p, results[i]); return p.id !== current && j.shown && !j.doubt.length ? [j.f!.pass] : [] })
  return v.length ? [...new Set([pc(Math.min(...v)), pc(Math.max(...v))])].join(' to ') : ''
}
