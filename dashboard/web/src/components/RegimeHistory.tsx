// The profit line over the period and, on the same dates, the market it happened in.
import { memo, useMemo, useState } from 'react'
import { CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, XAxis } from 'recharts'
import { useAsync } from '../api'
import { day, pc, tone, usd, useApp, type Backtest } from '../app'
import { market, type Features } from '../filter-core'
import { loadFeatures, TABLE, TD, TH } from '../filter-parts'
import { useBacktest } from '../hooks'
import { CUTS, deepest, gapped, median, samples, type Stretch } from '../regime-core'
import { AXIS_TICK, COLORS } from '../theme'
import { dateTicks, niceAxis, shortMoney, valueAxis } from './chart'
import { AsyncNotice, Panel } from './ui'

/** The same on every plot, with the axis width of valueAxis, so their dates line up. */
const MARGIN = { top: 8, right: 28, bottom: 0, left: 0 }, LEFT = 58
const signed = (v: number) => `${v < 0 ? '−' : v > 0 ? '+' : ''}${Math.abs(v).toFixed(1)}%`
const one = (v: number) => v.toFixed(1)
const READINGS = [
  { k: 'vix', name: 'VIX', title: 'VIX', note: 'lines at 15, 20 and 30', show: one },
  { k: 'adx', name: 'ADX', title: 'Daily ADX(14)', note: 'lines at 20 and 25', show: one },
  { k: 'ma50', name: 'From 50-day', title: 'Distance from the 50-day average, %', note: 'line at 0', show: signed },
] as const
type Key = (typeof READINGS)[number]['k']

export default function RegimeHistory() {
  const bt = useBacktest(), features = useAsync('regime-features', loadFeatures)
  const data = bt.status === 'done' ? bt.data : null, f = features.status === 'done' ? features.data : null
  return (
    <Panel title="Regime history" subtitle="Profit on the $100,000 account at the chosen size, and the market on the same dates. Each reading is what was known before that day.">
      {data && f ? <div className={bt.busy ? 'opacity-50' : ''}><History data={data} features={f} /></div>
        : <AsyncNotice state={bt.status === 'done' ? features : bt} what="the regime history" errorTitle="The regime history could not be loaded" />}
    </Panel>
  )
}

function History({ data, features }: { data: Backtest; features: Features }) {
  const { set } = useApp(), risk = set.risk !== '0' || set.sz[0] === 'R'
  const all = useMemo(() => {
    const m = market(features), { dates } = data.series, equity = data.series.equity.map((v) => v ?? 0)
    const read = Object.fromEntries(READINGS.map(({ k }) => [k, dates.map((d) => m.at(d, k))])) as Record<Key, (number | null)[]>
    return { dates, equity, profit: equity.map((v) => v - 100000), read }
  }, [data, features])
  // Ranked as the account is sized: by dollars, or by percent when the size follows the balance.
  const worst = useMemo(() => deepest(all.equity, risk ? 'pct' : 'depth'), [all, risk])
  const [at, setAt] = useState<number | null>(null)
  const n = all.dates.length, i = Math.min(at ?? n - 1, n - 1)
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect(), x = (e.clientX - box.left - LEFT) / (box.width - LEFT - MARGIN.right)
    setAt(Math.round(Math.min(1, Math.max(0, x)) * (n - 1)))
  }
  const key = (e: React.KeyboardEvent) => {
    const to = { ArrowLeft: i - 1, ArrowRight: i + 1, PageUp: i - 21, PageDown: i + 21, Home: 0, End: n - 1 }[e.key]
    if (to !== undefined) { e.preventDefault(); setAt(Math.min(n - 1, Math.max(0, to))) }
  }
  // The first row is the day before the period, the start of the account.
  const middle = (k: Key, from: number, to: number) => median(all.read[k].slice(from + 1, to + 1))
  const cell = (r: (typeof READINGS)[number], from: number, to: number) => { const v = middle(r.k, from, to); return <td key={r.k} className={TD}>{v === null ? '—' : r.show(v)}</td> }
  return (
    <>
      <p className="flex flex-wrap gap-x-5 gap-y-0.5 text-sm text-neutral-400 tabular-nums">
        <span className="min-w-24 font-medium text-neutral-100">{day(all.dates[i])}</span>
        <span>Profit <span className={tone(all.profit[i]) || 'text-neutral-100'}>{usd(all.profit[i], true)}</span></span>
        {READINGS.map((r) => { const v = all.read[r.k][i]; return <span key={r.k}>{r.name} <span className="text-neutral-100">{v === null ? '—' : r.show(v)}</span></span> })}
      </p>
      <div tabIndex={0} role="group" aria-label="Regime graphs. Left and right arrows move by a day, Page Up and Page Down by a month." className="relative mt-2 cursor-crosshair rounded" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onKeyDown={key}>
        <Plots all={all} worst={worst} />
        {at !== null && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0" style={{ left: LEFT, right: MARGIN.right }}>
            <div className="absolute inset-y-0 w-px bg-neutral-400" style={{ left: `${(i / Math.max(1, n - 1)) * 100}%` }} />
          </div>
        )}
      </div>
      {!worst.length ? <p className="mt-4 text-sm text-neutral-400">The profit line never fell below an earlier high in this period.</p> : (
        <>
          <h3 className="mt-5 text-sm font-medium text-neutral-100">Deepest falls, shaded above</h3>
          <p className="text-xs text-neutral-500">From the last high until it was reached again{risk ? ', ranked by percent of the high' : ''}. The three readings are the middle value (median) of the days in each.</p>
          <div className="mt-1 overflow-x-auto">
            <table className={TABLE}>
              <thead><tr><th className={TH}>Fall</th><th className={TH}>From</th><th className={TH}>To</th><th className={TH}>Deepest</th><th className={TH}>Of the high</th>{READINGS.map((r) => <th key={r.k} className={TH}>{r.name}</th>)}</tr></thead>
              <tbody>
                {worst.map((s, k) => (
                  <tr key={s.from}>
                    <td className={TD}>{k + 1}</td>
                    <td className={TD}>{day(all.dates[s.from])}</td>
                    <td className={TD}>{s.open ? <span title="The high was not reached again">not back by {day(all.dates[s.to])}</span> : day(all.dates[s.to])}</td>
                    <td className={TD + ' text-red-300'}>{usd(-s.depth)}</td>
                    <td className={TD}>{pc(s.pct, 1)}</td>
                    {READINGS.map((r) => cell(r, s.from, s.to))}
                  </tr>
                ))}
                <tr className="text-neutral-400">
                  <td className={TD + ' !text-left'} colSpan={5}>Whole period, for comparison</td>
                  {READINGS.map((r) => cell(r, 0, n - 1))}
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-neutral-500">{worst.length === 1 ? 'One fall proves' : worst.length === 2 ? 'Two falls prove' : 'Three falls prove'} nothing: they are the worst of one history, picked after the fact.</p>
        </>
      )}
    </>
  )
}

