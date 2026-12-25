// All strategies next to each other: on the chosen prop plan, their results, how alike they are, and how much of it could be luck.
import { FIRST } from '../last-day'
import { useMemo, useState, type ReactNode } from 'react'
import { pc, sizeName, usd, useApp, type StrategyInfo, wholeDays } from '../app'
import { once, useAsync, usePost } from '../api'
import { loadCalc } from '../calc'
import { blocked, chance, correlation, sameYears, strength, useCompare, useWindow, type Compare as Data, type Row, type Win } from '../all-data'
import { CorrelationMap } from '../all-heatmap'
import { CELL, HEAD, LINK, TABLE, Years } from '../all-parts'
import { useStrategies } from '../compare-run'
import type { Cell } from '../compare-core'
import { judgedLimit } from '../own-limit'
import { AsyncNotice, HeaderActions, Panel, Segmented } from '../components/ui'

type View = 'prop' | 'results' | 'same' | 'luck'
type Item = { r: Row; i: number }
type Props = { data: Data; w: Win; pick: (id: string) => void }
type Sort = { by: string; up: boolean }
/** sort: null goes to the bottom, whichever way round. up: the first click sorts from low to high. */
type Col<T> = { id: string; name: string; tip?: string; sort?: (x: T) => number | string | null; up?: boolean; cell: (x: T) => ReactNode; hide?: string; left?: boolean }
let lastAlike: { show: 'one' | 'all'; low: boolean } = { show: 'one', low: false }
let lastView: View = 'prop', lastSort: Sort = { by: 'pf', up: false }, lastProp: Sort = { by: 'score', up: false }

/** Pass chance (dot) and coin flip (tick) on one line from 0 to 100%. Green or red from 10 points apart, as on Evaluation. */
function Marks({ pass, coin }: { pass: number; coin: number }) {
  const d = Math.round(100 * (pass - coin)), at = (v: number) => ({ left: `${100 * v}%` })
  return (
    <span className="relative inline-block h-3 w-18 align-middle" title={`${pc(pass)} against ${pc(coin)} for the coin flip`}>
      <span className="absolute inset-x-0 top-1/2 h-px bg-neutral-700" />
      <span className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-neutral-500" style={at(coin)} />
      <span className={'absolute top-0.5 size-2 -translate-x-1/2 rounded-full ' + (d >= 10 ? 'bg-emerald-300' : d <= -10 ? 'bg-red-300' : 'bg-neutral-200')} style={at(pass)} />
    </span>
  )
}
const pf = (v: number | null | undefined) => (v == null ? <span className="text-neutral-500">—</span> : <span className={v < 1 ? 'text-red-300' : ''}>{v.toFixed(2)}</span>)
/** The nearest other strategy, by daily results. */
const minus = (v: number) => String(v).replace('-', '−')
const closest = (d: Data, w: Win, i: number) => d.rows.reduce((b, _, j) => (j !== i && (b < 0 || correlation(d, w, i, j) > correlation(d, w, i, b)) ? j : b), -1)

function Growth({ values }: { values: number[] }) {
  const lo = Math.min(0, ...values), hi = Math.max(...values, 0), Y = (v: number) => 20 - ((v - lo) / (hi - lo || 1)) * 18
  return (
    <svg width="88" height="22" aria-hidden="true" className="block">
      <path d={`M0 ${Y(0)}H88`} stroke="var(--color-neutral-600)" strokeDasharray="2 3" />
      <path d={`M${values.map((v, i) => `${((i / (values.length - 1)) * 88).toFixed(1)} ${Y(v).toFixed(1)}`).join('L')}`} fill="none" stroke="var(--color-neutral-200)" strokeWidth="1.2" />
    </svg>
  )
}

