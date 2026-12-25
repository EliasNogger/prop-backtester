// Random entries: the same exits with entries drawn by chance, to see what the entry rule itself adds.
import { LAST_TEXT } from '../../last-day'
import { useState } from 'react'
import { CELL, HEAD, TABLE } from '../../all-parts'
import { useApp } from '../../app'
import { AsyncNotice, Panel, Segmented, Stat } from '../../components/ui'
import { beaten, ENTRY_WORD, tone, useExtra, useSummary, type Entries, type EntryRow } from '../../extra'
import { Every, type Column } from '../../extra-parts'
import type { Num } from '../../robust'
import { count, Histogram, two, type Mark } from '../../robust-charts'

// The results also hold `a`: another time on the same day. It is not shown: the side was chosen from what happened before the real entry, so an earlier draw knows it in advance.
const KEYS = ['day', 'b'] as const
type Key = (typeof KEYS)[number]
const NAME: Record<Key, string> = { day: 'Other day', b: 'Other side' }
const ASKS: Record<Key, string> = {
  day: 'Same time, side and exits, on one of the next 60 trading days, which the choice of side cannot have known.',
  b: 'Same day and time, long or short drawn by chance with the strategy’s own share of longs.',
}
const pts = (v: Num) => (v == null ? '–' : `${v > 0 ? '+' : ''}${v.toFixed(2).replace('-', '−')}`)
const money = (v: Num) => <span className={v == null || v === 0 ? '' : v > 0 ? 'text-emerald-300' : 'text-red-300'}>{pts(v)}</span>

const COLUMNS: Column<EntryRow>[] = [
  ...KEYS.map((k) => ({ name: NAME[k], title: ASKS[k], cell: (r: EntryRow) => <><span className={tone(r[k])}>{ENTRY_WORD[r[k]]}</span><span className="block text-[11px] text-neutral-500">{r[k] === 'cannot' ? ' ' : `beat ${beaten(k === 'day' ? r.beatDay : r.beatB)}`}</span></> })),
  { name: 'Points a trade', title: 'Real entries with the simple exits, after costs', right: true, cell: (r) => money(r.avg) },
]

export default function RandomEntries() {
  const state = useExtra<Entries>('entries'), list = useSummary<EntryRow>('entries')
  return (
    <div className={`mx-auto w-full max-w-[1680px] space-y-4 p-4 ${state.busy ? 'opacity-60' : ''}`}>
      {state.status === 'done' ? <Page d={state.data} /> : <AsyncNotice state={state} what="the random entries" errorTitle="Not worked out yet" />}
      <Every got={list.got} error={list.error} columns={COLUMNS} note={`With about ${list.got?.total ?? 50} strategies, 2 or 3 pass a test like this by accident. All of them were also made to earn money on these years, so a pass is expected more than it is proof.`} />
    </div>
  )
}

