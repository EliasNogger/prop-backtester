// 1,500 shuffled years and the stress tests, with one verdict.
import { useMemo } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, XAxis } from 'recharts'
import { pc, tone } from '../app'
import { useAsync } from '../api'
import { cash } from '../all-data'
import { CELL, Facts, HEAD, RangeBar, TABLE } from '../all-parts'
import { checkPlan, useProgress, type Check, type State } from '../all-stage'
import { AXIS_TICK, CHART_MARGIN, COLORS } from '../theme'
import { niceAxis, tooltip, valueAxis } from './chart'
import { VERDICT, type Ctx } from './stage-words'
import { AsyncNotice, Panel } from './ui'

const STATE: Record<State, [string, string]> = { holds: ['Holds', 'text-emerald-300'], shaky: ['Shaky', 'text-neutral-300'], breaks: ['Breaks', 'text-red-300'], none: ['No data', 'text-neutral-500'] }
const month = (i: number) => (i === 0 ? 'start' : `month ${(i / 52) * 12}`)
type Week = { i: number; q: number[] }
const WIDE = (r: Week) => [r.q[0], r.q[4]], HALF = (r: Week) => [r.q[1], r.q[3]], MIDDLE = (r: Week) => r.q[2]

export function Safety(c: Ctx) {
  const { data, w, P, plan, opts, old, vest, U, name, k } = c, done = useProgress()
  // The old calculation says how many tests it runs; for the other plans only the number done is shown.
  const total = old ? 11 + (vest ? 1 : 0) + (new Set(P.st.map((s) => s.id)).size > 1 ? 1 : 0) : 0, once = vest || !!plan.instant
  const state = useAsync<Check>(`stage|check|${JSON.stringify([plan.id, P, w, opts])}`, () => checkPlan(plan, P, data, w, opts))
  const weeks = useMemo<Week[]>(() => (state.status === 'done' ? state.data.base.fan.map((q, i) => ({ i, q: q.map((v) => v * k) })) : []), [state, k])
  if (state.status === 'error') return <AsyncNotice state={state} what="" errorTitle="The safety check could not be run" />
  const running = <p role="status" className="text-neutral-300">{total ? `Running test ${Math.min(done + 1, total)} of ${total}…` : `Running test ${done + 1}…`}</p>
  if (state.status !== 'done') return running
  const r = state.data, b = r.base, B = r.T.filter((t) => t.state === 'breaks'), S = r.T.filter((t) => t.state === 'shaky')
  const list = (a: typeof r.T) => a.map((t) => (/^\d{4}|^Monte/.test(t.name) ? t.name : t.name[0].toLowerCase() + t.name.slice(1))).join(', ')
  const head = { tough: `Holds in all ${r.n} tests`, care: `Holds in ${r.holds} of ${r.n} tests, shaky in ${S.length}`, fragile: `Fragile: holds in ${r.holds} of ${r.n} tests`, unsafe: 'Not safe to use' }[r.verdict]
  const why = { tough: 'It still makes money in a usual year in every test, and at most 2 in 10 years lose.', care: `Shaky: ${list(S)}.`, fragile: `${B.length ? `Breaks: ${list(B)}. ` : ''}${S.length ? `Shaky: ${list(S)}.` : ''}`, unsafe: B.length ? `Breaks: ${list(B)}.` : `Shaky already: ${list(S)}.` }[r.verdict]
  const drawn = [...r.T.filter((t) => t.mid != null), r.coin] as { mid: number; lo: number }[], min = Math.min(0, ...drawn.map((t) => t.lo)), max = Math.max(1, ...drawn.map((t) => t.mid)), right = CELL + 'text-right whitespace-nowrap'
  const cells = (t: { mid?: number; lo?: number; lost?: number }) => <>
    <td className={right + (t.mid! < 0 ? ' text-red-300' : '')}>{U(t.mid)}</td><td className={right + (t.lo! < 0 ? ' text-red-300' : '')}>{U(t.lo)}</td><td className={right}>{pc(t.lost)}</td>
    <td className={CELL + 'w-[18%]'}><RangeBar lo={t.lo!} mid={t.mid!} hi={t.mid!} min={min} max={max} strong label={`bad year ${U(t.lo)}, usual year ${U(t.mid)}`} /></td></>
  return (
    <div className="space-y-3">
      {state.busy && running}
      <div className={'space-y-4 transition-opacity ' + (state.busy ? 'opacity-50' : '')}>
        <div>
          <h2 className={'text-xl ' + VERDICT[r.verdict][1]}>{head}</h2>
          <p className="mt-0.5 text-neutral-300">{why} {`Tested on ${data.win[w][2]}.`}</p>
        </div>
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <Panel title="1,500 shuffled years" subtitle="Money after fees. Line: usual. Inner band: half of all years. Outer band: 9 in 10.">
            <ComposedChart responsive width="100%" height={250} data={weeks} margin={CHART_MARGIN}>
              <CartesianGrid stroke={COLORS.grid} vertical={false} />
              <XAxis dataKey="i" type="number" domain={[0, 52]} ticks={[0, 13, 26, 39, 52]} tick={AXIS_TICK} stroke={COLORS.axis} tickLine={false} tickFormatter={month} />
              {valueAxis((v) => cash(v), { ...niceAxis(weeks.flatMap((x) => x.q)), width: 64 })}
              {tooltip((v) => (Array.isArray(v) ? `${cash(v[0])} to ${cash(v[1])}` : cash(v as number)), (i) => (i ? `after ${String(i)} week${i === 1 ? '' : 's'}` : 'start'))}
              <ReferenceLine y={0} stroke={COLORS.axis} />
              <Area dataKey={WIDE} name="9 in 10" stroke="none" fill={COLORS.fan} fillOpacity={0.12} dot={false} isAnimationActive={false} />
              <Area dataKey={HALF} name="Half of all years" stroke="none" fill={COLORS.fan} fillOpacity={0.22} dot={false} isAnimationActive={false} />
              <Line dataKey={MIDDLE} name="Usual" stroke={COLORS.fan} strokeWidth={2} dot={false} isAnimationActive={false} />
            </ComposedChart>
            <div className="mt-3"><Facts label="Shuffled years" rows={[
              ['Usual year', <span className={tone(b.mid)}>{U(b.mid)}</span>], ['Bad year, 1 in 10', <span className={tone(b.lo)}>{U(b.lo)}</span>], ['Losing years', pc(b.lost)], ['Without any payout', pc(b.none)],
              ['Payout within', `1 month ${pc(b.first[0])}, 3 months ${pc(b.first[2])}, 6 months ${pc(b.first[3])}`],
              [once ? 'Keep for new accounts' : 'Keep ready for fees', `${U(b.need)}, enough in 19 of 20 years`],
            ]} /></div>
          </Panel>
          <Panel title="Stress tests" subtitle="Holds: a usual year makes money and at most 2 in 10 years lose. Shaky: more years lose. Breaks: a usual year loses.">
            <div className="overflow-x-auto">
              <table className={TABLE} aria-label="Stress tests">
                <thead><tr>{['Test', 'Usual year', 'Bad year', 'Losing', '', ''].map((t, i) => <th key={i} className={HEAD + (i % 5 ? 'text-right' : 'text-left')}>{t}</th>)}</tr></thead>
                <tbody>
                  {r.T.map((t) => (
                    <tr key={t.k + t.name}>
                      <td className={CELL}>{t.name}<span className="block text-xs text-neutral-400">{t.k === 'dead' ? `${name(t.why)} trades like a coin flip` : t.why}</span></td>
                      {t.mid == null ? <td colSpan={4} className={CELL + 'text-neutral-500'} /> : cells(t)}
                      <td className={CELL + 'whitespace-nowrap ' + STATE[t.state][1]}>{STATE[t.state][0]}</td>
                    </tr>
                  ))}
                  <tr><td className={CELL}>Coin flip<span className="block text-xs text-neutral-400">every strategy replaced, only for comparison</span></td>{cells(r.coin)}<td className={CELL} /></tr>
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
        <p className="max-w-[100ch] text-neutral-400">
          {r.coin.mid > 0 ? `Even a coin flip leaves ${U(r.coin.mid)} in a usual year, because a failed account costs only its ${once ? 'price' : 'fees'} while a payout can be far bigger. That part depends on the firm keeping its rules and paying out. ` : r.edge > 0 ? `About ${Math.round(r.edge * 100)}% of the edge can disappear before a usual year makes nothing. ` : ''}
          No test can prove that a plan is safe: they all use past prices. A loss is limited to {once ? 'the accounts you buy' : 'the fees you pay'}.
        </p>
      </div>
    </div>
  )
}
