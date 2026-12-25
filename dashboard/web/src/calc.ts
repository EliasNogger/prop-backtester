// The project's own calculations (design/*.js) run in a hidden page; only numbers come out. Every page here draws them itself.
import { api, once, useAsync } from './api'
import { planFor, risesInTrade, useApp, type Plan, type Settings } from './app'
import cutRules from './cut-rules.js?raw'
import newsRules from './news-rules.js?raw'
import planRules from './plan-rules.js?raw'
import waysRules from './ways-rules.js?raw'

export type Calc = Window & { eval: (code: string) => unknown }
let last: HTMLIFrameElement[] = []
let researched = new Map<string, Plan>()
/** The plans whose rules come from dashboard/plans.py. Called once with the catalog. */
export const setPlans = (all: Plan[]) => { researched = new Map(all.filter((p) => p.rules).map((p) => [p.id, p])) }
export const loadCalc = ({ s, plan, keep, deal, news, cut }: Settings) =>
  once(`calc|${s}|${plan}|${keep}|${deal}|${news}|${cut}`, async () => {
    const near = news === '1' && (plan === 'ts50' || researched.has(plan)) ? await api<object>(`/api/news?s=${s}`) : {}
    // Only a floor that rises during a trade needs the order of its highs and lows.
    const ways = researched.has(plan) && risesInTrade(researched.get(plan)!) ? await api<object>(`/api/ways?s=${s}`) : {}
    return new Promise<Calc>((ok, bad) => {
      const el = document.createElement('iframe')
      Object.assign(el, { title: 'Calculations', tabIndex: -1, src: `/old/design/index.html?examples&s=${s}&plan=${researched.has(plan) ? 'ts50' : plan}` })
      el.setAttribute('aria-hidden', 'true')
      el.style.cssText = 'position:fixed;left:-3000px;top:0;width:1300px;height:800px;border:0;visibility:hidden'
      el.onload = () => {
        const w = el.contentWindow as unknown as Calc, own = researched.get(plan)
        if (w.eval('typeof sim') !== 'function') return bad(new Error('The calculations did not start.'))
        try {
          w.eval(`${newsRules}\nsetNews(${JSON.stringify(near)})`)
          w.eval(`${waysRules}\nsetWays(${JSON.stringify(ways)})`)
          w.eval(`${cutRules}\nsetCut(${cut === '1'})`)
          if (own) w.eval(`${planRules}\napplyPlan(${JSON.stringify(planFor(own, { keep, deal }))})`)
          // The page worked some results out while opening, without these two settings.
          else if (keep === '1' || cut === '1') w.eval(`${keep === '1' ? 'FUND.idle=Infinity;' : ''}for(const c of [memo,ecm,mcm,rgm])for(const k in c)delete c[k]`)
          ok(w)
        } catch (e) { bad(e as Error) }
      }
      document.body.append(el)
      last.push(el)
      // Kept for the last four, so switching back and forth is quick. The older ones stay readable for whoever still holds them.
      if (last.length > 4) last.shift()
    })
  })
/** The settings in the words of design/app.js. */
export const calcSet = (s: Settings) => ({ per: s.per, sz: s.sz, slip: s.slip, stop: s.stop, rk: s.risk, path: s.pay, fee: s.fee, keep: s.keep, deal: s.deal, news: s.news, cut: s.cut, fz: 'same', when: s.plan.startsWith('vest') ? '1' : 'a' })
/** Runs `code` in the calculation page with `s` set to the settings (plus `extra`). The answer must be plain data. */
export async function calc<T>(set: Settings, code: string, extra: object = {}): Promise<T> {
  const w = await loadCalc(set)
  return JSON.parse(w.eval(`(()=>{const s={...S,...${JSON.stringify({ ...calcSet(set), ...extra })}};return JSON.stringify(${code})})()`) as string) as T
}
export function useCalc<T>(code: string | null, extra: object = {}) {
  const { set } = useApp()
  return useAsync<T>(code === null ? null : `${code}|${JSON.stringify([calcSet(set), set.s, set.plan, extra])}`, () => calc<T>(set, code!, extra))
}
