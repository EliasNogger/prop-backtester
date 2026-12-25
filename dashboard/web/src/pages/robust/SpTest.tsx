// S&P test: the same rules on the S&P 500 future, next to NQ over the same dates.
import { CELL, HEAD, TABLE } from '../../all-parts'
import { pc } from '../../app'
import { AsyncNotice, Panel } from '../../components/ui'
import { MARKET_WORD, tone, useExtra, useSummary, type Figures, type Market, type MarketRow } from '../../extra'
import { Every, type Column } from '../../extra-parts'
import type { Num } from '../../robust'
import { count, two } from '../../robust-charts'

const factor = (v: Num) => <span className={v != null && v < 1 ? 'text-red-300' : ''}>{two(v)}</span>
const pts = (v: Num) => <span className={v == null || v === 0 ? '' : v > 0 ? 'text-emerald-300' : 'text-red-300'}>{v == null ? '–' : `${v > 0 ? '+' : ''}${v.toFixed(2).replace('-', '−')}`}</span>
const PROVES = 'Failing here does not prove a strategy bad, as NQ and the S&P are different markets, and passing is only a mild plus as they move together.'
const COLUMNS: Column<MarketRow>[] = [
  { name: 'Verdict', cell: (r) => <span className={tone(r.verdict)}>{MARKET_WORD[r.verdict]}</span> },
  { name: 'NQ PF', title: 'Profit factor on NQ over the same dates', right: true, cell: (r) => factor(r.nq) },
  { name: 'S&P PF', title: 'Profit factor on the S&P, own settings', right: true, cell: (r) => factor(r.es) },
  { name: 'S&P PF, scaled', title: 'Point settings made smaller by the ratio of the daily ranges', right: true, cell: (r) => (r.scaled == null ? <span className="text-neutral-500">{r.es == null ? '–' : 'same'}</span> : factor(r.scaled)) },
  { name: 'S&P trades', right: true, cell: (r) => (r.n == null ? '–' : count(r.n)) },
]

export default function SpTest() {
  const state = useExtra<Market>('other'), list = useSummary<MarketRow>('other')
  if (list.got && list.got.state === null && !list.got.rows.length) return (
    <div className="max-w-prose space-y-2 p-5 text-neutral-300">
      <p className="font-semibold text-neutral-50">No S&P prices yet</p>
      <p>This test runs the same rules on the S&P 500 future, to see whether they only fit NQ. It needs one-minute prices of that future: python tools/import_prices.py es.csv --es. With them it runs by itself after the other robustness checks.</p>
    </div>
  )
  return (
    <div className={`mx-auto w-full max-w-[1680px] space-y-4 p-4 ${state.busy ? 'opacity-60' : ''}`}>
      {state.status === 'done' ? <Page d={state.data} /> : <AsyncNotice state={state} what="the S&P test" errorTitle="Not worked out yet" />}
      <Every got={list.got} error={list.error} columns={COLUMNS} note={`${PROVES} With about ${list.got?.total ?? 50} strategies, some pass or fail by accident.`} />
    </div>
  )
}

function Page({ d }: { d: Market }) {
  const names = ['All years', ...d.stretches]
  const cells = (f: Figures | undefined, n = true) => (f ? <>{n && <td className={CELL + 'text-right'}>{count(f.n)}</td>}<td className={CELL + 'text-right'}>{factor(f.pf)}</td><td className={CELL + 'text-right'}>{pts(f.avg)}</td></> : null)
  return (
    <>
      <div className="surface rounded-md border border-neutral-800 px-5 py-4">
        <p className="text-neutral-400">Do the same rules also work on the S&P 500 future?</p>
        <p className="mt-1 text-lg font-semibold text-neutral-50"><span className={tone(d.verdict)}>{MARKET_WORD[d.verdict]}.</span> {d.why ?? (d.es && d.nq ? `Profit factor ${two(d.es[0].pf)} on the S&P, ${two(d.nq[0].pf)} on NQ over the same dates.` : '')}</p>
        <p className="mt-1 max-w-[110ch] text-sm text-neutral-300">{PROVES}</p>
        <p className="mt-1 max-w-[110ch] text-xs text-neutral-500">Also works: profit factor on the S&P at least 1.05 and at least a third of what NQ has above 1.00. Does not carry over: under 1.00. Otherwise weak. Judged on the strategy’s own settings, after costs. These limits were fixed before any result was seen.</p>
      </div>
      {d.nq && d.es && (
        <Panel title="NQ and the S&P over the same dates" subtitle={`${d.since} to ${d.to}. Average result of one trade in points at NQ’s level, after costs.`}>
          <table className={TABLE} aria-label="NQ and the S&P by stretch of years">
            <thead>
              <tr><th scope="col" rowSpan={2} className={HEAD + 'text-left'}>Years</th><th scope="colgroup" colSpan={3} className={HEAD + '!static text-right'}>NQ</th><th scope="colgroup" colSpan={3} className={HEAD + '!static text-right'}>S&P, own settings</th>{d.scaled && <th scope="colgroup" colSpan={2} className={HEAD + '!static text-right'}>S&P, scaled</th>}</tr>
              <tr>{['Trades', 'PF', 'Points', 'Trades', 'PF', 'Points', ...(d.scaled ? ['PF', 'Points'] : [])].map((h, i) => <th key={i} scope="col" className={HEAD + '!static text-right'}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {names.map((name, i) => <tr key={name}><td className={CELL}>{name}</td>{cells(d.nq![i])}{cells(d.es![i])}{d.scaled && cells(d.scaled[i], false)}</tr>)}
            </tbody>
          </table>
        </Panel>
      )}
      <Panel title="How this is made">
        <ul className="max-w-[100ch] list-disc space-y-1 pl-4 text-sm text-neutral-300">
          <li>The S&P prices get the same minutes as NQ and are multiplied by one number for each contract, so that they stand at NQ’s level. The number never changes inside a contract and comes from its first day.</li>
          <li>Slippage is one real S&P tick at that level (to the nearest NQ tick), the commission is NQ’s.</li>
          <li>The S&P moves less: its average day is {pc(d.ratio)} of NQ’s. {d.scaled ? 'The scaled columns make stops, targets and other settings in points smaller by that much. Settings given as times the range scale by themselves.' : d.es ? 'This strategy has no setting in points, so there is nothing to scale.' : ''}</li>
          <li>{pc(d.filled, 1)} of the minutes had no S&P trade and keep the last price. {count(d.left_out)} days with too little S&P data are left out on both markets. The S&P prices start in January 2014; the first months only warm up the averages.</li>
        </ul>
      </Panel>
    </>
  )
}
