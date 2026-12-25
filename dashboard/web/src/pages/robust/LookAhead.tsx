// Look-ahead test: the rules run again with made-up prices after a moment. What they did up to it must not change.
import { CELL, HEAD, TABLE } from '../../all-parts'
import { day } from '../../app'
import { AsyncNotice, Panel, Stat } from '../../components/ui'
import { AHEAD_WORD, aheadLine, changed, tone, useExtra, useSummary, when, type Ahead, type AheadRow, type Kind } from '../../extra'
import { Every, type Column } from '../../extra-parts'
import { count } from '../../robust-charts'

const caught = ([c, asked]: [number, number]) => (asked ? `${c} of ${asked}` : '–')
const KINDS: [Kind, string][] = [['entry', 'Entries'], ['exit', 'Exits'], ['quiet', 'Days without a trade']]
const COLUMNS: Column<AheadRow>[] = [
  { name: 'Verdict', cell: (r) => <span className={tone(r.verdict)}>{AHEAD_WORD[r.verdict]}</span> },
  { name: 'Tries changed', right: true, cell: (r) => (r.tries ? <span className={r.hits ? 'text-red-300' : ''}>{r.hits} of {r.tries}</span> : '–') },
  { name: 'Planted cheat caught', title: 'A copy of the strategy that cheats on purpose: how often the test saw it', right: true, cell: (r) => caught(r.twin) },
  { name: 'Trades', right: true, cell: (r) => (r.n == null ? '–' : count(r.n)) },
]

export default function LookAhead() {
  const state = useExtra<Ahead>('ahead'), list = useSummary<AheadRow>('ahead')
  return (
    <div className={`mx-auto w-full max-w-[1680px] space-y-4 p-4 ${state.busy ? 'opacity-60' : ''}`}>
      {state.status === 'done' ? <Page d={state.data} /> : <AsyncNotice state={state} what="the look-ahead test" errorTitle="Not worked out yet" />}
      <Every got={list.got} error={list.error} columns={COLUMNS} note="No look-ahead found is not proof of an edge: it only says the results did not come from prices that were not there yet." />
      <Panel title="How it works">
        <ul className="max-w-[100ch] list-disc space-y-1 pl-4 text-sm text-neutral-300">
          <li>A moment is picked: an entry, an exit, or a usual entry time on a day without a trade. All prices after it are replaced with made-up ones and the rules run again. An honest strategy does exactly the same up to that moment.</li>
          <li>Where a trade was entered or left at the open of a minute, only that open stays real, so reading the rest of that minute is caught too. Where it was filled inside the minute, the whole minute stays real, so a peek at the rest of that one minute would not be caught.</li>
          <li>As a check on the test, a planted cheat runs beside it: the same strategy, leaving out every trade that is behind at the close of the minute after its entry. If the test hardly sees it, it gives no verdict.</li>
        </ul>
      </Panel>
      <Panel title="What it does not cover">
        <ul className="max-w-[100ch] list-disc space-y-1 pl-4 text-sm text-neutral-300">
          <li>It tests the rules as written in this app, which give at least 99% the same trades as the log, not the original script.</li>
          <li>Up to 200 moments are tried, not every one. A cheat that acts rarely can slip through.</li>
          <li>Which days the contract changes and which days close early stay real: they are known ahead.</li>
          <li>News and tags are not part of it.</li>
          <li>A pass is no proof of an edge.</li>
        </ul>
      </Panel>
    </div>
  )
}

function Page({ d }: { d: Ahead }) {
  return (
    <>
      <div className="surface rounded-md border border-neutral-800 px-5 py-4">
        <p className="text-neutral-400">Does the strategy use anything it could not have known yet?</p>
        <p className="mt-1 text-lg font-semibold text-neutral-50"><span className={tone(d.verdict)}>{AHEAD_WORD[d.verdict]}.</span> {aheadLine(d)}</p>
        {d.row.tries > 0 && (
          <div className="mt-3 grid grid-cols-2 gap-4 md:grid-cols-4">
            {KINDS.map(([k, name]) => <Stat key={k} label={name} value={`${d.hits[k] ?? 0} changed`} className={d.hits[k] ? 'text-red-300' : ''} sub={`of ${d.tries[k] ?? 0} tried`} />)}
            <Stat label="Planted cheat" value={caught(d.twin)} sub="times caught" />
          </div>
        )}
        <p className="mt-3 max-w-[120ch] text-xs text-neutral-500">Looks ahead: one changed trade in any try. No verdict with under 30 trades, or when the planted cheat was caught fewer than 3 times. These limits were fixed before any result was seen.</p>
      </div>
      {d.verdict === 'ahead' && (
        <Panel title="What changed" subtitle={`${d.examples.length === 1 ? 'One example' : `${d.examples.length} examples`}. Day and time: up to where the prices were real, New York clock.`}>
          <table className={TABLE} aria-label="Examples of changed trades">
            <thead><tr>{['Day', 'Time', 'Side', 'What changed'].map((h) => <th key={h} scope="col" className={HEAD + '!static text-left'}>{h}</th>)}</tr></thead>
            <tbody>
              {d.examples.map((x, i) => (
                <tr key={i}>
                  <td className={CELL + 'whitespace-nowrap'}>{day(when(x.at).day)}</td><td className={CELL}>{when(x.at).time}{x.open && <span className="text-neutral-500"> open</span>}</td>
                  <td className={CELL}>{x.side > 0 ? 'Long' : 'Short'}</td><td className={CELL}>{changed(x)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
    </>
  )
}
