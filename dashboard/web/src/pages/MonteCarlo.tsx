import { useState } from 'react'
import { usePost } from '../api'
import { accountQuery, pc, usd, useApp } from '../app'
import { Field, INPUT, NumberInput } from '../components/fields'
import { MonteCarloPanel } from '../components/MonteCarloPanel'
import { Panel, Stat, Toggle } from '../components/ui'
import type { ModelResult, MonteCarloResponse } from '../types'

/** Share of histories below 0 and the middle result, read from the bins. */
function outcome(m: ModelResult, edges: number[]) {
  const n = m.hist_counts.reduce((a, b) => a + b, 0)
  let below = 0
  m.hist_counts.forEach((c, i) => { below += edges[i + 1] <= 0 ? c : edges[i] >= 0 ? 0 : (c * -edges[i]) / (edges[i + 1] - edges[i]) })
  return below / n
}
export default function MonteCarlo() {
  const { set } = useApp()
  const [horizon, setHorizon] = useState('252'), [paths, setPaths] = useState('10000'), [block, setBlock] = useState('10'), [seed, setSeed] = useState('42'), [flat, setFlat] = useState(false)
  const n = (v: string, d: number) => (Number.isFinite(Number(v)) && v !== '' ? Number(v) : d)
  const state = usePost<MonteCarloResponse>('/api/monte-carlo', { ...accountQuery(set), horizon: n(horizon, 252), n_paths: n(paths, 10000), block_len: block === 'auto' ? 'auto' : n(block, 10), seed: n(seed, 42), zero_drift: flat })
  const d = state.status === 'done' ? state.data : null, end = d?.bootstrap.bands, last = d?.resolved.horizon ?? 0
  return (
    <div className={'space-y-4 p-4 ' + (state.busy ? 'opacity-60' : '')}>
      <Panel title="$100,000 account" subtitle="Rebuilt from the strategy’s own trading days, drawn in runs so good and bad stretches stay together">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Field label="Trading days ahead"><NumberInput value={horizon} onChange={setHorizon} min={20} max={1260} step={1} /></Field>
          <Field label="Histories"><NumberInput value={paths} onChange={setPaths} min={1000} max={50000} step={1000} /></Field>
          <Field label="Days kept together"><select className={INPUT} value={block} onChange={(e) => setBlock(e.target.value)}>{['1', '5', '10', '20', '40', 'auto'].map((v) => <option key={v} value={v}>{v === 'auto' ? 'worked out' : v}</option>)}</select></Field>
          <Field label="Random seed"><NumberInput value={seed} onChange={setSeed} min={0} step={1} /></Field>
          <div className="self-end pb-1"><Toggle pressed={flat} onChange={setFlat} title="Takes the average day out, so only luck is left">Coin flip</Toggle></div>
        </div>
        {d && end && (
          <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-5">
            <Stat label="Median balance" value={usd(100000 * end.p50[last])} sub={`${pc(end.p50[last] - 1, 1)} after ${last} trading days`} />
            <Stat label="1 in 20 ends below" value={usd(100000 * end.p5[last])} sub={pc(end.p5[last] - 1, 1)} title="5th percentile of the block bootstrap" />
            <Stat label="1 in 20 ends above" value={usd(100000 * end.p95[last])} sub={pc(end.p95[last] - 1, 1)} title="95th percentile of the block bootstrap" />
            <Stat label="Chance to end lower" value={pc(outcome(d.bootstrap, d.hist_edges))} sub="than $100,000" />
            <Stat label="Average of the worst 5%" value={usd(100000 * (1 - d.bootstrap.cvar95))} sub={pc(-d.bootstrap.cvar95, 1)} title="Expected shortfall (CVaR), 95%" />
          </div>
        )}
      </Panel>
      <MonteCarloPanel state={state} />
    </div>
  )
}
