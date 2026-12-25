// The average trade in every kind of market with its 95% range, all on one dollar scale.
import { usd, useApp } from '../app'
import { useAsync } from '../api'
import type { Market, Trade } from '../filter-core'
import { buckets } from '../stat-calc'
import { place, row, scale, type Row } from '../tag-ranges'
import { FEW, TAGS } from '../tags'
import { COLORS } from '../theme'
import { shortMoney } from './chart'
import { AsyncNotice, Panel } from './ui'

const COLS = 'grid grid-cols-[minmax(0,9.5rem)_2.75rem_minmax(0,1fr)] items-center gap-x-2'
const many = (v: number) => v.toLocaleString('en-US')

export default function TagRanges({ m, trades }: { m: Market; trades: (Trade & { v: number })[] }) {
  const { set } = useApp()
  const key = `tag-ranges|${set.s}|${set.per}|${set.sz}|${set.risk}|${set.slip}|${trades.length}|${trades.reduce((s, t) => s + t.v, 0)}`
  const state = useAsync(key, async () => {
    // The first way of grouping puts every trade together: the overall average.
    const [[all], ...got] = await buckets(set, trades.map((t) => t.v), [trades.map(() => 0), ...TAGS.map((x) => trades.map((t) => x.trade(m, t) ?? -1))])
    const avg = all?.m ?? 0
    const tags = TAGS.map((x, k) => ({ title: x.title, note: x.note, rows: x.groups.map((g, i) => row(g.name, got[k][i], avg)) }))
    return { n: trades.length, avg, tags }
  })
  const title = 'Is a kind of market different?'
  if (state.status !== 'done') return <Panel title={title}><AsyncNotice state={state} what="the ranges" errorTitle="The ranges could not be worked out" /></Panel>
  const { n, avg, tags } = state.data
  if (!n) return <Panel title={title}><p className="text-neutral-400">No trades in this period.</p></Panel>
  const rows = tags.flatMap((t) => t.rows), sure = rows.filter((r) => r.n >= FEW), away = sure.filter((r) => r.away).length
  const axis = scale(rows, avg)
  return (
    <Panel title={title} subtitle={`Average trade (dot) and its 95% range (line). ${sure.length ? `${away} of ${sure.length} groups with ${FEW} or more trades lie wholly away from the overall average; about 1 in 20 would by luck alone. The overall average counts the group itself.` : `No group has ${FEW} trades: too few to say anything.`}`}>
      <div className={'@container transition-opacity ' + (state.busy ? 'opacity-50' : '')} aria-busy={state.busy}>
        <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-neutral-400">
          <li className="flex items-center gap-1.5"><span className="h-3 border-l border-neutral-500" />Zero</li>
          <li className="flex items-center gap-1.5"><span className="h-3 border-l border-dashed border-neutral-100" />Overall average {usd(avg, true)}</li>
          <li className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-neutral-400 outline-[1.5px] outline-offset-2 outline-neutral-100 outline-solid" /><b className="font-semibold text-neutral-100">Ring and bold:</b> away from the average</li>
          <li>Green or red: the whole range is above or below zero</li>
        </ul>
        <div className="gap-10 @2xl:columns-2 @7xl:columns-3">
          {tags.map((t) => (
            <div key={t.title} role="group" aria-label={t.title} className="mb-5 break-inside-avoid text-xs">
              <div className={COLS + ' border-b border-neutral-700 pb-1'}>
                <h3 className="col-span-2 truncate text-sm font-medium text-neutral-100" title={t.note}>{t.title}</h3>
                <span className="relative block h-4 self-end text-neutral-500" aria-hidden="true">
                  {axis.ticks.map((v) => { const { at } = place(v, axis.domain); return <span key={v} className="absolute bottom-0 whitespace-nowrap" style={{ left: `${at}%`, transform: `translateX(-${at}%)` }}>{shortMoney(v)}</span> })}
                </span>
              </div>
              {t.rows.map((r) => <Line key={r.name} r={r} avg={avg} domain={axis.domain} ticks={axis.ticks} />)}
            </div>
          ))}
        </div>
      </div>
    </Panel>
  )
}

function Line({ r, avg, domain, ticks }: { r: Row; avg: number; domain: [number, number]; ticks: number[] }) {
  const few = r.n < FEW, color = r.side === 'up' ? COLORS.up : r.side === 'down' ? COLORS.down : COLORS.hist
  const at = (v: number) => place(v, domain), lo = at(r.lo), hi = at(r.hi), dot = at(r.m), mark = (v: number) => ({ left: `${at(v).at}%` })
  const values = r.n > 1 ? `Average ${usd(r.m, true)}, 95% range ${usd(r.lo, true)} to ${usd(r.hi, true)}` : r.n ? `One trade of ${usd(r.m, true)}` : 'No trades'
  const say = `${r.name}: ${many(r.n)} trades. ${values}.${few ? ' Too few to say anything.' : r.away ? ' Wholly away from the overall average.' : ''}`
  const end = (side: number) => <span className="absolute top-1/2 -translate-y-1/2 border-y-4 border-y-transparent" style={side < 0 ? { left: 0, borderRight: `6px solid ${color}` } : { right: 0, borderLeft: `6px solid ${color}` }} />
  return (
    <div tabIndex={0} role="img" aria-label={say} className={COLS + ' group relative h-6 border-b border-neutral-800 hover:bg-neutral-800 focus-visible:bg-neutral-800 ' + (few ? 'text-neutral-500' : 'text-neutral-300')}>
      <span className={'truncate ' + (r.away ? 'font-semibold text-neutral-50' : '')}>{r.name}</span>
      <span className="text-right">{many(r.n)}</span>
      <span className="relative block h-full">
        {ticks.map((v) => <span key={v} className="absolute inset-y-0 w-px bg-neutral-800 group-hover:bg-neutral-700" style={mark(v)} />)}
        <span className="absolute inset-y-0 w-px bg-neutral-500" style={mark(0)} />
        <span className="absolute inset-y-0 border-l border-dashed border-neutral-100 opacity-70" style={mark(avg)} />
        <span className={'absolute inset-0 ' + (few ? 'opacity-35' : '')}>
          {r.n > 1 && <span className="absolute top-1/2 h-0.5 -translate-y-1/2" style={{ left: `${lo.at}%`, width: `${hi.at - lo.at}%`, background: color }} />}
          {r.n > 1 && lo.off < 0 && end(-1)}
          {r.n > 1 && hi.off > 0 && end(1)}
          {r.n > 0 && (dot.off ? (r.n > 1 ? null : end(dot.off)) : <span className={'absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ' + (r.away ? 'outline-[1.5px] outline-offset-2 outline-neutral-100 outline-solid' : '')} style={{ ...mark(r.m), background: color }} />)}
        </span>
        {few && <span className={'absolute top-1/2 -translate-y-1/2 bg-neutral-900 px-1 text-neutral-500 ' + (dot.at > 55 ? 'left-2' : 'right-2')}>too few</span>}
      </span>
      <span aria-hidden="true" className="pointer-events-none absolute right-0 bottom-full z-10 hidden rounded-md border border-neutral-700 bg-neutral-900 px-2.5 py-1.5 whitespace-nowrap text-neutral-100 group-hover:block group-focus-visible:block">
        {r.name}, {many(r.n)} trades
        <span className="block text-neutral-400">{values}</span>
      </span>
    </div>
  )
}
