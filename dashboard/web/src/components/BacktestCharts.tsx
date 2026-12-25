// The balance, how far it is below its best, and the past year seen from every day. Pointing at a day marks it in all of them.
import { memo, useMemo, type PropsWithChildren } from 'react'
import { Area, CartesianGrid, ComposedChart, Line } from 'recharts'
import { fmtNum, fmtPct } from '../format'
import { BACKTEST_SYNC_ID, CHART_MARGIN, COLORS } from '../theme'
import { equityLogAxis, type BenchmarkLabels, type SeriesRow } from '../transform'
import { dateAxis, moneyTip, niceAxis, numTip, oosMarks, pctTip, shortMoney, tooltip, valueAxis, zeroLine } from './chart'
import { ChartTitle, Key, Muted, Panel, Segmented, Toggle } from './ui'

const still = { isAnimationActive: false, dot: false } as const
type Days = { rows: SeriesRow[]; firstOos: number }
function OverDays({ rows, firstOos, height, named = false, children }: PropsWithChildren<Days & { height: number; named?: boolean }>) {
  return (
    <ComposedChart syncId={BACKTEST_SYNC_ID} data={rows} margin={CHART_MARGIN} width="100%" height={height} responsive>
      <CartesianGrid vertical={false} stroke={COLORS.grid} />
      {dateAxis(rows)}
      {oosMarks(rows, firstOos, named)}
      {children}
    </ComposedChart>
  )
}

type Balance = Days & { benchmark: BenchmarkLabels; showBenchmark: boolean; onShowBenchmark: (on: boolean) => void; logScale: boolean; onLogScale: (on: boolean) => void; ruined: boolean }
export const EquityPanel = memo(function EquityPanel({ rows, firstOos, benchmark, showBenchmark: both, onShowBenchmark, logScale, onLogScale, ruined }: Balance) {
  const dollars = useMemo(() => niceAxis(rows.flatMap((r) => (both ? [r.equity, r.benchmark] : r.equity))), [rows, both])
  const percent = useMemo(() => (ruined ? null : equityLogAxis(rows, both)), [rows, both, ruined]), log = logScale && percent !== null      // $0 has no place on a percent scale
  const below = useMemo(() => niceAxis([-0.01, 0, ...rows.map((r) => r.drawdown)], 3), [rows]), digits = below.ticks.every((t) => Number.isInteger(+(t * 100).toFixed(6))) ? 0 : 1
  return (
    <Panel title="Balance" subtitle="The $100,000 account after all costs" actions={
      <div className="flex flex-wrap items-center gap-4">
        <Toggle pressed={both} onChange={onShowBenchmark}>{benchmark.name}</Toggle>
        <fieldset disabled={!percent} className="disabled:opacity-50" title={percent ? undefined : 'The account was lost, and a percent scale cannot show $0'}>
          <Segmented label="Scale" value={log ? 'log' : 'dollars'} onChange={(v) => onLogScale(v === 'log')} options={[{ value: 'dollars', label: 'Dollars', title: 'Equal distances are equal amounts' }, { value: 'log', label: 'Percent', title: 'Equal distances are equal percentages (log scale)' }]} />
        </fieldset>
      </div>
    }>
      <OverDays rows={rows} firstOos={firstOos} height={300} named>
        {valueAxis(shortMoney, log ? { ...percent, log } : dollars)}
        {tooltip(moneyTip)}
        {both && <Line name={benchmark.name} dataKey="benchmark" stroke={COLORS.benchmark} strokeWidth={1.25} {...still} />}
        <Line name="Strategy" dataKey="equity" stroke={COLORS.strategy} strokeWidth={1.75} {...still} />
      </OverDays>
      <div className="h-5" />
      <ChartTitle legend={<><Key color={COLORS.strategy}>Strategy</Key>{both && <Key color={COLORS.benchmark}>{benchmark.name}</Key>}</>}>Below its best balance</ChartTitle>
      <OverDays rows={rows} firstOos={firstOos} height={130}>
        {valueAxis((v) => fmtPct(v, digits), below)}
        {tooltip(pctTip)}
        <Area name="Below its best" dataKey="drawdown" stroke={COLORS.down} fill={COLORS.down} fillOpacity={0.22} {...still} />
      </OverDays>
    </Panel>
  )
})

const YEAR = [{ key: 'rollingSharpe', title: 'Sharpe', hint: undefined, tip: 'Sharpe, past year', height: 150, digits: 1, count: 4, colour: COLORS.strategy }, { key: 'rollingBeta', title: 'Moves with NQ', hint: 'Beta to NQ: how much of a 1% day in NQ shows up in the account', tip: 'Beta, past year', height: 120, digits: 2, count: 3, colour: COLORS.score }] as const
export const RollingPanel = memo(function RollingPanel({ rows, firstOos }: Days) {
  if (!rows.some((r) => r.rollingSharpe !== null)) return <Panel title="Over the past year"><Muted>This needs more than 252 trading days. The period has {rows.length}.</Muted></Panel>
  return (
    <Panel title="Over the past year" subtitle="Each day looks back 252 trading days, so the first year is empty">
      <div className="grid gap-5">
        {YEAR.map((g) => (
          <div key={g.key} title={g.hint} className="min-w-0">
            <ChartTitle>{g.title}</ChartTitle>
            <OverDays rows={rows} firstOos={firstOos} height={g.height}>
              {valueAxis((v) => fmtNum(v, g.digits), niceAxis([0, ...rows.map((r) => r[g.key])], g.count))}
              {tooltip(numTip)}
              {zeroLine()}
              <Line name={g.tip} dataKey={g.key} stroke={g.colour} strokeWidth={1.5} {...still} />
            </OverDays>
          </div>
        ))}
      </div>
    </Panel>
  )
})
