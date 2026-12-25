// What several pages need, worked out once.
import { useAsync, usePost } from './api'
import { accountQuery, useApp, type Backtest, type Plan, type Settings } from './app'
import { calcSet } from './calc'
import { everyStart, coinFlip, loadDays, summary } from './prop'

export const useBacktest = () => usePost<Backtest>('/api/backtest', accountQuery(useApp().set))
export const TOO_FEW = 'At this size almost no trade fits the account. Choose a larger size or risk.'
export const evaluationKey = (s: Settings) => `evaluations|${JSON.stringify([s.s, s.plan, { ...calcSet(s), rk: 0, path: 0, fee: 0 }])}`
export async function evaluate(s: Settings, plan: Plan) {
  const days = await loadDays(s)
  if (days.length < 5) throw new Error(TOO_FEW)
  const starts = everyStart(days, plan)
  return { days, starts, sum: summary(starts), flip: summary(coinFlip(days, plan)) }
}
/** The prop evaluations at the current settings: every real start day, their summary, and the coin flip on the same days. */
export function useEvaluations(over: Partial<Settings> = {}) {
  const { set, plan } = useApp()
  const s = { ...set, ...over }
  return useAsync(evaluationKey(s), () => evaluate(s, plan))
}
