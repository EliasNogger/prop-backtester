// Median days to pass for each account on Several accounts: the Evaluation page's own calculation, one strategy after the other, away from the page.
import type { Plan } from './app'
import { loadFiles, openCalc, type Job } from './finder-core'
import { everyStart, summary, withPauses, type Day } from './prop'

export type DaysAsk = { plan: Plan; job: Omit<Job, 'per' | 's'> & { stop: string; pay: 's' | 'c'; fee: 's' | 'n'; from: string; to: string }; pick: { s: string; sz: string }[] }
/** null: too few trades at this size. days NaN: none passed. */
export type PassDays = { pass: number; days: number } | null

self.onmessage = async ({ data: { plan, job, pick } }: MessageEvent<DaysAsk>) => {
  try {
    const out: PassDays[] = []
    for (const { s, sz } of pick) {
      const ask = openCalc(await loadFiles(s), s, plan, { ...job, s, per: ['x'] })
      ask(`inPer=d=>d>='${job.from}'&&d<='${job.to}'`)
      const set = { per: 'x', sz, slip: job.slip, stop: job.stop, rk: '0', fz: 'same', path: job.pay, fee: job.fee, when: plan.inst ? '1' : 'a' }
      const got = ask('(s=>daysOf(s).map(([d,x])=>[d,x.map(tradeOf)]))') as (s: object) => [string, Day['t']][]
      const days = withPauses(got(set).map(([d, t]) => ({ d, t })))
      const sum = days.length < 5 ? null : summary(everyStart(days, plan))
      out.push(sum && { pass: sum.pass, days: sum.days })
      postMessage({ out })
    }
  } catch (e) {
    postMessage({ error: e instanceof Error ? e.message : String(e) })
  }
}
