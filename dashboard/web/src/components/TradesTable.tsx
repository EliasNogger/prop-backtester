// Every trade of the account, to filter, sort and download. Only the rows in view are drawn, so 10,000 trades stay quick.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useGet } from '../api'
import { day, pc, tone, useApp } from '../app'
import { toCsv } from '../csv'
import { FEW, TAGS, type TagId } from '../tags'
import { fits, isOn, NOT_KNOWN, useTags, type TagPick } from '../trade-tags'
import { clock, count, download, num, span, totals, usd, type LogTrade } from '../stat-log'
import { INPUT } from './fields'
import { Panel, Toggle } from './ui'

type Key = 'market' | 'n' | 'd' | 's' | 'at' | 'xd' | 'ep' | 'xp' | 'q' | 'pnl' | 'share' | 'best' | 'worst' | 'held' | 'loss' | 'why' | 'news' | 'after'
type Column = { key: Key; label: string; title?: string; left?: true; of: (t: LogTrade) => number | string | null; cell: (t: LogTrade) => string; tone?: (t: LogTrade) => string; tip?: (t: LogTrade) => string }
const price = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
/** A release counts when it came while the trade was open, or up to 5 minutes before the entry. */
type Near = Record<string, [kind: string, entry: number, exit: number][]>
const NEWS: Record<string, string> = { fomc: 'Fed decision', presser: 'Fed press conference', minutes: 'Fed minutes', jobs: 'Jobs report', cpi: 'CPI', ppi: 'PPI', gdp: 'GDP', pce: 'PCE', retail: 'Retail sales', ism_mfg: 'ISM manufacturing', ism_serv: 'ISM services', jolts: 'JOLTS', confidence: 'Consumer confidence' }
const HEIGHT = 560
/** The table width each column needs before it is shown. Those not named here always are. */
const FROM: Partial<Record<Key, number>> = { at: 700, q: 760, xd: 830, worst: 900, best: 960, loss: 1010, ep: 1120, xp: 1120, news: 1200, share: 1300, after: 1300 }
const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']
const weekday = (d: string) => new Date(d + 'T12:00Z').getUTCDay() - 1
// The weekday has a filter of its own.
const KINDS = TAGS.filter((x) => x.id !== 'weekday')
const NO_TAGS: TagPick[] = [{ id: '', g: '' }, { id: '', g: '' }]

function Heading({ column: c, sorted, onSort }: { column: Column; sorted?: 'ascending' | 'descending'; onSort: (key: Key) => void }) {
  return (
    <th scope="col" aria-sort={sorted} title={c.title} className={'cursor-pointer bg-neutral-900 px-1.5 pt-2 pb-1.5 font-normal whitespace-nowrap hover:text-neutral-100 ' + (c.left ? 'text-left ' : 'text-right ') + (sorted ? 'text-neutral-100' : '')} onClick={() => onSort(c.key)}>
      <button type="button">{c.label}</button><span aria-hidden className="ml-0.5 inline-block w-2">{sorted && { ascending: '↑', descending: '↓' }[sorted]}</span>
    </th>
  )
}

