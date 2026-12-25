// The plan on every real start day, next to each strategy alone and a coin flip.
import { day, pc, tone, useApp, wholeDays } from '../app'
import { useAsync } from '../api'
import { CELL, HEAD, RangeBar, TABLE } from '../all-parts'
import { runPlan, type Run } from '../all-stage'
import { judgedLimit } from '../own-limit'
import { rulesOf } from '../prop'
import { fixedPay, type Ctx } from './stage-words'
import { AsyncNotice, Stat } from './ui'

/** What "passed" means on this plan. */
function passed(c: Ctx) {
  if (c.vest) return { stat: 'Earn the price back', col: 'Price back', one: 'Accounts a year' }
  if (c.plan.instant) return { stat: 'Cover the price in profit', col: 'Price covered', one: 'Accounts a year' }
  return { stat: 'Evaluations passed', col: 'Passed', one: fixedPay(c.plan) ? 'Challenges a year' : 'Evaluations a year' }
}

export function Now(c: Ctx) {
  const { data, w, P, plan, shown, opts, old, vest, U, name, n, strategies } = c, ids = [...new Set(P.st.map((s) => s.id))]
  const { set } = useApp(), limit = old ? '0' : judgedLimit(plan, P.path ?? 's', P.fee ?? 's')
  const state = useAsync(`stage|now|${JSON.stringify([plan.id, P, w, opts])}`, async () => {
    const fits = (id: string) => P.st.every((s) => s.sz[0] !== 'R' || strategies.find((x) => x.id === id)?.facts.hasStop)
    const alone = ids.length > 1 ? ids.filter(fits) : []
    const [own, flip, ...single] = await Promise.all([runPlan(plan, P, data, w, opts), runPlan(plan, P, data, w, opts, true), ...alone.map((id) => runPlan(plan, { ...P, st: P.st.map((s) => ({ ...s, id })) }, data, w, opts))])
    return { own, flip, single: alone.map((id, i) => [id, single[i]] as const) }
  })
  if (state.status !== 'done') return <AsyncNotice state={state} what="the plan on every start day" errorTitle="The plan could not be worked out" />
  const { own, flip, single } = state.data, has = own.mid != null && Number.isFinite(own.mid)
  const unpriced = !old && rulesOf(shown, P.path ?? 's', P.fee ?? 's')?.price == null, none = unpriced ? 'price unknown' : 'needs a full year'
  const rows: [string, Run][] = [['This plan', own], ...single.map(([id, r]) => [`Only ${name(id)}`, r] as [string, Run]), ['Coin flip', flip]]
  const real = rows.map((r) => r[1]).filter((r) => Number.isFinite(r.mid) && r.mid != null), min = Math.min(0, ...real.map((r) => r.lo)), max = Math.max(1, ...real.map((r) => r.hi))
  const best = single.filter(([, r]) => Number.isFinite(r.mid) && r.mid != null).sort((a, b) => b[1].mid - a[1].mid)[0]
  const says = best && has && (own.mid > best[1].mid + Math.abs(best[1].mid) * 0.05 ? `Switching pays here: the best single strategy, ${name(best[0])}, leaves ${U(best[1].mid)} in a usual year.` : own.mid < best[1].mid - Math.abs(best[1].mid) * 0.05 ? `Switching does not pay here: ${name(best[0])} alone leaves ${U(best[1].mid)} in a usual year with the same sizes.` : `Switching makes little difference here: ${name(best[0])} alone leaves ${U(best[1].mid)} in a usual year.`)
  const right = CELL + 'text-right whitespace-nowrap', says2 = passed(c), days = (v: number) => (old ? String(Math.round(v)) : wholeDays(v))
  const firstPay = own.fast > 365 ? 'usually none in year one' : `first after ${Math.round(own.fast)} days`
  return (
    <div className={'space-y-4 transition-opacity ' + (state.busy ? 'opacity-50' : '')}>
      <div className="grid grid-cols-2 gap-x-6 gap-y-3 surface rounded-md border border-neutral-800 p-5 sm:grid-cols-3 xl:grid-cols-6">
        <Stat label={says2.stat} value={pc(own.pass)} sub={`coin flip ${pc(flip.pass)}`} />
        <Stat label="Usually within" value={own.pass ? `${days(own.days)} days` : '—'} sub={own.pass ? 'trading days' : 'none passed'} />
        <Stat label="Usual 12 months" value={has ? U(own.mid) : '—'} sub={has ? 'after fees' : none} className={has ? tone(own.mid) : ''} />
        <Stat label="Bad year, 1 in 10" value={has ? U(own.lo) : '—'} className={has ? tone(own.lo) : ''} sub={has ? `worst ${U(own.worst)}` : undefined} />
        <Stat label="Losing years" value={has ? pc(own.lost) : '—'} sub={has ? `coin flip ${pc(flip.lost)}` : undefined} />
        <Stat label="Years without a payout" value={has ? pc(own.none) : '—'} sub={has ? firstPay : undefined} />
      </div>
      <div className="surface overflow-x-auto rounded-md border border-neutral-800">
        <table className={TABLE} aria-label="The plan against its parts">
          <thead><tr>{['', says2.col, 'Usual days', 'With a payout', says2.one, 'Payouts a year', 'Usual 12 months', '8 in 10 years', '', 'Losing years'].map((t, i) => <th key={i} className={HEAD + (i === 8 ? 'max-xl:hidden' : i ? 'text-right' : 'text-left')}>{t}</th>)}</tr></thead>
          <tbody>{rows.map(([t, r], i) => (
            <tr key={t} className={i ? '' : 'bg-neutral-800/60'}>
              <td className={CELL + 'min-w-24 ' + (i ? '' : 'font-semibold')}>{t}</td><td className={right}>{pc(r.pass)}</td><td className={right}>{r.pass ? days(r.days) : '—'}</td><td className={right}>{pc(r.p1)}</td>
              {Number.isFinite(r.mid) && r.mid != null ? <>
                <td className={right}>{r.evals.toFixed(1)}</td><td className={right}>{r.pays.toFixed(1)}</td><td className={right + ' ' + (r.mid < 0 ? 'text-red-300' : '')}>{U(r.mid)}</td><td className={right + ' text-neutral-400'}>{U(r.lo)} to {U(r.hi)}</td>
                <td className={CELL + 'w-[18%] max-xl:hidden'}><RangeBar {...r} min={min} max={max} strong={!i} label={`${U(r.lo)} to ${U(r.hi)}, usually ${U(r.mid)}`} /></td><td className={right}>{pc(r.lost)}</td>
              </> : <td colSpan={6} className={CELL + 'text-center text-neutral-400'}>{none}</td>}
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="max-w-[100ch] text-neutral-400">
        {says && <span className="text-neutral-200">{says} </span>}Trading days {day(own.from)} to {day(own.end)}, each one starts a new test, so neighbours share most of their days.
        {old ? ` When a day could have hit both the loss floor and the profit stop, the loss counts. Left out: ${vest ? 'funding payments, and leverage cuts around news' : 'news times, and Topstep moving you to a live account'}.` : n === 1 ? ' The rules followed, and what is not known, are listed under the plan above.' : ' Money on an account after it moves to a live one is not counted. The rules followed, and what is not known, are listed above.'}{limit !== '0' && ` The firm’s daily loss limit ends this account for good, so a day stops at a loss of ${U(Number(limit))}, your own limit below it, as in Plan finder.`}{!old && limit === '0' && set.stop !== '0' && ' Your own daily limit on the left is not used on this page: the daily profit stop above is the only one of your own.'}
      </p>
    </div>
  )
}
