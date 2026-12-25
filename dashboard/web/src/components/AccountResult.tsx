// What the $100,000 account did over the chosen part of the period. Every figure can stand next to the same figure for simply holding NQ.
import type { ReactNode } from 'react'
import { day } from '../app'
import { DASH, fmtDays, fmtInt, fmtMultiple, fmtNum, fmtPct, fmtPerYear, fmtSignedPct, fmtTicks, fmtTurnover } from '../format'
import type { BacktestResponse, Metrics, SegmentKey } from '../types'
import { Panel, Segmented, Toggle } from './ui'

/** One figure: name, how it reads, what it means. The ones that also exist for holding NQ are in HEADLINE and RISK. */
type Figure = [name: string, read: (m: Metrics) => string, meaning: string]
const gain = (v: number | null) => ((v ?? 0) < 0 ? 'text-red-300' : 'text-emerald-300')
const HEADLINE: [...Figure, colour?: (m: Metrics) => string][] = [
  ['Return a year', (m) => fmtSignedPct(m.cagr), 'Compound annual growth rate (CAGR)', (m) => gain(m.cagr)],
  ['Total return', (m) => fmtSignedPct(m.total_return), 'From the first to the last day of this part', (m) => gain(m.total_return)],
  ['Deepest drop', (m) => fmtPct(m.max_drawdown), 'Maximum drawdown: the largest fall below the best daily balance', () => 'text-red-300'],
  ['Sharpe', (m) => fmtNum(m.sharpe), 'Average return divided by its swings, over a year. The range is its 95% confidence interval (Lo 2002).'],
  ['Sortino', (m) => fmtNum(m.sortino), 'Like Sharpe, counting only the swings downwards'],
]
const RISK: Figure[] = [
  ['Swings a year', (m) => fmtPct(m.ann_vol), 'Annualized volatility of the daily returns'],
  ['Moves with NQ', (m) => fmtNum(m.beta_spy), 'Beta to NQ: how much of a 1% day in NQ shows up in the account'],
  ['Correlation with NQ', (m) => fmtNum(m.corr_spy), '1 always moves the same way, 0 has nothing to do with it, −1 always the opposite'],
  ['Days in the market', (m) => fmtPct(m.pct_days_in_market, 0), 'Share of days with a trade'],
  ['Position to balance', (m) => fmtMultiple(m.avg_gross_exposure), 'Average size of the position. Days without a trade count as 0.'],
]
const TRADES: Figure[] = [
  ['Won', (m) => fmtPct(m.win_rate, 0), 'Share of trades that made money'],
  ['Trades', (m) => fmtInt(m.n_closed_trades) + (m.n_open_trades ? `, ${fmtInt(m.n_open_trades)} open` : ''), 'Trades entered in this part'],
  ['Average hold', (m) => (m.avg_holding_days === 1 ? 'closed the same day' : fmtDays(m.avg_holding_days).replace(/ d$/, ' days')), 'In trading days, the entry day included. The hours are on the Trades page.'],
]
const COSTS: Figure[] = [
  ['Costs a year', (m) => fmtPerYear(m.ann_cost_drag).replace('/yr', ''), 'Fees and slippage, as a share of the balance'],
  ['Traded a year', (m) => fmtTurnover(m.ann_turnover).replace('/yr', ' balance'), 'Turnover: the value of everything bought and sold, in multiples of the balance'],
]
const PARTS: { value: SegmentKey; label: string; title?: string }[] = [
  { value: 'full', label: 'Whole period' },
  { value: 'is', label: 'First 70%', title: 'The first 70% of the days in this period' },
  { value: 'oos', label: 'Last 30%', title: 'The last 30% of the days in this period. This only shows whether the results held up over time: the strategy may have been built on these years.' },
]