export const TradesTable = memo(function TradesTable({ trades }: { trades: LogTrade[] }) {
  const { info, period, go, set } = useApp()
  const facts = info.facts, whole = trades.every((t) => t.q % 10 === 0), unit = whole ? info.inst.code : info.inst.micro || info.inst.code, size = (t: LogTrade) => (whole ? t.q / 10 : t.q)
  const [sort, setSort] = useState<{ key: Key; up: boolean }>({ key: 'n', up: false }), [top, setTop] = useState(0)
  const [f, setF] = useState({ side: '', result: '', why: '', year: '', week: '', news: '', text: '' })
  const box = useRef<HTMLDivElement>(null), frame = useRef<HTMLDivElement>(null), [width, setWidth] = useState(1000), [every, setEvery] = useState(false)
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    o.observe(frame.current!)
    return () => o.disconnect()
  }, [])
  // The table is made anew for every log, so this stays the log's strategy while the next one loads.
  const [s] = useState(set.s), tags = useTags(s), [picked, setPicked] = useState(NO_TAGS)
  const got = useGet<Near>(`/api/news?s=${s}`), near = got.status === 'done' && !got.busy ? got.data : null
  const news = useCallback((t: LogTrade) => (near?.[[t.d, t.et, t.xt, t.s, t.ep, t.xp].join('|')] ?? []).filter(([, , x]) => x >= 0).map(([k]) => NEWS[k] ?? k), [near])
  const columns = useMemo<Column[]>(() => {
    const all: (Column | false)[] = [
      { key: 'n', label: '#', title: 'Number in the log', of: (t) => t.n, cell: (t) => String(t.n) },
      { key: 'd', label: 'Day', title: 'Trading day of the entry', left: true, of: (t) => t.d, cell: (t) => day(t.d) + (t.est ? ' est.' : '') },
      { key: 's', label: 'Side', left: true, of: (t) => t.s, cell: (t) => (t.s > 0 ? 'Long' : 'Short') },
      { key: 'at', label: 'In', title: 'Entry time, New York', of: (t) => t.at, cell: (t) => t.et },
      { key: 'xd', label: 'Out', title: 'Exit time, New York', of: (t) => t.xd + clock(t.at + t.held), cell: (t) => (t.xd === t.d ? t.xt : `${day(t.xd).slice(0, -5)} ${t.xt}`) },
      { key: 'ep', label: 'Entry', of: (t) => t.ep, cell: (t) => price(t.ep) }, { key: 'xp', label: 'Exit', of: (t) => t.xp, cell: (t) => price(t.xp) },
      { key: 'q', label: unit, title: 'Contracts', of: (t) => t.q, cell: (t) => count(size(t)) },
      { key: 'pnl', label: 'Result', title: 'After all costs', of: (t) => t.pnl, cell: (t) => usd(t.pnl, true), tone: (t) => tone(t.pnl) },
      { key: 'market', label: 'Market', title: 'The market when the trade was opened', left: true, of: (t) => tags?.get(t.n)?.short ?? null, cell: (t) => (tags ? (tags.get(t.n)?.short ?? NOT_KNOWN) : '…'), tip: (t) => tags?.get(t.n)?.line ?? NOT_KNOWN },
      { key: 'share', label: 'Of balance', title: 'Result as a share of the balance before the trade', of: (t) => t.pnl / t.before, cell: (t) => pc(t.pnl / t.before, 2).replace('−0.00%', '0.00%'), tone: (t) => tone(t.pnl) },
      facts.hasMfe && { key: 'best', label: 'Best', title: 'Best open result while the trade ran, before costs', of: (t) => t.best, cell: (t) => usd(t.best) },
      facts.hasMae && { key: 'worst', label: 'Worst', title: 'Worst open result while the trade ran, before costs', of: (t) => t.worst, cell: (t) => usd(t.worst) },
      { key: 'held', label: 'Held', of: (t) => t.held, cell: (t) => span(t.held) },
      facts.hasStop && { key: 'loss', label: 'Stop', title: 'Distance from the entry to the starting stop, in points. The exit can be further away when a strategy only checks its stop at the close of a candle', of: (t) => t.loss, cell: (t) => num(t.loss) },
      { key: 'why', label: 'Closed by', left: true, of: (t) => t.why, cell: (t) => t.why },
      { key: 'news', label: 'News', title: 'Big US releases while the trade was open, or up to 5 minutes before its entry', left: true, of: (t) => news(t).join(', ') || null, cell: (t) => { const a = news(t); return near ? a.length > 1 ? `${a[0]} +${a.length - 1}` : (a[0] ?? '') : '…' } },
      { key: 'after', label: 'Balance', title: 'After the trade', of: (t) => t.before + t.pnl, cell: (t) => usd(t.before + t.pnl) },
    ]
    return all.filter((c) => c !== false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facts, unit, news, tags])
  const picks = useMemo(() => ({ why: [...new Set(trades.map((t) => t.why))].sort(), year: [...new Set(trades.map((t) => t.d.slice(0, 4)))] }), [trades])
  const rows = useMemo(() => {
    const text = f.text.trim().toLowerCase()
    const some = trades.filter((t) => fits(tags?.get(t.n), picked) && (!f.side || t.s === Number(f.side)) && (!f.result || t.pnl > 0 === (f.result === 'won')) && (!f.why || t.why === f.why) && (!f.year || t.d.startsWith(f.year)) && (!f.week || weekday(t.d) === Number(f.week)) && (!f.news || (f.news === 'any' ? news(t).length > 0 : f.news === 'none' ? !news(t).length : news(t).includes(f.news))) && (!text || String(t.n) === text || t.d.startsWith(text) || day(t.d).toLowerCase().includes(text)))
    // Nulls go last in both directions; ties keep the order of the log.
    const of = (columns.find((c) => c.key === sort.key) ?? columns[0]).of, sign = sort.up ? 1 : -1
    return some.map((t) => ({ t, v: of(t) })).sort((a, b) => (a.v === b.v ? a.t.n - b.t.n : a.v === null ? 1 : b.v === null ? -1 : a.v < b.v ? -sign : sign)).map((x) => x.t)
  }, [trades, f, sort, columns, news, tags, picked])
  const sums = rows.length ? totals(rows.map((t) => t.pnl)) : null
  const shown = every ? columns : columns.filter((c) => width >= (FROM[c.key] ?? 0))
  // Where the market needs a second line, every row is that high, so the rows in view can still be counted.
  const wrap = !every && width < 1400, ROW = wrap ? 38 : 26
  const from = Math.max(0, Math.floor(top / ROW) - 8), to = Math.min(rows.length, from + Math.ceil(HEIGHT / ROW) + 16)
  const back = () => { setTop(0); box.current?.scrollTo(0, 0) }
  const sortBy = (key: Key) => { setSort({ key, up: sort.key === key ? !sort.up : ['why', 's', 'market'].includes(key) }); back() }
  const pick = (part: Partial<typeof f>) => { setF((old) => ({ ...old, ...part })); back() }
  const pickTag = (i: number, p: TagPick) => { setPicked((old) => old.map((o, j) => (j === i ? p : o))); back() }
  const open = (t: LogTrade) => { sessionStorage.setItem('sim-trade', String(t.n)); go('chart') }
  const save = () => {
    const head = ['number', 'entry_day', 'entry_time', 'exit_day', 'exit_time', 'side', 'entry_price', 'exit_price', 'contracts', 'unit', 'result_usd', 'balance_before_usd', 'best_open_usd', 'worst_open_usd', 'held_minutes', 'stop_points', 'closed_by', 'news', 'estimated_prices', ...TAGS.map((x) => `market_${x.id}`)]
    const named = (n: number) => TAGS.map((x) => { const g = tags?.get(n)?.groups[x.id]; return g == null ? null : x.groups[g].name })
    const cut = (v: number | null) => (v === null ? null : Number(v.toFixed(2)))
    download(`${s}-${trades[0].d}-${trades.at(-1)!.d}-trades.csv`, toCsv(head, rows.map((t) => [t.n, t.d, t.et, t.xd, t.xt, t.s > 0 ? 'long' : 'short', cut(t.ep), cut(t.xp), size(t), unit, cut(t.pnl), cut(t.before), cut(t.best), cut(t.worst), t.held, cut(t.loss), t.why, news(t).join(', '), !!t.est, ...named(t.n)])))
  }
  const select = (label: string, key: keyof typeof f, options: [string, string][]) => (
    <select aria-label={label} className={INPUT + ' !w-auto !py-0.5 !text-xs'} value={f[key]} onChange={(e) => pick({ [key]: e.target.value })}>
      <option value="">{label}: all</option>
      {options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
    </select>
  )
  const onTags = picked.some(isOn), filtered = onTags || Object.values(f).some(Boolean)
  // One tag filter, and a second once the first is complete.
  const tagSelect = (i: number) => {
    const p = picked[i], kind = TAGS.find((x) => x.id === p.id), style = INPUT + ' !w-auto !py-0.5 !text-xs'
    return (
      <span key={i} className="flex gap-1">
        <select aria-label={`Market filter ${i + 1}`} title={kind?.note} className={style} value={p.id} onChange={(e) => pickTag(i, { id: e.target.value as TagId | '', g: '' })}>
          <option value="">{i ? 'And market: all' : 'Market: all'}</option>
          {KINDS.filter((x) => x.id !== picked[1 - i].id).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
        </select>
        {kind && (
          <select aria-label={`Group of market filter ${i + 1}`} className={style} value={p.g} onChange={(e) => pickTag(i, { id: p.id, g: e.target.value })}>
            <option value="">Choose a group</option>
            {kind.groups.map((g, k) => <option key={g.name} value={k}>{g.name}</option>)}
          </select>
        )}
      </span>
    )
  }
  return (
    <Panel title="Every trade" subtitle={`${period.name}. Click a heading to sort, a trade to open it on the chart.${facts.est && trades.some((t) => t.est) ? ' “est.”: on estimated prices.' : ''}`}
      actions={<button type="button" onClick={save} disabled={!rows.length || !tags} className="shrink-0 rounded border border-neutral-700 px-2 py-0.5 text-xs whitespace-nowrap text-neutral-200 hover:border-neutral-500 disabled:opacity-50">Download CSV</button>}>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
        {select('Side', 'side', [['1', 'Long'], ['-1', 'Short']])}
        {select('Result', 'result', [['won', 'Won'], ['lost', 'Lost']])}
        {select('Closed by', 'why', picks.why.map((w) => [w, w]))}
        {picks.year.length > 1 && select('Year', 'year', picks.year.map((y) => [y, y]))}
        {select('Weekday', 'week', WEEK.map((w, i) => [String(i), w]))}
        {near && select('News', 'news', [['any', 'Any release'], ['none', 'No release'], ...[...new Set(trades.flatMap(news))].sort().map((k): [string, string] => [k, k])])}
        {!!tags?.size && tagSelect(0)}
        {!!tags?.size && (isOn(picked[0]) || !!picked[1].id) && tagSelect(1)}
        <input aria-label="Find a day or a trade number" placeholder="Day or number" className={INPUT + ' !w-36 !py-0.5 !text-xs placeholder:!text-neutral-400'} value={f.text} onChange={(e) => pick({ text: e.target.value })} />
        {(filtered || picked.some((p) => p.id)) && <button type="button" className="text-neutral-300 underline underline-offset-4 hover:text-neutral-100" onClick={() => { pick({ side: '', result: '', why: '', year: '', week: '', news: '', text: '' }); setPicked(NO_TAGS) }}>Clear</button>}
        {(every || columns.some((c) => width < (FROM[c.key] ?? 0))) && <Toggle pressed={every} onChange={setEvery} title="Also the columns that do not fit; the table then scrolls sideways">All columns</Toggle>}
        <span className="ml-auto text-neutral-400 tabular-nums">
          {filtered ? `${count(rows.length)} of ${count(trades.length)}` : count(trades.length)} trades{sums && <>, won {pc(sums.won)}, profit factor {num(sums.pf)}, <span className={tone(sums.net)}>{usd(sums.net, true)}</span></>}
        </span>
      </div>
      <div ref={frame}>
      {onTags && rows.length < FEW && <p className="mb-2 text-xs text-neutral-400">Fewer than {FEW} trades: too few to say anything.</p>}
      {rows.length === 0 ? <p className="text-sm text-neutral-400">No trade fits these filters.</p> : (
        <div ref={box} className="overflow-auto rounded border border-neutral-800" style={{ maxHeight: HEIGHT }} onScroll={(e) => setTop(e.currentTarget.scrollTop)}>
          <table className="w-full text-xs tabular-nums" aria-rowcount={rows.length + 1}>
            <thead className="sticky -top-0.5 z-10 bg-neutral-900 text-neutral-400">
              <tr>
                {shown.map((c) => <Heading key={c.key} column={c} sorted={sort.key === c.key ? (sort.up ? 'ascending' : 'descending') : undefined} onSort={sortBy} />)}
              </tr>
            </thead>
            <tbody>
              {from > 0 && <tr aria-hidden style={{ height: from * ROW }}><td colSpan={shown.length} /></tr>}
              {rows.slice(from, to).map((t, i) => (
                <tr key={t.n} aria-rowindex={from + i + 2} tabIndex={0} style={{ height: ROW }} className="cursor-pointer hover:bg-neutral-800/60 focus-visible:bg-neutral-800" onClick={() => open(t)} onKeyDown={(e) => e.key === 'Enter' && open(t)}>
                  {shown.map((c) => <td key={c.key} className={`border-t border-neutral-800 px-1.5 ${c.tip && wrap ? 'min-w-40 leading-4' : 'whitespace-nowrap'} ${c.left ? '' : 'text-right'} ${c.tone?.(t) ?? ''}`}>{c.tip ? <span title={c.tip(t)}>{c.cell(t)}</span> : c.cell(t)}</td>)}
                </tr>
              ))}
              {to < rows.length && <tr aria-hidden style={{ height: (rows.length - to) * ROW }}><td colSpan={shown.length} /></tr>}
            </tbody>
          </table>
        </div>
      )}
      </div>
    </Panel>
  )
})