function Page({ d }: { d: Entries }) {
  const { info } = useApp()
  const [which, setWhich] = useState<Key>('day'), x = d[which]
  const sorted = [...x.values].sort((a, b) => a - b), at = (q: number) => sorted[Math.floor(q * (sorted.length - 1))]
  const real = d.real.avg[0]
  const marks: Mark[] = sorted.length ? [{ v: at(0.5), label: `Middle draw ${pts(at(0.5))}`, dash: '2 3' }, { v: at(0.95), label: `Top 5% from ${pts(at(0.95))}`, dash: '6 3' }, ...(real == null ? [] : [{ v: real, label: `Real entries ${pts(real)}`, strong: true }])] : []
  return (
    <>
      <div className="surface rounded-md border border-neutral-800 px-5 py-4">
        <p className="text-neutral-400">Does the entry rule add anything, or does the money come from the exits and from NQ rising?</p>
        <div className="mt-2 grid gap-4 md:grid-cols-2">
          {KEYS.map((k) => (
            <div key={k}>
              <p className="text-xs text-neutral-400">{NAME[k]}</p>
              <p className={'text-lg font-semibold ' + tone(d[k].verdict)}>{ENTRY_WORD[d[k].verdict]}</p>
              <p className="text-xs text-neutral-500">{d[k].verdict === 'cannot' ? (d.row.n < 30 ? 'Fewer than 30 trades.' : k === 'b' ? 'It nearly always takes the same side.' : 'Too little to compare.') : `Better than ${beaten(d[k].beat[0])} of ${count(d.draws)} draws.`} {ASKS[k]}</p>
            </div>
          ))}
        </div>
        <p className="mt-2 max-w-[120ch] text-xs text-neutral-500">Entry adds something: better than 95% of the draws over all years and than half in at least two of the three stretches. No sign of it: better than under 80%. Otherwise unclear. These limits were fixed before any result was seen.</p>
      </div>

      <Panel title="Real and random entries with the same simple exits" subtitle="Average result of one trade in points, after costs. Beaten: share of the draws the real entries did better than.">
        <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
          <Stat label="Real entries, points a trade" value={pts(real)} sub={`${count(d.real.n[0])} trades`} />
          <Stat label="Profit factor" value={two(d.real.pf)} sub="with the simple exits" />
          <Stat label={`${info.name}, own exits`} value={pts(d.own.avg)} sub={`points a trade, profit factor ${two(d.own.pf)}`} />
          <Stat label="Other days, middle draw" value={pts(d.day.avg[0])} sub={`other side ${pts(d.b.avg[0])}`} />
        </div>
        <table className={TABLE} aria-label="By stretch of years">
          <thead><tr>
            <th scope="col" className={HEAD + '!static text-left'}>Years</th><th scope="col" className={HEAD + '!static text-right'}>Trades</th><th scope="col" className={HEAD + '!static text-right'}>Real</th>
            {KEYS.map((k) => <th key={k} scope="col" title={ASKS[k]} className={HEAD + '!static text-right'}>{NAME[k]}: middle, beaten</th>)}
          </tr></thead>
          <tbody>
            {['All years', ...d.stretches].map((name, i) => (
              <tr key={name}>
                <td className={CELL}>{name}</td><td className={CELL + 'text-right'}>{count(d.real.n[i] ?? 0)}</td><td className={CELL + 'text-right'}>{money(d.real.avg[i])}</td>
                {KEYS.map((k) => <td key={k} className={CELL + 'text-right'}>{d[k].verdict === 'cannot' ? <span className="text-neutral-500">–</span> : <>{money(d[k].avg[i])}<span className="ml-3 inline-block w-14 text-neutral-200">{beaten(d[k].beat[i])}</span></>}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      <Panel title={`Where the real entries stand among ${count(d.draws)} draws`} subtitle="The grey bars are the draws, all years." actions={<Segmented label="Draws" value={which} onChange={setWhich} options={KEYS.map((k) => ({ value: k, label: NAME[k] }))} />}>
        {x.values.length && real != null ? <Histogram key={which} values={x.values} range={[...x.values, real]} marks={marks} xLabel="Points a trade" noun="Draws" height={340} parts={50} name="Points a trade" />
          : <p className="text-neutral-400">No draws to show: this test cannot tell for this strategy.</p>}
      </Panel>

      <Panel title="How this is made">
        <ul className="max-w-[100ch] list-disc space-y-1 pl-4 text-sm text-neutral-300">
          <li>Every entry, real and drawn, is the open of a minute with 1 tick of slippage, and leaves the same way: the trade’s own starting stop{d.target ? ' and target' : ''} distance from the log, otherwise out at {d.latest}. The stop wins inside a minute, a target needs one tick more than a touch, and no two trades are open at once.</li>
          {d.nostop > 0 && <li>{count(d.nostop)} of {count(d.listed)} trades have no starting stop in the log: they leave at {d.latest}{d.target ? ' or at their target' : ''} only.</li>}
          {d.target === 0 && <li>No target is in the log, so none is used.</li>}
          {d.overnight > 0 && <li>{count(d.overnight)} trades are held overnight. How long each one was held was decided after its entry, so all of them, real and random, are held {d.nights} {d.nights === 1 ? 'night' : 'nights'} and leave at {d.latest}.</li>}
          {d.inside > 0 && <li>{count(d.inside)} trades were filled inside a minute by a resting order. They are entered at the next minute’s open here, so this judges the moment, not the price of the order.</li>}
          {d.skipped > 0 && <li>{count(d.skipped)} real trades are left out because with the simple exits the one before was still open.</li>}
          {d.missing > 0 && <li>{count(d.missing)} trades have no price bar at their entry and are left out.</li>}
          <li>Another time on the same day is left out on purpose: the side was chosen from what happened before the real entry, so an earlier entry would know it in advance and always look better.</li>
          <li>All prices to {LAST_TEXT}, whatever is chosen above.</li>
        </ul>
      </Panel>
    </>
  )
}
