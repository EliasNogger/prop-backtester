// Thousands of futures the account could have, drawn in three ways.
import { memo, useMemo, useState } from 'react'
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, ReferenceLine, Tooltip, XAxis } from 'recharts'
import { fmtInt, fmtMs, fmtPct, fmtSignedPct } from '../format'
import type { Async } from '../state'
import { AXIS_TICK, CHART_MARGIN, COLORS, TOOLTIP_STYLE } from '../theme'
import { blockLengthLabel, fanRows, histogramRows, niceTicks, type FanRow, type HistRow } from '../transform'
import type { ModelResult, MonteCarloResponse } from '../types'
import { niceAxis, tooltip, valueAxis } from './chart'
import { AsyncNotice, ChartTitle, Key, Panel, Segmented } from './ui'

const WAYS = [
  { value: 'bootstrap', label: 'Runs of days', title: 'Real days, drawn in runs of a fixed length (block bootstrap)' },
  { value: 'stationary', label: 'Runs of any length', title: 'Real days, drawn in runs of random length (stationary bootstrap, Politis and Romano)' },
  { value: 'gbm', label: 'Bell curve', title: 'Made-up days with the same average and swings but without rare large ones (geometric Brownian motion)' },
] as const
type Way = (typeof WAYS)[number]['value']
const still = { isAnimationActive: false, dot: false } as const, gain = (multiple: number) => fmtSignedPct(multiple - 1)
const middle = (r: FanRow) => [r.p25, r.p75], wide = (r: FanRow) => [r.p5, r.p95]
const veil = (share: number) => `color-mix(in srgb, ${COLORS.fan} ${share}%, transparent)`

function Fan({ of, days }: { of: ModelResult; days: number }) {
  const rows = useMemo(() => fanRows(of), [of])
  const scale = useMemo(() => { const a = niceAxis(rows.flatMap((r) => [r.p5, r.p95, ...r.paths]).map((v) => v - 1)), [lo, hi] = a.domain; return { domain: [lo + 1, hi + 1] as [number, number], ticks: a.ticks.map((t) => t + 1) } }, [rows])
  const tip = (v: unknown) => (Array.isArray(v) ? v.map(gain).join(' to ') : gain(v as number))
  return (
    <ComposedChart data={rows} margin={CHART_MARGIN} width="100%" height={300} responsive>
      <CartesianGrid vertical={false} stroke={COLORS.grid} />
      <XAxis type="number" dataKey="t" domain={[0, days]} ticks={niceTicks(0, days)} tickFormatter={(t: number) => (t === 0 ? 'start' : `day ${t}`)} tick={AXIS_TICK} tickMargin={6} tickLine={false} stroke={COLORS.axis} />
      {valueAxis((v) => fmtSignedPct(v - 1, 0), scale)}
      {tooltip(tip, (t) => `After ${t} trading days`)}
      <ReferenceLine y={1} stroke={COLORS.axis} />
      <Area name="9 in 10" dataKey={wide} fill={COLORS.fan} fillOpacity={0.12} stroke="none" {...still} />
      <Area name="Middle half" dataKey={middle} fill={COLORS.fan} fillOpacity={0.25} stroke="none" {...still} />
      {of.sample_paths.map((_, i) => <Line key={i} dataKey={(r: FanRow) => r.paths[i]} stroke={COLORS.path} strokeWidth={0.75} strokeOpacity={0.3} tooltipType="none" activeDot={false} {...still} />)}
      <Line name="Median" dataKey="p50" stroke={COLORS.fan} strokeWidth={2} {...still} />
    </ComposedChart>
  )
}
function Ends({ of, edges }: { of: ModelResult; edges: number[] }) {
  const bars = useMemo(() => histogramRows(of.hist_counts, edges), [of, edges]), [lo, hi] = [edges[0], edges.at(-1)!]
  const where = (b?: HistRow) => (!b ? '' : b.tail === 'low' ? `below ${fmtSignedPct(b.hi)}, with everything lower` : b.tail === 'high' ? `above ${fmtSignedPct(b.lo)}, with everything higher` : `${fmtSignedPct(b.lo)} to ${fmtSignedPct(b.hi)}`)
  return (
    <BarChart data={bars} margin={CHART_MARGIN} barCategoryGap={1} width="100%" height={300} responsive>
      <CartesianGrid vertical={false} stroke={COLORS.grid} />
      <XAxis type="number" dataKey="mid" domain={[lo, hi]} ticks={niceTicks(lo, hi)} tickFormatter={(v: number) => fmtSignedPct(v, 0)} tick={AXIS_TICK} tickLine={false} stroke={COLORS.axis} />
      {valueAxis(fmtInt)}
      <Tooltip {...TOOLTIP_STYLE} cursor={{ fill: COLORS.grid }} isAnimationActive={false} labelFormatter={(_, on) => where(on?.[0]?.payload)} formatter={(n, _, { payload }) => [`${fmtInt(Number(n))} (${fmtPct((payload as HistRow).share)})`, 'Histories']} />
      <Bar dataKey="count" fill={COLORS.hist} fillOpacity={0.75} isAnimationActive={false} />
      <ReferenceLine x={-of.var95} stroke={COLORS.down} strokeWidth={1.5} label={{ position: 'insideTopLeft', fontSize: 12, fill: COLORS.down, value: `1 in 20 ends below ${fmtSignedPct(-of.var95)}` }} />
    </BarChart>
  )
}

