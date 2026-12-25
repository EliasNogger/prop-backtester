// Does this setting still pass if reality is worse than the backtest? One line for each way it could be worse.
import { Fragment, type ReactNode } from 'react'
import { pc, useApp, wholeDays } from '../app'
import { RulesLine, useTerms } from '../components/prop-parts'
import { AsyncNotice, ErrorBox, Key, Panel } from '../components/ui'
import { useEvaluations } from '../hooks'
import { useStress } from '../stress'
import { ABOVE_COIN, DRAWS, GROUPS, MOST_DROP, NAMES, NEAR_COIN, verdictOf, type Id, type Row, type Verdict } from '../stress-core'

const count = (v: number) => v.toLocaleString('en-US')
const points = (v: number) => Math.round(v * 100)
const diff = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}`
const lower = (id: Id) => NAMES[id].charAt(0).toLowerCase() + NAMES[id].slice(1)

/** One quiet line for the Evaluation page. It keeps its room while working, so nothing moves. */
export function StressLine() {
  const { go, info } = useApp(), x = useStress(), v = x.done ? verdictOf(x.rows, 0) : null
  return (
    <p className="mt-3 min-h-10 text-sm text-neutral-400 min-[1280px]:min-h-5">
      {x.error || (x.done && !v) ? null : !v ? 'Stress testing…' : (
        <>
          {points(v.worst.pass!) < points(v.base)
            ? <>Hardest test: {lower(v.worst.id)}, <span className="text-neutral-100">{pc(v.worst.pass)}</span> instead of <span className="text-neutral-100">{pc(v.base)}</span>.</>
            : 'No stress test lowers this chance.'}{' '}
          <button type="button" className="text-neutral-200 underline underline-offset-4 hover:text-neutral-50" onClick={() => go('stress')} title={`${info.name} when reality is worse than the backtest`}>Stress test</button>
        </>
      )}
    </p>
  )
}

export default function StressTest() {
  const { plan, info } = useApp(), t = useTerms(), x = useStress(), ev = useEvaluations()
  if (x.error) return <div className="mx-auto w-full max-w-[1680px] space-y-4 p-4"><RulesLine /><ErrorBox title="The stress test could not be run" detail={x.error} /></div>
  if (ev.status !== 'done') return <div className="p-4"><AsyncNotice state={ev} what="the coin flip" errorTitle="The stress test could not be run" /></div>
  const coin = ev.data.flip.pass, by = new Map(x.rows.map((r) => [r.id, r])), base = by.get('base'), v = x.done ? verdictOf(x.rows, coin) : null
  const open = ev.data.sum.open
  return (
    <div className="mx-auto w-full max-w-[1680px] space-y-4 p-4">
      <RulesLine />
      <Panel title="Does it still work if reality is worse than the backtest?" subtitle={`${t.chance}, started on every real trading day of the period, for ${info.name} at these settings.`}
        actions={<span className="flex flex-wrap gap-4 text-xs text-neutral-400"><Key color="var(--color-neutral-400)" glyph="■">Chance</Key><Key color="var(--color-neutral-50)" glyph="│">Coin flip, {pc(coin)}</Key></span>}>
        <p role="status" className="mb-4 min-h-12 border-b border-neutral-800 pb-3 text-base text-neutral-100">
          {v ? <Say v={v} coin={coin} /> : <span className="text-neutral-400">{x.done ? 'There is nothing to judge.' : 'Working through the tests. The verdict comes when all are in.'}</span>}
        </p>
        <div className={'overflow-x-auto transition-opacity ' + (ev.busy ? 'opacity-50' : '')}>
          <table className="w-full min-w-[34rem] text-sm tabular-nums [&_td]:py-1.5 [&_td]:pl-3 [&_td]:text-right [&_th]:pb-1.5 [&_th]:pl-3 [&_th]:text-right [&_th]:align-bottom [&_th]:font-normal [&_tr>:first-child]:pl-0 [&_tr>:first-child]:text-left">
            <thead className="text-xs text-neutral-400">
              <tr><th>Test</th><th className="w-[34%] !text-left">{t.chance}</th><th>Change in points</th><th>Median trading days</th><th>Chance to fail</th></tr>
            </thead>
            <tbody className="text-neutral-100">
              {GROUPS.map((g) => (
                <Fragment key={g.title}>
                  {g.title && <tr className="border-t border-neutral-700"><th colSpan={5} scope="rowgroup" className="!pt-4 !text-left text-sm !font-semibold text-neutral-50">{g.title}</th></tr>}
                  {g.rows.map(([id, name]) => <Line key={id} name={name} row={by.get(id)} base={base?.pass} coin={coin} hurts={v?.worst.id === id && v.worst.pass! < v.base} />)}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="mt-4 max-w-[100ch] space-y-1 text-xs text-neutral-500">
          <li>Several start days share trades, so differences under 10 points are noise.{open >= 0.05 && ` ${pc(open)} of the accounts are still open when the period ends, and count neither way.`}</li>
          <li>The edge is what the average trade wins after costs. Taking part of it away lowers every trade by the same number of points, so their order and spread stay.</li>
          <li>Extra ticks are per buy or sell, on top of the sidebar's slippage. A target filled by a limit order gets none. A big release is CPI, PPI, jobs, the Fed decision or its press conference.</li>
          <li>Rows with missed trades show the middle one of {DRAWS} random draws.</li>
          <li>Late means only exits done by hand, at the price that many minutes later, never past {plan.flat ? `the plan's closing time of ${plan.flat}` : 'the next price'}. Resting stops and targets stay where they are, also during the delay. A stop that is only checked every few minutes counts as done by hand.</li>
          <li>Verdict, set before any result: holds when every test stays at least {points(ABOVE_COIN)} points above the coin flip and loses at most {points(MOST_DROP)}; fragile when a test is within {points(NEAR_COIN)} points of the coin flip or below; otherwise weakens. "All at once" is not part of it.</li>
        </ul>
      </Panel>
    </div>
  )
}

