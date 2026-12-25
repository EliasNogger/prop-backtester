// Saved runs. They stay in dashboard/runs.json on this computer.
import { api } from './api'
import { accountQuery, type App, type Backtest, type Settings } from './app'
import { calc } from './calc'
import { everyStart, coinFlip, loadDays, summary } from './prop'

type Payouts = { first: number | null; year: number | null; low: number | null }
export type RunResults = {
  final: number | null; pf: number | null; sharpe: number | null; drawdown: number | null; tpy: number | null
  pass: number | null; fail: number | null; flip: number | null; days: number | null
  standard: Payouts | null; consistency: Payouts | null
}
export type SavedRun = { id: string; at: string; name: string; settings: Settings; results: RunResults }

export async function saveRun({ set, plan, info, period }: App, name = `${info.name}, ${period.name}`): Promise<SavedRun> {
  const none = () => null
  const pay = (p: 's' | 'c') => calc<Payouts>({ ...set, pay: p }, '(e=>({first:e.p1,year:e.mid,low:e.lo}))(econ(s))').catch(none)
  const [bt, days, standard, consistency] = await Promise.all([api<Backtest>('/api/backtest', accountQuery(set)).catch(none), loadDays(set).catch(none), pay('s'), pay('c')])
  const a = days?.length ? summary(everyStart(days, plan)) : null, f = days?.length ? summary(coinFlip(days, plan)) : null
  const results: RunResults = {
    final: bt?.account.final ?? null, pf: bt?.account.pf ?? null, sharpe: bt?.metrics.full?.sharpe ?? null, drawdown: bt?.account.worst_drop_pct ?? null, tpy: bt?.account.tpy ?? null,
    pass: a?.pass ?? null, fail: a?.fail ?? null, flip: f?.pass ?? null, days: a?.days ?? null, standard, consistency,
  }
  return api<SavedRun>('/api/runs', { name, settings: set, results })
}
