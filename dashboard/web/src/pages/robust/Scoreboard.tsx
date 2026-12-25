// Every strategy against every check, and how far the background run is.
import { useState } from 'react'
import { useApp, type StrategyInfo } from '../../app'
import { CELL, HEAD, LINK, TABLE, BUTTON } from '../../all-parts'
import { AsyncNotice, HeaderActions, Segmented } from '../../components/ui'
import { CHECKS, useBoard, type BoardRow, type Check, type Status } from '../../robust'
import { TONE, WORD } from '../../robust-parts'
import { families, keyNumber, lostNote, missing, NONE, num2, passes, runLine, type Filter } from '../../robust-tables'

const ABOUT: Record<Check, string> = {
  settings: 'versions making money in all 3 periods', shuffle: 'shuffled markets doing as well', noise: 'part of the edge kept',
  late: 'PF, late or slipped entry', regime: 'PF, worst kind at 2/3 of days', walk: 'walk-forward vs fixed',
}
let lastFilter: Filter = 'all'

function Run({ status, act }: { status: Status; act: (what: 'start' | 'stop') => Promise<void> }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const line = runLine(status), what = status.state === 'running' ? 'stop' : 'start'
  const go = () => { setBusy(true); setError(''); act(what).catch((e: Error) => setError(e.message)).finally(() => setBusy(false)) }
  return (
    <div className="surface flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-md border border-neutral-800 px-4 py-2.5">
      <span className="text-neutral-200 tabular-nums">{line.text}</span>
      {line.part !== null && status.state !== 'done' && (
        <span role="progressbar" aria-label="Progress of the checks" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(100 * line.part)} className="block h-1 w-40 bg-neutral-800"><span className="block h-full bg-neutral-300" style={{ width: `${100 * line.part}%` }} /></span>
      )}
      {status.errors > 0 && <span className="text-red-300">{status.errors} {status.errors === 1 ? 'error' : 'errors'} in the run</span>}
      {error && <span className="text-red-300">{error}</span>}
      <span className="ml-auto text-xs text-neutral-500">{line.updated && `Updated ${line.updated}`}</span>
      {status.state !== 'done' && <button type="button" className={BUTTON} disabled={busy} onClick={go}>{status.state === 'running' ? 'Pause' : status.state === 'none' ? 'Start' : 'Continue'}</button>}
    </div>
  )
}