function Table<T>({ label, cols, items, id, sort, setSort, pick }: { label: string; cols: Col<T>[]; items: T[]; id: (x: T) => string; sort: Sort; setSort: (s: Sort) => void; pick: (id: string) => void }) {
  const { set } = useApp(), by = cols.find((c) => c.id === sort.by)!.sort!
  const rows = [...items].sort((a, b) => {
    const x = by(a), y = by(b)
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
    return (x < y ? -1 : x > y ? 1 : 0) * (sort.up ? 1 : -1)
  })
  return (
    <div className="max-h-[calc(100vh-14rem)] min-h-64 xl:max-h-[calc(100vh-10rem)] surface overflow-auto rounded-md border border-neutral-800">
      <table className={TABLE} aria-label={label}>
        <thead><tr>
          {cols.map((c) => (
            <th key={c.id} scope="col" title={c.tip} aria-sort={sort.by === c.id ? (sort.up ? 'ascending' : 'descending') : undefined} className={HEAD + (c.left ? 'text-left ' : 'text-right ') + (c.hide ?? '') + (c.id === 'name' ? ' left-0 !z-20' : '')}>
              {c.sort ? <button type="button" className={'hover:text-neutral-50 ' + (c.left ? 'text-left' : 'text-right') + (sort.by === c.id ? ' text-neutral-50' : '')} onClick={() => setSort({ by: c.id, up: sort.by === c.id ? !sort.up : !!c.up })}>{c.name}{sort.by === c.id ? (sort.up ? ' ↑' : ' ↓') : ''}</button> : c.name}
            </th>
          ))}
        </tr></thead>
        <tbody>
          {rows.map((x) => {
            const on = id(x) === set.s
            return (
              <tr key={id(x)} aria-current={on || undefined} onClick={() => pick(id(x))} className={'group cursor-pointer ' + (on ? 'bg-neutral-800' : 'hover:bg-neutral-800/60')}>
                {cols.map((c) => <td key={c.id} className={CELL + (c.left ? 'text-left ' : 'text-right whitespace-nowrap ') + (c.hide ?? '') + (c.id === 'name' ? ` left-0 min-w-44 max-xl:sticky ${on ? 'max-xl:bg-neutral-800 font-semibold' : 'max-xl:bg-neutral-900 max-xl:group-hover:bg-neutral-800'}` : '')}>{c.cell(x)}</td>)}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

const years = (q: Row['q'][Win]) => q && (q.from || q.to) && <span className="ml-2 font-normal text-neutral-500">{q.from && `from ${q.from.slice(0, 4)}`} {q.to && `to ${q.to.slice(0, 7)}`}</span>
const signed = (v: number, text: string) => <span className={v < 0 ? 'text-red-300' : v > 0 ? 'text-emerald-300' : ''}>{text}</span>
const none = <span className="text-neutral-500">—</span>

/** Every strategy of the menu on the plan of the sidebar, filled in as it is worked out. */
function Prop({ data, w, pick }: Props) {
  const { catalog, plan, set } = useApp()
  const [sort, setSort] = useState(lastProp)
  const why = (s: StrategyInfo) => blocked(s, plan)
  // The main strategy first, so its row is there at once.
  const ids = catalog.strategies.filter((s) => !why(s).length).map((s) => s.id).sort((a, b) => Number(b === set.s) - Number(a === set.s))
  const job = { slip: set.slip, keep: set.keep, deal: set.deal, news: set.news, cut: set.cut, pay: set.pay, fee: set.fee, win: [data.win[w][0], data.win[w][1]] as [string, string], last: data.win.t[1] }
  const got = useStrategies(plan, ids, job), limit = judgedLimit(plan, set.pay, set.fee)
  const done = ids.filter((id) => got.done.has(id) || got.failed.has(id)).length
  const priced = plan.priced !== false && (!ids.some((id) => got.done.get(id)) || ids.some((id) => got.done.get(id)?.mid != null))
  const back = !!(plan.inst || plan.instant), cell = (s: StrategyInfo) => got.done.get(s.id)
  const val = (f: (c: Cell) => number | null) => (s: StrategyInfo) => { const c = cell(s); return c ? f(c) : null }
  /** A number of a strategy, or what stands there until there is one. */
  const show = (f: (c: Cell, s: StrategyInfo) => ReactNode) => (s: StrategyInfo) => {
    const c = cell(s), error = got.failed.get(s.id)
    if (c) return f(c, s)
    if (why(s).length || got.done.has(s.id)) return none
    return error ? <span className="text-neutral-400" title={error}>failed</span> : <span className="text-neutral-600">…</span>
  }
  const row = (s: StrategyInfo) => data.rows.find((r) => r.id === s.id)?.q[w]
  const days = (c: Cell) => (c.days === null ? <span className="text-neutral-500">no passes</span> : <span title={`${wholeDays(c.cal!)} calendar days`}>{wholeDays(c.days)}</span>)
  const cols: Col<StrategyInfo>[] = [
    { id: 'name', name: 'Strategy', left: true, up: true, sort: (s) => s.name.toLowerCase(), cell: (s) => (
      <>
        <button type="button" className={'text-left ' + LINK} onClick={() => pick(s.id)}>{s.name}</button>{years(row(s) ?? null)}
        {why(s).length > 0 && <span className="block max-w-80 font-normal text-neutral-400"><span className="text-red-300">Not usable on {plan.firm}:</span> {why(s).join(', ')}</span>}
        {got.done.get(s.id) === null && <span className="block font-normal text-neutral-400">too few trades in these years</span>}
      </>
    ) },
    { id: 'pf', name: 'PF', tip: 'Profit factor, one full contract, after all costs', sort: (s) => row(s)?.pf ?? null, cell: (s) => pf(row(s)?.pf) },
    { id: 'yr', name: 'Trades a year', hide: 'max-xl:hidden', sort: (s) => row(s)?.yr ?? null, cell: (s) => (row(s) ? Math.round(row(s)!.yr) : none) },
    { id: 'sz', name: 'Size', tip: 'Micros that move about $500 on a usual day for each $2,000 of loss limit, within the plan', sort: val((c) => (c.sz[0] === 'N' ? 10 * Number(c.sz.slice(1)) : Number(c.sz))), cell: show((c, s) => sizeName(c.sz, s.inst.micro, s.inst.code)) },
    { id: 'pass', name: back ? 'Price back' : 'Pass', tip: back ? 'Accounts that earn their own price back, one started on every trading day' : 'Evaluations that pass, one started on every trading day', sort: val((c) => c.pass), cell: show((c) => <span className="text-neutral-50">{pc(c.pass)}</span>) },
    { id: 'marks', name: 'Against coin flip', tip: 'Dot: pass chance. Tick: coin flip. The line runs from 0 to 100%', cell: show((c) => <Marks pass={c.pass} coin={c.coin} />) },
    { id: 'coin', name: 'Coin flip', hide: 'max-xl:hidden', tip: 'The same trades with their average profit taken off, in random order', sort: val((c) => c.coin), cell: show((c) => <span className="text-neutral-400">{pc(c.coin)}</span>) },
    { id: 'score', name: 'Above coin flip', tip: 'Pass chance minus coin flip, in percentage points', sort: val((c) => c.pass - c.coin), cell: show((c) => { const v = Math.round(100 * (c.pass - c.coin)); return signed(v, `${v < 0 ? '−' : '+'}${Math.abs(v)}`) }) },
    { id: 'days', name: 'Days to pass', tip: 'Median trading days of the accounts that got there', up: true, sort: val((c) => c.days), cell: show(days) },
    ...(priced ? [
      { id: 'mid', name: 'Usual 12 months', tip: 'Median of every 12 months in these years, payouts minus all fees', sort: val((c) => c.mid), cell: show((c) => (c.mid === null ? none : signed(c.mid, usd(c.mid, true)))) },
      { id: 'lost', name: 'Losing years', tip: 'Share of those 12 months that end below zero', up: true, sort: val((c) => c.lost), cell: show((c) => pc(c.lost)) },
    ] : []),
  ]
  return (
    <>
      <p className="mb-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-neutral-400">
        <span>Size: micros that move about $500 on a usual day for each $2,000 of loss limit ({usd(plan.loss)} here), within the plan's contract limits.{!priced && ' This plan has no known price, so no money is shown.'}{limit !== '0' ? ` Every strategy stops for the day at ${usd(Number(limit))}, because the firm's own daily limit ends the account.${set.stop !== limit ? ' The limit in the sidebar is not used here.' : ''}` : set.stop !== '0' && ' Your own daily limit is not used here.'}</span>
        <span aria-live="polite" className="tabular-nums">{done < ids.length ? `Working out ${done + 1} of ${ids.length} strategies…` : ''}</span>
      </p>
      <Table label={`All strategies on ${plan.name}`} cols={cols} items={catalog.strategies} id={(s) => s.id} sort={sort} setSort={(v) => setSort((lastProp = v))} pick={pick} />
    </>
  )
}

function Results({ data, w, pick }: Props) {
  const { catalog, plan, set } = useApp()
  const [sort, setSort] = useState(lastSort)
  const items = useMemo<Item[]>(() => data.rows.map((r, i) => ({ r, i })).filter(({ r }) => r.q[w]), [data, w])
  const cols: Col<Item>[] = [
    { id: 'name', name: 'Strategy', left: true, up: true, sort: (x) => x.r.name.toLowerCase(), cell: ({ r }) => {
      const why = set.acc === 'live' ? [] : blocked(catalog.strategies.find((s) => s.id === r.id), plan)
      return <>
        <button type="button" className={'text-left ' + LINK} onClick={() => pick(r.id)}>{r.name}</button>
        {why.length > 0 && <span className="ml-2 text-red-300" title={why.join('; ')}>not usable on {plan.firm}</span>}
        {years(r.q[w])}
      </>
    } },
    { id: 'eq', name: 'Growth, all years', tip: 'Closed profit over all years. Every line has its own scale', left: true, hide: 'max-xl:hidden', cell: ({ r }) => <Growth values={r.eq} /> },
    { id: 'yr', name: 'Trades a year', sort: (x) => x.r.q[w]!.yr, cell: ({ r }) => Math.round(r.q[w]!.yr) },
    { id: 'net', name: 'Net', tip: 'One full contract, after all costs', sort: (x) => x.r.q[w]!.net, cell: ({ r }) => <span className={r.q[w]!.net < 0 ? 'text-red-300' : ''}>{usd(r.q[w]!.net)}</span> },
    { id: 'pf', name: 'Profit factor', sort: (x) => x.r.q[w]!.pf ?? null, cell: ({ r }) => pf(r.q[w]!.pf) },
    { id: 'dd', name: 'Deepest drop', tip: 'Largest fall below the best point, on closed days, one full contract', sort: (x) => x.r.q[w]!.dd, cell: ({ r }) => usd(r.q[w]!.dd) },
    ...(w === 'e' || w === 'r' ? (['o', 'e', 'r'] as const) : (['o', 'm', 'n'] as const)).map((k) => ({ id: k, name: { o: `${FIRST.slice(0, 4)}–19`, m: '2020–22', n: '2023–26', e: '2020–23', r: '2024–26' }[k], tip: `Profit factor, ${data.win[k][2]}`, sort: (x: Item) => x.r.q[k]?.pf ?? null, cell: (x: Item) => pf(x.r.q[k]?.pf) })),
    { id: 'luck', name: 'Chance of luck', tip: 'Chance that the best of all these strategies would look this good by luck alone', up: true, sort: (x) => data.luck[w].adj[x.i], cell: ({ i }) => <span className={data.luck[w].adj[i] < 0.05 ? 'font-semibold text-neutral-50' : 'text-neutral-400'}>{chance(data.luck[w].adj[i])}</span> },
    { id: 'like', name: 'Moves most with', tip: 'The strategy with the highest correlation of daily results', left: true, hide: 'max-2xl:hidden', cell: ({ i }) => { const j = closest(data, w, i); return j < 0 ? '—' : <span className="whitespace-nowrap"><span className="tabular-nums">{minus(correlation(data, w, i, j))}%</span> <span className="text-neutral-400">{data.rows[j].name}</span></span> } },
  ]
  const missing = catalog.strategies.filter((s) => !data.rows.some((r) => r.id === s.id))
  return (
    <>
      <Table label="All strategies" cols={cols} items={items} id={(x) => x.r.id} sort={sort} setSort={(v) => setSort((lastSort = v))} pick={pick} />
      {missing.length > 0 && <p className="mt-2 text-xs text-neutral-200">Not in this comparison yet: {missing.map((s) => s.name).join(', ')}.</p>}
    </>
  )
}

function PairRows(props: { data: Data; pairs: [number, number, number][]; note?: (i: number, j: number) => string }) {
  return (
    <table className={TABLE}><tbody>
      {props.pairs.map(([v, i, j]) => (
        <tr key={`${i}-${j}`}>
          <td className={CELL + '!pl-0'}>{props.data.rows[i].name}<br />{props.data.rows[j].name}{props.note?.(i, j) && <span className="text-neutral-500"> ({props.note(i, j)})</span>}</td>
          <td className={CELL + 'w-14 !pr-0 text-right align-top'}>{minus(v)}%</td>
        </tr>
      ))}
    </tbody></table>
  )
}
/** One bar a strategy, from a zero line: to the right it moves with the chosen one, to the left against it. */
function Alike({ data, w, mates, pick }: Props & { mates: (readonly [number, number])[] }) {
  const lo = Math.min(0, ...mates.map(([v]) => v)), X = (v: number) => (100 * (v - lo)) / (100 - lo)
  return (
    <table className="w-full max-w-4xl border-collapse text-sm tabular-nums" aria-label="Moves together with">
      <thead><tr><th className={HEAD + 'text-left !pl-0'}>Compared with</th><th className={HEAD + 'text-right'}>PF</th><th className={HEAD + 'w-2/5'} /><th className={HEAD + '!pr-0 text-right'}>Together</th></tr></thead>
      <tbody>{mates.map(([v, j]) => (
        <tr key={j} className="hover:bg-neutral-800/60">
          <td className="border-b border-neutral-800 py-1 pr-2"><button type="button" className={'text-left ' + LINK} onClick={() => pick(data.rows[j].id)}>{data.rows[j].name}</button></td>
          <td className="border-b border-neutral-800 px-2 text-right">{pf(data.rows[j].q[w]?.pf)}</td>
          <td className="border-b border-neutral-800 px-2"><span className="relative block h-2.5">
            <span className="absolute inset-y-[-3px] w-px bg-neutral-600" style={{ left: `${X(0)}%` }} />
            <span className="absolute inset-y-0 bg-neutral-300" style={{ left: `${X(Math.min(0, v))}%`, width: `${X(Math.abs(v)) - X(0)}%` }} />
          </span></td>
          <td className="border-b border-neutral-800 pl-2 text-right whitespace-nowrap" title={strength(v)}>{minus(v)}%</td>
        </tr>
      ))}</tbody>
    </table>
  )
}
function Same({ data, w, pick }: Props) {
  const { catalog, plan, set } = useApp()
  const [look, setLook] = useState(lastAlike), see = (x: Partial<typeof lastAlike>) => setLook((v) => (lastAlike = { ...v, ...x }))
  const groups = useAsync(`alike|${w}`, async () => {
    const page = await once('old|pages', () => loadCalc({ ...set, keep: '0' }))
    return JSON.parse(page.eval(`(()=>{const was=PG.w;PG.w='${w}';try{return JSON.stringify(alike(70))}finally{PG.w=was}})()`) as string) as number[][]
  })
  const order = useMemo(() => catalog.strategies.map((s) => data.rows.findIndex((r) => r.id === s.id)).filter((i) => i >= 0 && data.rows[i].q[w]).sort((a, b) => catalog.groups.indexOf(catalog.strategies.find((s) => s.id === data.rows[a].id)!.group) - catalog.groups.indexOf(catalog.strategies.find((s) => s.id === data.rows[b].id)!.group)), [data, catalog, w])
  const me = data.rows.findIndex((r) => r.id === set.s)
  const pairs = useMemo(() => {
    const all: [number, number, number][] = []
    order.forEach((i, x) => order.slice(0, x).forEach((j) => all.push([correlation(data, w, i, j), j, i])))
    return all.filter((p) => Number.isFinite(p[0])).sort((a, b) => b[0] - a[0])
  }, [data, order, w])
  const one = me >= 0 && look.show === 'one'
  const fine = (i: number) => (data.rows[i].q[w]?.pf ?? 0) > 1 && !blocked(catalog.strategies.find((s) => s.id === data.rows[i].id), plan).length
  const good = pairs.filter(([, i, j]) => fine(i) && fine(j)).reverse()
  const mates = me < 0 ? [] : order.filter((j) => j !== me).map((j) => [correlation(data, w, me, j), j] as const).sort((a, b) => b[0] - a[0])
  const known = (i: number, j: number) => (catalog.strategies.some((s) => s.pair?.includes(data.rows[i].id) && s.pair.includes(data.rows[j].id)) ? 'already a pair in the list' : '')
  return (
    <div className="space-y-4">
      <Panel title={one ? `${data.rows[me].name} against every other strategy` : 'How closely they move together'} subtitle="Correlation of daily results. 100% is the same strategy, 0% is no link."
        actions={
          <div className="flex flex-wrap gap-3">
            {one && <Segmented label="Order" value={look.low ? 'low' : 'high'} onChange={(v) => see({ low: v === 'low' })} options={[{ value: 'high', label: 'Most alike first' }, { value: 'low', label: 'Least alike first' }]} />}
            {me >= 0 && <Segmented label="Show" value={look.show} onChange={(show) => see({ show })} options={[{ value: 'one', label: 'This strategy' }, { value: 'all', label: 'Full grid' }]} />}
          </div>
        }>
        {one ? <Alike data={data} w={w} mates={look.low ? [...mates].reverse() : mates} pick={pick} /> : (
          <>
            {me < 0 && <p className="mb-2 text-xs text-neutral-400">The main strategy is not in the comparison yet.</p>}
            <CorrelationMap data={data} w={w} order={order} selected={me} onPick={pick} />
          </>
        )}
      </Panel>
      <div className="grid items-start gap-4 md:grid-cols-2 2xl:grid-cols-4">
        <Panel title="Best to pair" subtitle={`Least alike, both with a profit factor above 1 and usable on ${plan.firm}`}>
          {good.length ? <PairRows data={data} pairs={good.slice(0, 8)} note={known} /> : <p className="text-xs text-neutral-400">No such pair in these years.</p>}
          <p className="mt-2 text-xs text-neutral-400">A pair still needs its own test: one position at a time, the first signal wins.</p>
        </Panel>
        <Panel title="Nearly the same trade" subtitle="Within a group, every two are at least 70% alike. Running both adds size, not spread.">
          {groups.status !== 'done' ? <AsyncNotice state={groups} what="the groups" errorTitle="The groups could not be worked out" /> : groups.data.length === 0 ? <p className="text-xs text-neutral-400">None in these years.</p> : (
            <ul className="space-y-2 text-xs">{groups.data.map((g) => {
              const v = g.flatMap((i, k) => g.slice(0, k).map((j) => correlation(data, w, i, j))), lo = Math.min(...v), hi = Math.max(...v)
              return <li key={g.join()} className="border-b border-neutral-800 pb-2 last:border-0"><span className="text-neutral-50 tabular-nums">{lo === hi ? minus(lo) : `${minus(lo)} to ${minus(hi)}`}%</span> {g.map((i) => data.rows[i].name).join(', ')}</li>
            })}</ul>
          )}
        </Panel>
        <Panel title="Strongest pairs" subtitle={pairs.length ? `A usual pair of all ${order.length} is ${minus(pairs[pairs.length >> 1][0])}%` : undefined}><PairRows data={data} pairs={pairs.slice(0, 8)} /></Panel>
        <Panel title="Weakest pairs" subtitle="Of all strategies, also the losing ones"><PairRows data={data} pairs={pairs.slice(-8).reverse()} /></Panel>
      </div>
    </div>
  )
}

type LuckAnswer = { tried: number; expected_best: number | null; from: string; to: string; all: Record<string, { sharpe: number; psr: number | null; dsr: number | null; days: number }> }
function Luck({ data, w, pick }: Props) {
  const { catalog, set } = useApp()
  // The check takes a strategy and one of its periods, so it gets one that covers the same years.
  const same = catalog.strategies.flatMap((s) => s.periods.filter((p) => !p.all && sameYears(p, w)).map((p) => ({ s: s.id, per: p.id })))[0] ?? null
  const state = usePost<LuckAnswer>('/api/luck', same), engine = state.status === 'done' && !state.busy ? state.data : null
  const L = data.luck[w], rows = data.rows.map((r, i) => ({ r, i })).filter(({ r }) => r.q[w]).sort((a, b) => b.r.q[w]!.t - a.r.q[w]!.t)
  const t = rows.map(({ r }) => r.q[w]!.t), min = Math.min(-1, ...t) - 0.2, max = Math.max(L.q95 + 1, ...t) + 0.3, X = (v: number) => `${((v - min) / (max - min)) * 100}%`
  const better = rows.filter(({ i }) => L.adj[i] < 0.05).length, both = engine && rows.filter(({ r, i }) => L.adj[i] < 0.05 && (engine.all[r.id]?.dsr ?? 0) > 0.95).length
  return (
    <div className="space-y-3">
      <div className="max-w-[110ch] space-y-1 text-neutral-400">
        <p><span className="text-neutral-100">{better} of {rows.length} pass the reshuffled check{both !== null && `, and ${both} of them the deflated Sharpe as well`}.</span> With {rows.length} coin flips, the best would still reach a T-stat of about {L.q50.toFixed(1)}, and {L.q95.toFixed(1)} in 1 of 20 cases.</p>
        <p>Reshuffled: chance that luck alone gives the best of all strategies a result this good, low is good. Deflated Sharpe: chance that the real Sharpe beats the best one luck would give{engine?.expected_best != null && ` (${engine.expected_best.toFixed(2).replace('-', '−')} here)`}, high is good. Versions that were tried and dropped are only counted where the log says so.</p>
        {state.status !== 'done' && same && <AsyncNotice state={state} what="the deflated Sharpe ratios" errorTitle="The deflated Sharpe ratios could not be worked out" />}
      </div>
      <div className="max-h-[calc(100vh-14rem)] min-h-64 surface overflow-auto rounded-md border border-neutral-800">
        <table className={TABLE} aria-label="Luck check">
          <thead><tr>
            <th className={HEAD + 'text-left'}>Strategy</th><th className={HEAD + 'text-left'}>Verdict</th>
            <th className={HEAD + 'w-[26%] min-w-48 text-left max-xl:hidden'} title="How many standard errors the average day is above zero">
              <span className="relative block h-4"><span className="absolute -translate-x-full pr-1 whitespace-nowrap" style={{ left: X(L.q95) }}>luck reaches {L.q95.toFixed(1)}</span></span>
            </th>
            <th className={HEAD + 'text-right'}>T-stat</th><th className={HEAD + 'text-right'}>Chance of luck, reshuffled</th><th className={HEAD + 'text-right'}>Sharpe</th><th className={HEAD + 'text-right'}>Deflated Sharpe</th>
            <th className={HEAD + 'text-right'} title="So many versions could have been tried before this result stops being convincing on its own">Survives this many tries</th>
          </tr></thead>
          <tbody>{rows.map(({ r, i }) => {
            const q = r.q[w]!, p = L.adj[i], e = engine?.all[r.id], on = r.id === set.s, sure = p < 0.05, twice = sure && (!engine || (e?.dsr ?? 0) > 0.95)
            return (
              <tr key={r.id} aria-current={on || undefined} onClick={() => pick(r.id)} className={'cursor-pointer ' + (on ? 'bg-neutral-800' : 'hover:bg-neutral-800/60')}>
                <td className={CELL + 'min-w-44 ' + (on ? 'font-semibold' : '')}><button type="button" className={'text-left ' + LINK} onClick={() => pick(r.id)}>{r.name}</button></td>
                <td className={CELL + 'whitespace-nowrap ' + (twice ? 'font-semibold text-neutral-50' : 'text-neutral-400')}>{twice ? 'Better than luck' : sure ? 'Passes one check' : p < 0.2 ? 'Not proven' : 'Could be luck'}</td>
                <td className={CELL + 'max-xl:hidden'}><span className="relative block h-4">
                  <span className="absolute inset-y-0 w-px bg-neutral-600" style={{ left: X(0) }} /><span className="absolute inset-y-0 border-l border-dashed border-neutral-400" style={{ left: X(L.q95) }} />
                  <span className="absolute top-[7px] h-0.5 bg-neutral-500" style={{ left: X(Math.min(0, q.t)), width: `${(Math.abs(q.t) / (max - min)) * 100}%` }} />
                  <span className={'absolute top-1 size-2 -translate-x-1/2 rounded-full ' + (sure ? 'bg-neutral-50' : 'bg-neutral-500')} style={{ left: X(q.t) }} />
                </span></td>
                <td className={CELL + 'text-right'}>{q.t.toFixed(1).replace('-', '−')}</td>
                <td className={CELL + 'text-right'}>{chance(p)}</td>
                <td className={CELL + 'text-right'}>{e ? e.sharpe.toFixed(2).replace('-', '−') : engine ? 'under 30 trades' : '…'}</td>
                <td className={CELL + 'text-right'}>{e?.dsr != null ? chance(e.dsr) : engine ? '—' : '…'}</td>
                <td className={CELL + 'text-right whitespace-nowrap'}>{q.tries >= 1e6 ? 'over a million' : q.tries.toLocaleString('en-US')}{r.tried > 0 && <span className={r.tried > q.tries ? 'text-red-300' : 'text-neutral-400'}>, {r.tried} were tried</span>}</td>
              </tr>
            )
          })}</tbody>
        </table>
      </div>
    </div>
  )
}

export default function Compare() {
  const { period, plan, set, change } = useApp()
  const state = useCompare(), [w, setW] = useWindow(), [chosen, setView] = useState(lastView)
  if (state.status !== 'done') return <div className="p-5"><AsyncNotice state={state} what="the comparison" errorTitle="The comparison could not be loaded" /></div>
  const live = set.acc === 'live', view = live && chosen === 'prop' ? 'results' : chosen
  const data = state.data, View = { prop: Prop, results: Results, same: Same, luck: Luck }[view]
  // Another strategy can bring another period with it. The table stays on the years it shows.
  const pick = (id: string) => { setW(w); change({ s: id }) }
  const ticks = 1 + (view === 'prop' ? Number(set.slip) : 0)
  return (
    <div className="space-y-3 p-5">
      <HeaderActions>
        <Segmented label="View" value={view} onChange={(v) => setView((lastView = v))} options={[...(live ? [] : [{ value: 'prop' as const, label: 'Prop plan' }]), { value: 'results' as const, label: 'Results' }, { value: 'same' as const, label: 'Correlation' }, { value: 'luck' as const, label: 'Luck check' }]} />
        <Years data={data} value={w} onChange={setW} />
      </HeaderActions>
      <p className="text-neutral-400">
        {view === 'prop' ? `${plan.name}, ` : view === 'results' ? 'One full contract, ' : 'The same years for every strategy, '}
        {ticks} {ticks === 1 ? 'tick' : 'ticks'} of slippage a side. {(view === 'prop' || view === 'results') && 'Click a row to make it the main strategy.'}
        {!sameYears(period, w) && ` Your period, ${period.name}, is not one of these.`}
      </p>
      <View data={data} w={w} pick={pick} />
    </div>
  )
}
