// How the account would have done with more or less slippage.
import { memo } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis } from 'recharts'
import { fmtNum, fmtTicks } from '../format'
import { AXIS_TICK, CHART_MARGIN, COLORS } from '../theme'
import { costSweepView, niceTicks } from '../transform'
import type { BacktestResponse, SegmentKey } from '../types'
import { niceAxis, numTip, tooltip, valueAxis, zeroLine } from './chart'
import { Muted, Panel } from './ui'

const PART = { full: 'whole period', is: 'first 70%', oos: 'last 30%' }
export const CostSweepPanel = memo(function CostSweepPanel({ backtest, segment }: { backtest: BacktestResponse; segment: SegmentKey }) {
  const sweep = backtest.cost_sensitivity, now = backtest.resolved.cost_bps, name = PART[segment]
  const draw = () => {
    if (!sweep) return <Muted>Not worked out: the account was lost at this size.</Muted>
    if (!backtest.metrics[segment]) return <Muted>There is no {name}: the account was lost before it.</Muted>
    const v = costSweepView(sweep, segment, backtest.metrics[segment])
    // The words stay inside the graph: right of a line near the left edge, otherwise left of it.
    const mark = (x: number, text: string, colour: string, edge: 'Top' | 'Bottom') => <ReferenceLine key={text} x={x} stroke={colour} strokeDasharray="4 3" label={{ value: `${text} ${fmtTicks(x)}`, fill: edge === 'Top' ? colour : COLORS.tick, fontSize: 12, position: `inside${edge}${x * 4 < v.end ? 'Left' : 'Right'}` }} />
    return (
      <>
        <LineChart data={v.rows} margin={CHART_MARGIN} width="100%" height={300} responsive>
          <CartesianGrid vertical={false} stroke={COLORS.grid} />
          <XAxis type="number" dataKey="ticks" domain={[0, v.end]} ticks={niceTicks(0, v.end)} tickFormatter={(x: number) => (x === 0 ? '0 ticks' : `${x}`)} tick={AXIS_TICK} tickMargin={6} tickLine={false} stroke={COLORS.axis} />
          {valueAxis(fmtNum, niceAxis([0, ...v.rows.map((r) => r.sharpe)]))}
          {tooltip(numTip, (x) => `${x} ticks of slippage a side`)}
          {zeroLine()}
          {mark(now, 'now', COLORS.split, 'Bottom')}
          {v.zero !== null && !v.far && mark(v.zero, 'break-even', COLORS.down, 'Top')}
          <Line name={`Sharpe, ${name}`} dataKey="sharpe" stroke={COLORS.strategy} strokeWidth={1.5} dot={{ r: 3, stroke: 'none', fill: COLORS.strategy }} isAnimationActive={false} />
        </LineChart>
        <Muted>{v.zero !== null ? `At ${fmtTicks(v.zero)} a side the average day earns nothing${v.far ? ', far beyond this graph' : ''}.` : v.idle ? 'No trades in this part.' : 'It loses money even without slippage.'}</Muted>
      </>
    )
  }
  return <Panel title="How much slippage it can take" subtitle={`Sharpe at every amount of slippage per side, ${name}, fees included`}>{draw()}</Panel>
})
