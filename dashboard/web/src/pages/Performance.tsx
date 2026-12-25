import { useMemo, useState } from 'react'
import { useBacktest } from '../hooks'
import { EquityPanel, RollingPanel } from '../components/BacktestCharts'
import { CalendarPanel } from '../components/CalendarPanel'
import { CostSweepPanel } from '../components/CostSweepPanel'
import { AccountResult } from '../components/AccountResult'
import { AsyncNotice, Segmented } from '../components/ui'
import { atRisk } from '../same-risk'
import { firstOosIndex, seriesRows } from '../transform'
import type { SegmentKey } from '../types'

const NQ = { name: 'Holding NQ', phrase: 'holding NQ', short: 'NQ', tag: 'NQ' }
const SAME = { ...NQ, name: 'NQ at the same risk' }
export default function Performance() {
  const state = useBacktest(), bt = state.status === 'done' ? state.data : null
  const [bench, setBench] = useState(true), [same, setSame] = useState(true), [log, setLog] = useState(false), [segment, setSegment] = useState<SegmentKey>('full')
  const rows = useMemo(() => (bt ? seriesRows(bt.series).rows : []), [bt])
  // NQ held whole swings so much more than most strategies that it sets the scale and they look flat. So the graph starts with NQ cut to their size.
  const scaled = useMemo(() => atRisk(rows), [rows])
  if (!bt) return <div className="p-5"><AsyncNotice state={state} what="the backtest" errorTitle="This backtest could not be run" /></div>
  const first = firstOosIndex(bt.series.is_oos)
  return (
    <div className={'mx-auto w-full max-w-[1680px] space-y-4 p-4 transition-opacity ' + (state.busy ? 'opacity-50' : '')}>
      <AccountResult bt={bt} nq={bench} setNq={setBench} part={segment} setPart={setSegment} />
      {bench && <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-xs text-neutral-400">
        {same && <span>NQ held at {scaled.k.toFixed(2)}× the $100,000, so it swings as much a day as the strategy.</span>}
        <Segmented label="NQ in the balance graph" value={same ? 'same' : 'plain'} onChange={(v) => setSame(v === 'same')} options={[{ value: 'same', label: 'NQ at the same risk' }, { value: 'plain', label: 'Plain NQ', title: 'NQ bought with all of the $100,000' }]} />
      </div>}
      <EquityPanel rows={same ? scaled.rows : rows} firstOos={first} benchmark={same ? SAME : NQ} showBenchmark={bench} onShowBenchmark={setBench} logScale={log} onLogScale={setLog} ruined={bt.ruined} />
      <CalendarPanel calendar={bt.calendar} benchmark={NQ} showBenchmark={bench} />
      <div className="grid gap-4 xl:grid-cols-2">
        <RollingPanel rows={rows} firstOos={first} />
        <CostSweepPanel backtest={bt} segment={segment} />
      </div>
    </div>
  )
}