function Say({ v, coin }: { v: Verdict; coin: number }) {
  const down = points(v.base) - points(v.worst.pass!)
  return (
    <>
      <span className={'mr-2 font-semibold ' + (v.word === 'Holds' ? 'text-emerald-300' : v.word === 'Fragile' ? 'text-red-300' : 'text-neutral-50')}>{v.word}.</span>
      {down > 0 ? `${NAMES[v.worst.id]} hurts most: ${pc(v.worst.pass)} instead of ${pc(v.base)}, against ${pc(coin)} for the coin flip.` : `No test lowers the chance below ${pc(v.base)}. The coin flip has ${pc(coin)}.`}
      {v.unchecked > 0 && <span className="text-neutral-400"> {v.unchecked === 1 ? '1 test could' : `${v.unchecked} tests could`} not be done.</span>}
    </>
  )
}

function Line({ name, row, base, coin, hurts }: { name: string; row?: Row; base?: number; coin: number; hurts: boolean }) {
  const first = (under: ReactNode) => (
    <td className="!whitespace-normal">
      <span className={hurts ? 'font-semibold text-neutral-50' : 'text-neutral-200'}>{name}</span>
      <span className="block text-xs text-neutral-500">{under}</span>
    </td>
  )
  if (!row) return <tr className="border-t border-neutral-800">{first(' ')}<td className="!text-left text-neutral-500">…</td><td /><td /><td /></tr>
  if (row.no || row.pass === undefined) return <tr className="border-t border-neutral-800">{first(' ')}<td colSpan={4} className="!text-left text-neutral-400">No figure: {row.no}.</td></tr>
  const change = base === undefined ? null : points(row.pass) - points(base)
  return (
    <tr className="border-t border-neutral-800">
      {first(row.id === 'base' ? `${count(row.n)} trades` : `${count(row.touched)} of ${count(row.n)} trades${row.note ? `, ${row.note}` : ''}`)}
      <td>
        <div className="flex items-center gap-3">
          <div className="relative h-3 min-w-16 flex-1 bg-neutral-800" role="img" aria-label={`${pc(row.pass)}, coin flip ${pc(coin)}`}>
            <div className={'h-full ' + (row.id === 'base' ? 'bg-neutral-200' : 'bg-neutral-400')} style={{ width: `${row.pass * 100}%` }} />
            <div className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-neutral-50 outline outline-1 outline-neutral-900" style={{ left: `${coin * 100}%` }} />
          </div>
          <span className="w-10 text-right">{pc(row.pass)}</span>
        </div>
      </td>
      <td className="text-neutral-300">{row.id === 'base' || change === null ? '' : diff(change)}</td>
      <td>{row.days === null ? 'none passed' : wholeDays(row.days)}</td>
      <td>{pc(row.fail)}</td>
    </tr>
  )
}