const LOSS = [['var95', '1 in 20 loses more than', 'Value at risk, 95%'], ['cvar95', 'Average of the worst 5%', 'Expected shortfall, 95%'], ['var99', '1 in 100 loses more than', 'Value at risk, 99%'], ['cvar99', 'Average of the worst 1%', 'Expected shortfall, 99%']] as const
function Losses({ of }: { of: MonteCarloResponse }) {
  const from = [['Runs of days', of.bootstrap], ['Any length', of.stationary], ['Bell curve', of.gbm], ['By formula', of.closed_form_gbm]] as const
  return (
    <table className="w-full self-start text-right text-sm">
      <thead><tr className="text-xs text-neutral-400"><th className="pb-2 text-left text-sm font-medium text-neutral-200">Loss by the end</th>{from.map(([name]) => <th key={name} className="pb-2 pl-3 font-normal">{name}</th>)}</tr></thead>
      <tbody>{LOSS.map(([k, name, title]) => <tr key={k} title={title} className="border-t border-neutral-800"><td className="py-1.5 text-left text-neutral-400">{name}</td>{from.map(([way, r]) => <td key={way} className="py-1.5 pl-3">{r[k] >= 0 ? fmtPct(r[k]) : `none, ${fmtSignedPct(-r[k])}`}</td>)}</tr>)}</tbody>
    </table>
  )
}
function Source({ of: { resolved: r, elapsed_ms_total } }: { of: MonteCarloResponse }) {
  const facts = [
    ['Real days', fmtInt(r.n_hist)],
    ['Average day', `${fmtSignedPct(r.mu_daily, 3)}, ${fmtSignedPct(r.mu_daily * 252)} a year${r.zero_drift ? ', taken out' : ''}`],
    ['Swings a day', `${fmtPct(r.sigma_daily, 2)}, ${fmtPct(r.sigma_daily * 252 ** 0.5)} a year`],
    ['Days kept together', blockLengthLabel(r)], ['Time', fmtMs(elapsed_ms_total)],
  ]
  return (
    <div className="text-sm">
      <h3 className="pb-2 font-medium text-neutral-200">What it was drawn from</h3>
      <dl>{facts.map(([name, v]) => <div key={name} className="flex gap-4 border-t border-neutral-800 py-1.5"><dt className="grow text-neutral-400">{name}</dt><dd className="text-right">{v}</dd></div>)}</dl>
    </div>
  )
}

export const MonteCarloPanel = memo(function MonteCarloPanel({ state }: { state: Async<MonteCarloResponse> }) {
  const [way, setWay] = useState<Way>('bootstrap'), got = state.status === 'done' ? state.data : null
  return (
    <Panel title="Where the account could end up" subtitle={got && `${fmtInt(got.resolved.n_paths)} random histories, ${got.resolved.horizon} trading days ahead`} actions={got && <Segmented label="How the days are drawn" options={WAYS} value={way} onChange={setWay} />}>
      <AsyncNotice state={state} what="the futures" errorTitle="The futures could not be worked out" />
      {got && (
        <div className="grid gap-x-10 gap-y-6 xl:grid-cols-2">
          <div className="min-w-0">
            <ChartTitle legend={<><Key color={COLORS.fan}>median</Key><Key color={veil(45)} glyph="■">middle half</Key><Key color={veil(22)} glyph="■">9 in 10</Key><Key color={COLORS.path}>20 examples</Key></>}>Return over time</ChartTitle>
            <Fan of={got[way]} days={got.resolved.horizon} />
          </div>
          <div className="min-w-0"><ChartTitle>Return at the end, number of histories</ChartTitle><Ends of={got[way]} edges={got.hist_edges} /></div>
          <Losses of={got} />
          <Source of={got} />
        </div>
      )}
    </Panel>
  )
})
