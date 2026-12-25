// Small parts shared by the evaluation, payouts and sizes pages.
import { useMemo, useState, type ReactNode } from 'react'
import { Bar, BarChart, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts'
import { pc, useApp } from '../app'
import type { Funded, MoneyTerms } from '../prop-money'
import { termsOf } from '../prop-terms'
import { AXIS_TICK, CHART_MARGIN, COLORS } from '../theme'
import { niceTicks } from '../transform'
import { INPUT } from './fields'

export const FACTS = 'grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4 xl:grid-cols-7'

/** Label and value lines. */
export function Rows(props: { rows: ([string, string, string?] | false)[] }) {
  return (
    <dl className="text-sm">
      {props.rows.filter((r) => r !== false).map(([k, v, tone]) => (
        <div key={k} className="flex items-baseline justify-between gap-4 border-t border-neutral-800 py-1.5 first:border-t-0">
          <dt className="text-neutral-400">{k}</dt>
          <dd className={'text-right ' + (tone || 'text-neutral-100')}>{v}</dd>
        </div>
      ))}
    </dl>
  )
}
export function Pick(props: { label: string; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <label className="flex items-center gap-2 text-xs text-neutral-400">
      {props.label}
      <select className={INPUT + ' !w-auto max-w-72'} value={props.value} onChange={(e) => props.onChange(e.target.value)}>{props.children}</select>
    </label>
  )
}
/** The plan in one line. */
export function RulesLine() {
  const { plan, info } = useApp(), t = useTerms()
  return <p className="text-sm text-neutral-400"><span className="text-neutral-200">{plan.name}:</span> {t.rules.join(' · ')}{!info.facts.hasMae && <span className="text-neutral-100"> · The worst open loss is not in the log, so these pass chances are too high.</span>}</p>
}
export function useTerms() {
  const { plan, set, info } = useApp()
  return useMemo(() => termsOf(plan, set, info), [plan, set, info])
}

/** How many accounts passed (up) and failed (down) on each trading day. pass and fail count by day number, day 1 first at index 1. */
export function WhenBars(props: { pass: number[]; fail: number[]; n: number; good: string }) {
  const { pass, fail, n, good } = props
  const { rows, step } = useMemo(() => {
    const length = Math.max(pass.length, fail.length), over = Array.from({ length }, (_, d) => (pass[d] ?? 0) + (fail[d] ?? 0)), total = over.reduce((a, b) => a + b, 0)
    let last = 0
    for (let sum = 0; last < length - 1 && sum < total * 0.97; ) sum += over[++last]
    const step = Math.ceil(Math.max(last, 1) / 150)
    let p = 0, f = 0
    const rows = Array.from({ length: Math.ceil(Math.max(last, 1) / step) }, (_, i) => {
      const from = i * step + 1, to = from + step - 1
      let a = 0, b = 0
      for (let d = from; d <= to; d++) { a += pass[d] ?? 0; b += fail[d] ?? 0 }
      p += a; f += b
      return { from, to, x: (from + to) / 2, pass: a, fail: -b, p, f }
    })
    return { rows, step }
  }, [pass, fail])
  const up = Math.max(1, ...rows.map((r) => r.pass)), down = Math.min(-up / 8, ...rows.map((r) => r.fail)), end = rows[rows.length - 1].to
  return (
    <BarChart responsive width="100%" height={270} data={rows} margin={{ ...CHART_MARGIN, left: 8 }} stackOffset="sign" barCategoryGap={rows.length > 80 ? 0 : 1}>
      <XAxis dataKey="x" type="number" domain={[0.5, end + 0.5]} ticks={niceTicks(0, end, 7).filter((t) => t >= 1 && Number.isInteger(t))} tick={AXIS_TICK} stroke={COLORS.axis} tickLine={false} tickFormatter={(d: number) => `day ${d}`} />
      <YAxis hide domain={[down, up]} />
      <Tooltip isAnimationActive={false} cursor={{ fill: 'var(--color-neutral-500)', fillOpacity: 0.2 }} content={({ active, payload }) => {
        const r = payload?.[0]?.payload as (typeof rows)[number] | undefined
        if (!active || !r) return null
        const line = (k: string, a: number, sum: number, c: string) => <tr><td className={'pr-3 ' + c}>{k}</td><td className="pr-3 text-right">{pc(a / n, 1)}</td><td className="text-right">{pc(sum / n, 1)}</td></tr>
        return (
          <table className="rounded border border-neutral-700 bg-neutral-900 text-xs text-neutral-200 [&_td]:px-2 [&_td]:py-0.5 [&_th]:px-2 [&_th]:py-0.5 [&_th]:font-normal">
            <thead className="text-neutral-400"><tr><th className="text-left">{step > 1 ? `days ${r.from} to ${r.to}` : `day ${r.from}`}</th><th>{step > 1 ? 'then' : 'that day'}</th><th>by then</th></tr></thead>
            <tbody>{line(good, r.pass, r.p, 'text-emerald-300')}{line('failed', -r.fail, r.f, 'text-red-300')}</tbody>
          </table>
        )
      }} />
      <ReferenceLine y={0} stroke={COLORS.axis} />
      <Bar dataKey="pass" stackId="a" fill="var(--up)" isAnimationActive={false} minPointSize={0} />
      <Bar dataKey="fail" stackId="a" fill="var(--down)" isAnimationActive={false} minPointSize={0} />
    </BarChart>
  )
}

const fundedKey = (plan: string) => `sim-funded|${plan}`
/** Back to the same size once funded and the usual timing. */
export const resetFunded = (plan: string) => localStorage.removeItem(fundedKey(plan))
/** Funded size and payout timing. They only matter for the money, so they are kept here and not in the shared settings. */
export function useFunded(sizes: string[], terms: MoneyTerms | null): { funded: Funded | null; keep: (v: Partial<Funded>) => void } {
  const { plan } = useApp(), key = fundedKey(plan.id), [, again] = useState(0)
  const read = () => { try { return JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<Funded> } catch { return {} } }, got = read()
  return {
    funded: terms && { fz: terms.ownFundedSize && got.fz && sizes.includes(got.fz) ? got.fz : 'same', when: terms.timing.some((t) => t.id === got.when) ? got.when! : terms.usual },
    keep: (v) => { localStorage.setItem(key, JSON.stringify({ ...read(), ...v })); again((n) => n + 1) },
  }
}
