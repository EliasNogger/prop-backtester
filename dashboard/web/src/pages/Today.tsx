// The coming trading day: what is known before it starts, and how every strategy did on past days like it.
import { Fragment, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { api, useAsync } from '../api'
import { blocked } from '../all-data'
import { CELL, HEAD, LINK, Pick, TABLE } from '../all-parts'
import { day, tone, useApp } from '../app'
import { AsyncNotice, Panel } from '../components/ui'
import { WEEKDAYS, weekday, type Features, type Next } from '../filter-core'
import { FEW, tag, type TagId } from '../tags'
import { comingGroups, DAY_TAGS, groupOf, likeDays, record, sentence, standing, STRIPS, type Standing, type StripId, type Sum, type TodayData } from '../today-core'
import { COLORS, TOOLTIP_STYLE } from '../theme'

let lastPick: [TagId, TagId | ''] = ['vix', 'trend']
const count = (n: number) => n.toLocaleString('en-US')
const dollars = (v: number | null) => (v === null ? '—' : `${v < 0 ? '−' : v > 0 ? '+' : ''}$${Math.abs(v).toFixed(2)}`)
const long = (d: string) => `${WEEKDAYS[weekday(d) - 1] ?? ''} ${day(d)}`.trim()
const VALUE: Partial<Record<TagId, (n: Next) => string | null>> = {
  trend: (n) => (n.ma50 === null ? null : `${n.ma50 > 0 ? '+' : n.ma50 < 0 ? '−' : ''}${Math.abs(n.ma50).toFixed(1)}% from 50-day`),
  adx: (n) => (n.adx === null ? null : `ADX ${n.adx.toFixed(1)}`),
  vix: (n) => (n.vix === null ? null : `VIX ${n.vix.toFixed(1)}`),
  vol: (n) => (n.atrRank === null ? null : `Rank ${Math.round(n.atrRank)} of 100`),
  grow: (n) => (n.grow === null ? null : `${n.grow.toFixed(2)} times usual`),
  weekday: (n) => WEEKDAYS[weekday(n.d) - 1] ?? null,
}

const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}`
/** A limit or the edge of a bar, as written for this reading. */
const EDGE: Record<StripId, (v: number) => string> = {
  trend: (v) => `${signed(v)}%`, adx: String, vix: String, vol: (v) => String(Math.round(v)), grow: (v) => v.toFixed(2),
}
const BAR: Record<StripId, (range: string) => string> = {
  trend: (r) => `${r} from the 50-day average`, adx: (r) => `ADX ${r}`, vix: (r) => `VIX ${r}`, vol: (r) => `Rank ${r}`, grow: (r) => `${r} times usual`,
}
const BARS = 30, ARROW = 'M-7 -5 L0 0 L-7 5 Z'

/** All past days as a low histogram: the group limits, the coming day's group lighter, its value as the marker. */
function Strip({ id, title, s }: { id: StripId; title: string; s: Standing }) {
  const [over, setOver] = useState<number | null>(null)
  const n = s.bars.length, top = Math.max(...s.bars.map((b) => b.n)), x = (v: number) => `${((v - s.from) / (s.to - s.from)) * 100}%`
  const beyond = s.value < s.from ? -1 : s.value > s.to ? 1 : 0, mark = beyond < 0 ? '0%' : beyond > 0 ? '100%' : x(s.value)
  const move = (e: PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); setOver(Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n)))) }
  const keys = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
    if (e.key === 'Escape') setOver(null)
    if (step) { e.preventDefault(); setOver((v) => Math.max(0, Math.min(n - 1, (v ?? s.bar) + step))) }
  }
  const b = over === null ? null : s.bars[over]
  const range = !b ? '' : over === 0 ? `under ${EDGE[id](b.to)}` : over === n - 1 ? `${EDGE[id](b.from)} or more` : `${EDGE[id](b.from)} to ${EDGE[id](b.to)}`
  // The end bars of a long tail say that they hold more than their width.
  const tail = !b || id === 'vol' ? '' : over === 0 && s.min < s.from ? `The strip is cut here: this bar also holds every lower day, down to ${EDGE[id](Number(s.min.toFixed(2)))}.` : over === n - 1 && s.max > s.to ? `The strip is cut here: this bar also holds every higher day, up to ${EDGE[id](Number(s.max.toFixed(2)))}.` : ''
  return (
    <div className="relative mt-2">
      <div tabIndex={0} role="group" aria-label={`${title} on all past days. ${sentence(id, s)}. Arrow keys read the bars.`}
        onPointerMove={move} onPointerLeave={() => setOver(null)} onFocus={() => setOver((v) => v ?? s.bar)} onBlur={() => setOver(null)} onKeyDown={keys}>
        <svg width="100%" height={BARS + 8} className="block overflow-visible" aria-hidden="true">
          {s.bars.map((bar, i) => {
            const h = bar.n ? Math.max(1, (bar.n / top) * BARS) : 0
            return <rect key={bar.from} x={`${(i / n) * 100}%`} width={`${100 / n - 0.4}%`} y={BARS + 8 - h} height={h}
              fill={i === over ? COLORS.tick : groupOf(id, bar.from) === s.group ? 'var(--color-neutral-600)' : 'var(--color-neutral-700)'} />
          })}
          <line x1="0" x2="100%" y1={BARS + 7.5} y2={BARS + 7.5} stroke="var(--color-neutral-700)" />
          {s.limits.map((c) => <line key={c} x1={x(c)} x2={x(c)} y1={4} y2={BARS + 8} stroke="var(--color-neutral-500)" />)}
          <line x1={mark} x2={mark} y1={0} y2={BARS + 8} stroke="var(--color-neutral-50)" strokeWidth={2} />
          {beyond !== 0 && <svg x={mark} y={6} overflow="visible"><path d={ARROW} transform={beyond < 0 ? 'scale(-1 1)' : undefined} fill="var(--color-neutral-50)" /></svg>}
        </svg>
      </div>
      <div className="relative h-4 text-xs text-neutral-400" aria-hidden="true">
        {s.limits.map((c) => <span key={c} className="absolute -translate-x-1/2" style={{ left: x(c) }}>{EDGE[id](c)}</span>)}
      </div>
      <div aria-live="polite">
        {b && (
          <div className="pointer-events-none absolute inset-x-0 top-full z-10 mt-1" style={{ ...TOOLTIP_STYLE.contentStyle }}>
            <p className="text-neutral-100">{BAR[id](range)}</p>
            <p className="text-neutral-300">{count(b.n)} days, {((b.n / s.days) * 100).toFixed(1)}% of {count(s.days)}</p>
            {tail && <p className="text-neutral-400">{tail}</p>}
          </div>
        )}
      </div>
    </div>
  )
}

/** The figures of one side: trades, profit factor, average. Too few trades: grey and said so. */
function Figures({ x, edge }: { x: Sum; edge?: boolean }) {
  const few = x.n < FEW, cell = CELL + 'text-right whitespace-nowrap ' + (few ? 'text-neutral-400 ' : '')
  return (
    <>
      <td className={cell + (edge ? 'border-l ' : '')}>{few && <span className="mr-2">too few</span>}{count(x.n)}</td>
      <td className={cell + (!few && x.pf !== null && x.pf < 1 ? 'text-red-300' : '')}>{x.pf === null ? '—' : x.pf.toFixed(2)}</td>
      <td className={cell + (few ? '' : tone(x.avg))}>{dollars(x.avg)}</td>
    </>
  )
}

function View({ data, features }: { data: TodayData; features: Features }) {
  const { catalog, plan, set, change } = useApp(), { next, days } = data
  const groups = comingGroups(features, next), known = DAY_TAGS.filter((t) => groups[t.id] != null)
  const [pick, setPick] = useState(lastPick)
  const has = (id: TagId | '') => known.some((t) => t.id === id)
  const first = has(pick[0]) ? pick[0] : known[0]?.id, second = pick[1] && has(pick[1]) && pick[1] !== first ? pick[1] : ''
  const choose = (a: TagId, b: TagId | '') => setPick((lastPick = [a, b === a ? '' : b]))
  const ids = first ? [first, ...(second ? [second] : [])] : []
  const { past, like } = likeDays(features, next, ids)
  const groupName = (id: TagId) => tag(id).groups[groups[id]!].name
  const option = (id: TagId) => [id, `${tag(id).title}: ${groupName(id)}`] as const
  const stale = next.vixDay !== null && next.vixDay < next.last
  return (
    <div className="space-y-4 p-5">
      <div>
        <p className="text-base text-neutral-50">For {long(next.d)}. Made from prices up to {day(next.last)}{next.vixDay ? ` and the VIX close of ${day(next.vixDay)}` : ''}.</p>
        {stale && <p className="text-neutral-100">The VIX close is older than the prices: the one of {day(next.last)} is not in yet, so {day(next.vixDay!)} is used.</p>}
        <p className="text-neutral-400">It changes once a day. It is not live.</p>
      </div>
      <div className="grid items-stretch gap-4 2xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Known before the day starts">
          <dl className="-mb-4 grid grid-cols-2 gap-x-6 gap-y-0 md:grid-cols-3 xl:grid-cols-6 2xl:grid-cols-3">
            {DAY_TAGS.map((t) => {
              const id = t.id in STRIPS ? (t.id as StripId) : null, s = id && standing(features, next, id)
              return (
                <div key={t.id} title={id ? undefined : t.note} className="row-span-5 mb-4 grid min-w-0 grid-rows-subgrid content-start border-l border-neutral-700 pl-3">
                  <dt className="text-xs text-neutral-400" title={t.note}>{t.title}</dt>
                  <dd className="text-base text-neutral-50 tabular-nums">{(groups[t.id] != null && VALUE[t.id]?.(next)) || 'Not known'}</dd>
                  <dd className="text-xs text-neutral-400">{t.id !== 'weekday' && groups[t.id] != null && groupName(t.id)}</dd>
                  <dd className="min-w-0">{id && s && <Strip id={id} title={t.title} s={s} />}</dd>
                  <dd className="mt-1 text-xs text-neutral-300">{id && s && sentence(id, s)}</dd>
                </div>
              )
            })}
          </dl>
        </Panel>
        <Panel title="Levels for the entry" subtitle={`New York session of ${day(next.last)}, ${next.contract}`}>
          <div className="flex flex-wrap items-end gap-x-10 gap-y-3 2xl:block">
          <dl className="flex flex-wrap gap-x-8 gap-y-2 tabular-nums">
            {([['High', next.high], ['Low', next.low], ['Close', next.close]] as const).map(([k, v]) => (
              <div key={k}><dt className="text-xs text-neutral-400">{k}</dt><dd className="text-base text-neutral-50">{v.toLocaleString('en-US', { minimumFractionDigits: 2 })}</dd></div>
            ))}
          </dl>
          <p className="max-w-[75ch] min-w-0 flex-1 basis-80 text-neutral-400 2xl:mt-3">Above or below these, the overnight range, VWAP and today's range so far can only be read during the day, on your chart.</p>
          </div>
        </Panel>
      </div>
      <Panel title="How each strategy did on days like this" subtitle="1 micro contract after the log's costs, over the whole log, including the years the rules were built on."
        actions={first && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <Pick label="Match" value={first} options={known.map((t) => option(t.id))} onChange={(v) => choose(v, second)} />
            <Pick label="and" value={second} options={[['', 'nothing else'], ...known.filter((t) => t.id !== first).map((t) => option(t.id))]} onChange={(v) => choose(first, v)} />
          </div>
        )}>
        {!first ? <p className="text-neutral-300">No reading is known for this day yet.</p> : <>
          <p className="text-neutral-200">{count(like.length)} of {count(past.length)} past days were like this.</p>
          <p className="mb-3 max-w-[90ch] text-neutral-400">With this many strategies, some look good on such days by luck. This is to understand them, not to switch them on or off. Under {FEW} trades is too few to say anything.</p>
          <div className="overflow-x-auto">
            <table className={TABLE} aria-label="Every strategy on days like this and on all days">
              <thead>
                <tr><th className={HEAD + '!static'} /><th colSpan={4} className={HEAD + '!static border-l text-left text-neutral-100'}>Days like this</th><th colSpan={3} className={HEAD + '!static border-l text-left text-neutral-100'}>All days</th></tr>
                <tr>
                  <th className={HEAD + '!static text-left'}>Strategy</th>
                  <th className={HEAD + '!static border-l text-right'}>Trades</th><th className={HEAD + '!static text-right'} title="Money won divided by money lost">Profit factor</th><th className={HEAD + '!static text-right'}>A trade</th>
                  <th className={HEAD + '!static text-right'} title="Share of the days like this, inside the strategy's own log, on which it traded">Days traded</th>
                  <th className={HEAD + '!static border-l text-right'}>Trades</th><th className={HEAD + '!static text-right'}>Profit factor</th><th className={HEAD + '!static text-right'}>A trade</th>
                </tr>
              </thead>
              <tbody>{catalog.groups.map((g) => (
                <Fragment key={g}>
                  <tr><th colSpan={8} scope="colgroup" className={CELL + 'pt-4 text-left font-semibold text-neutral-300'}>{g}</th></tr>
                  {catalog.strategies.filter((s) => s.group === g).map((s) => {
                    const on = s.id === set.s, r = days[s.id] && record(days[s.id], like, [s.first, s.last], next.d), why = set.acc === 'live' ? [] : blocked(s, plan)
                    return (
                      <tr key={s.id} aria-current={on || undefined} onClick={() => change({ s: s.id })} className={'cursor-pointer ' + (on ? 'bg-neutral-800' : 'hover:bg-neutral-800/60')}>
                        <td className={CELL + 'min-w-40 ' + (on ? 'font-semibold' : '')}>
                          <button type="button" className={'text-left ' + LINK}>{s.name}</button>
                          {s.facts.held > 0 && <span className="ml-2 font-normal text-neutral-400">holds overnight</span>}
                          {why.length > 0 && <span className="ml-2 font-normal text-red-300" title={why.join('; ')}>not usable on {plan.firm}</span>}
                        </td>
                        {r ? <>
                          <Figures x={r.like} edge />
                          <td className={CELL + 'text-right ' + (r.like.n < FEW ? 'text-neutral-400' : '')}>{r.share === null ? '—' : `${Math.round(r.share * 100)}%`}</td>
                          <Figures x={r.all} edge />
                        </> : <td colSpan={7} className={CELL + 'border-l text-neutral-400'}>Not counted yet</td>}
                      </tr>
                    )
                  })}
                </Fragment>
              ))}</tbody>
            </table>
          </div>
        </>}
      </Panel>
    </div>
  )
}

export default function Today() {
  // Read again on every visit: the server renews the readings once a day.
  const [opened] = useState(() => Date.now())
  const state = useAsync(`today|${opened}`, () => Promise.all([api<TodayData>('/api/today'), api<Features>('/api/features')]))
  if (state.status !== 'done') {
    const making = state.status === 'error' && state.httpStatus === 404
    return (
      <div className="p-5">
        {making ? <p className="text-neutral-200">The readings are still being made. Open this page again in a few minutes.</p> : <AsyncNotice state={state} what="today's readings" errorTitle="Today's readings could not be loaded" />}
      </div>
    )
  }
  return <View data={state.data[0]} features={state.data[1]} />
}