type All = { dates: string[]; profit: number[]; read: Record<Key, (number | null)[]> }
/** Drawn once: the hover line lies on top. */
const Plots = memo(function Plots({ all, worst }: { all: All; worst: Stretch[] }) {
  const n = all.dates.length, at = samples(n), t = dateTicks(all.dates, 7)
  const graphs = [{ k: 'profit', title: 'Profit', note: '', values: all.profit, cuts: [0], height: 200 }, ...READINGS.map((r) => ({ ...r, values: all.read[r.k], cuts: CUTS[r.k], height: 100 }))]
  return graphs.map((g, j) => {
    const values = gapped(g.values, at), rows = at.map((i, k) => ({ i, v: values[k] })), last = j === graphs.length - 1
    const axis = niceAxis([...g.values, ...g.cuts], g.height > 150 ? 5 : 2)
    // Limits close together share one label.
    const px = (v: number) => ((v - axis.domain[0]) / (axis.domain[1] - axis.domain[0])) * (g.height - MARGIN.top)
    const named = g.k === 'profit' ? [] : g.cuts.reduce<number[]>((a, c) => (!a.length || px(c) - px(a[a.length - 1]) >= 11 ? [...a, c] : a), [])
    return (
      <div key={g.k} className={j ? 'mt-3' : ''}>
        <p className="text-xs text-neutral-400" style={{ paddingLeft: LEFT }}><span className="font-medium text-neutral-200">{g.title}</span>{g.note && <span className="ml-2 text-neutral-500">{g.note}</span>}</p>
        <div style={{ height: g.height + (last ? 26 : 0) }}>
          <ComposedChart responsive width="100%" height="100%" data={rows} margin={MARGIN} accessibilityLayer={false}>
            <CartesianGrid stroke={COLORS.grid} vertical={false} />
            <XAxis dataKey="i" type="number" domain={[0, n - 1]} hide={!last} height={26} ticks={t.at.length ? t.at : undefined} tick={AXIS_TICK} stroke={COLORS.axis} tickLine={false} tickMargin={6} interval="equidistantPreserveStart" minTickGap={12} allowDecimals={false}
              tickFormatter={(v: number) => t.format(all.dates[v] ?? all.dates[0])} />
            {valueAxis(g.k === 'profit' ? shortMoney : (v) => String(v).replace('-', '−'), axis)}
            {worst.map((s, k) => <ReferenceArea key={s.from} x1={s.from} x2={s.to} fill={COLORS.strategy} fillOpacity={0.1} stroke="none" label={j ? undefined : { value: k + 1, position: 'insideTop', offset: 4 + 13 * k, fill: COLORS.tick, fontSize: 11 }} />)}
            {g.cuts.map((c) => <ReferenceLine key={c} y={c} stroke={COLORS.split} strokeDasharray="3 3" strokeOpacity={0.7} label={named.includes(c) ? { value: c, position: 'right', fill: COLORS.tick, fontSize: 11 } : undefined} />)}
            <Line dataKey="v" stroke={j ? COLORS.score : COLORS.strategy} strokeWidth={j ? 1.1 : 1.6} dot={false} activeDot={false} isAnimationActive={false} />
          </ComposedChart>
        </div>
      </div>
    )
  })
})