/** A short table: the account on the left, holding NQ on the right when asked for. */
function Figures({ title, note, rows, account, nq, children }: { title: string; note?: string; rows: Figure[]; account: Metrics; nq?: Metrics | null; children?: ReactNode }) {
  return (
    <table className="w-full self-start text-sm">
      <thead><tr><th scope="col" className="pb-1.5 text-left font-semibold text-neutral-200">{title}</th><th scope="col" className="pb-1.5 text-right text-xs font-normal whitespace-nowrap text-neutral-500">{note}</th>{nq && <th scope="col" className="w-16 pb-1.5 text-right text-xs font-normal text-neutral-500">NQ</th>}</tr></thead>
      <tbody>
        {rows.map(([name, read, meaning]) => <Line key={name} name={name} meaning={meaning} value={read(account)} nq={nq ? read(nq) : undefined} />)}
        {children}
      </tbody>
    </table>
  )
}
const Line = ({ name, meaning, value, nq }: { name: string; meaning: string; value: string; nq?: string }) => (
  <tr title={meaning} className="border-t border-neutral-800"><td className="py-1.5 text-neutral-400">{name}</td><td className="py-1.5 text-right font-medium text-neutral-100">{value}</td>{nq !== undefined && <td className="py-1.5 text-right text-neutral-500">{nq}</td>}</tr>
)

export function AccountResult({ bt, part, setPart, nq, setNq }: { bt: BacktestResponse; part: SegmentKey; setPart: (p: SegmentKey) => void; nq: boolean; setNq: (on: boolean) => void }) {
  const account = bt.metrics[part], held = nq ? bt.benchmark_metrics[part] : null, { resolved: r, ruin_date: lost, cost_sensitivity: costs } = bt, last = lost ?? r.end
  const first = part === 'oos' ? r.split_date : r.first_evaluated_date, until = part === 'is' && r.split_date < last ? `just before ${day(r.split_date)}` : day(last)
  const bears = () => {
    if (!costs) return 'not worked out'
    const most = costs.break_even_bps[part]
    return most != null ? `${fmtTicks(most)} a side` : account?.ann_turnover === 0 ? 'no trades' : 'loses before costs'
  }
  const buttons = <div className="flex flex-wrap items-center gap-4"><Toggle pressed={nq} onChange={setNq}>Holding NQ</Toggle><Segmented label="Part of the period" value={part} options={PARTS} onChange={setPart} /></div>
  if (!account) return <Panel title="Result" actions={buttons}><p>There is no last part: the account was lost on {lost ? day(lost) : DASH}.</p></Panel>
  return (
    <Panel title="Result" subtitle={`${day(first)} to ${until}, ${fmtInt(account.n_days)} trading days`} actions={buttons}>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-5 pb-6 sm:grid-cols-3 lg:grid-cols-5">
        {HEADLINE.map(([name, read, meaning, colour]) => (
          <li key={name} title={meaning}>
            <p className="text-sm text-neutral-400">{name}</p>
            <p className={`text-3xl leading-tight font-medium tracking-tight ${colour?.(account) ?? 'text-neutral-50'}`}>{read(account)}</p>
            {name === 'Sharpe' && account.sharpe_ci95 && <p className="text-xs text-neutral-400">likely {account.sharpe_ci95.map((v) => fmtNum(v, 1)).join(' to ')}</p>}
            {held && <p className="text-xs text-neutral-400">NQ {read(held)}</p>}
          </li>
        ))}
      </ul>
      <div className="grid gap-x-10 gap-y-6 md:grid-cols-2 xl:grid-cols-3">
        <Figures title="Risk" rows={RISK} account={account} nq={held} />
        <Figures title="Trades" rows={TRADES} account={account} />
        <Figures title="Costs" note={`fees and ${fmtTicks(r.cost_bps)} a side`} rows={COSTS} account={account}>
          <Line name="Slippage it can take" meaning="Break-even: the slippage per side at which the average day earns nothing, after fees" value={bears()} />
        </Figures>
      </div>
    </Panel>
  )
}