export default function Scoreboard() {
  const { catalog, set, change, go } = useApp()
  const { board: got, error, act } = useBoard()
  const [filter, setFilter] = useState(lastFilter)
  if (!got) return <div className="p-5"><AsyncNotice state={error ? { status: 'error', detail: error, httpStatus: 0 } : { status: 'loading' }} what="the scoreboard" errorTitle="The scoreboard could not be loaded" /></div>
  const rows = new Map(got.board?.rows.map((r) => [r.id, r]) ?? []), list = catalog.strategies
  const count = (f: Filter) => list.filter((s) => passes(rows.get(s.id), f)).length
  const groups = families(catalog.groups, list, rows, filter)
  const open = (id: string, page: string) => { change({ s: id }); go(page) }

  const cell = (s: StrategyInfo, r: BoardRow | undefined, c: (typeof CHECKS)[number]) => {
    if (!r) return <span className="text-neutral-500">waiting</span>
    if (r.logonly && c.id !== 'regime') return <span className="text-neutral-500">needs its rules</span>
    const v = r.verdicts[c.id], n = keyNumber(c.id, r), lost = lostNote(c.id, r), tip = (n?.tip ?? missing(c.id, r)) + (lost ? `. ${lost.tip}` : '')
    return (
      <button type="button" title={tip} aria-label={`${s.name}, ${c.name}: ${v ? WORD[v] : 'no verdict'}. ${tip}`} onClick={() => open(s.id, c.page)} className="block w-full rounded px-1 py-0.5 text-left hover:bg-neutral-700/60">
        <span className={'block ' + (v ? TONE[v] + (v === 'mixed' ? '' : ' font-medium') : 'text-neutral-500')}>{v ? WORD[v] : NONE}</span>
        <span className="block text-[11px] leading-4 text-neutral-400">{n ? <><span className={n.loss ? 'text-red-300' : 'text-neutral-200'}>{n.value}</span> {n.unit}</> : NONE}</span>
        {lost && <span className="block text-[11px] leading-4 text-neutral-300">{lost.short}</span>}
      </button>
    )
  }

  return (
    <div className="mx-auto w-full max-w-[1680px] space-y-3 p-4">
      <HeaderActions>
        <Segmented label="Show" value={filter} onChange={(v) => setFilter((lastFilter = v))} options={[{ value: 'all', label: `All ${count('all')}` }, { value: 'holds', label: `Holds everywhere ${count('holds')}` }, { value: 'fails', label: `Fails something ${count('fails')}` }]} />
      </HeaderActions>
      <Run status={got.status} act={act} />
      <div className="surface rounded-md border border-neutral-800">
        <table className={TABLE + ' table-fixed'} aria-label="Every strategy against every check">
          <colgroup><col className="w-[22%]" /><col className="w-[7%]" />{CHECKS.map((c) => <col key={c.id} />)}</colgroup>
          <thead><tr>
            <th scope="col" className={HEAD + 'rounded-tl-md !px-3 text-left'}>Strategy</th>
            <th scope="col" title="Profit factor: money won divided by money lost" className={HEAD + '!px-1 text-right'}>PF</th>
            {CHECKS.map((c) => (
              <th key={c.id} scope="col" title={c.asks} className={HEAD + 'text-left last:rounded-tr-md'}>
                <span className="block font-medium text-neutral-100">{c.name}</span>
                <span className="block text-[11px] leading-4">{ABOUT[c.id]}</span>
              </th>
            ))}
          </tr></thead>
          {groups.map((g) => (
            <tbody key={g.name}>
              <tr><th scope="rowgroup" colSpan={2 + CHECKS.length} className="border-b border-neutral-700 px-3 pt-4 pb-1 text-left text-sm font-semibold text-neutral-50">{g.name}</th></tr>
              {g.list.map((s) => {
                const r = rows.get(s.id), on = s.id === set.s
                return (
                  <tr key={s.id} aria-current={on || undefined} className={on ? 'bg-neutral-800' : 'hover:bg-neutral-800/50'}>
                    <td className={CELL + '!px-3 break-words ' + (on ? 'font-semibold' : '')}><button type="button" className={'text-left ' + LINK} onClick={() => change({ s: s.id })}>{s.name}</button></td>
                    <td className={CELL + '!px-1 text-right ' + (r?.pf != null && r.pf < 1 ? 'text-red-300' : '')} title={r && r.pf === null ? (r.logonly ? 'Needs its rules' : 'Not in the results') : undefined}>{num2(r?.pf)}</td>
                    {CHECKS.map((c) => <td key={c.id} className={CELL + '!px-1'}>{cell(s, r, c)}</td>)}
                  </tr>
                )
              })}
            </tbody>
          ))}
        </table>
        {!groups.length && <p className="px-3 py-4 text-neutral-400">No strategy {filter === 'holds' ? 'holds in all six checks' : 'fails a check'} so far.</p>}
      </div>
      <p className="max-w-[110ch] text-neutral-400">With about {list.length} strategies in the menu, some pass or fail by accident, and all of them were made while looking at these years. A pass is a sign, not proof.</p>
      {got.board && (
        <details className="max-w-[110ch] text-xs text-neutral-400">
          <summary className="cursor-pointer text-sm text-neutral-300 hover:text-neutral-50">The limits behind Holds, Mixed and Fails</summary>
          <dl className="mt-2 space-y-1.5">
            {CHECKS.map((c) => <div key={c.id}><dt className="inline font-medium text-neutral-200">{c.name}. </dt><dd className="inline">{got.board!.rules[c.id]}</dd></div>)}
          </dl>
          <p className="mt-2">These limits were fixed before any strategy was checked.</p>
        </details>
      )}
    </div>
  )
}
