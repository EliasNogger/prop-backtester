// The candles with every trade as a box, and the account below it on the same dates.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, Tooltip, XAxis } from 'recharts'
import AccountGraph, { type GraphDay } from '../account-graph'
import { accountLine } from '../account-line'
import { accountTrades, leftOut, TAKEN, type Raw, type Taken } from '../account-trades'
import { useAsync, useGet } from '../api'
import { cutFor, day, sizeName, tone, usd, useApp } from '../app'
import { calc } from '../calc'
import { dateTicks, moneyTip, niceAxis, shortMoney, valueAxis } from '../components/chart'
import { INPUT } from '../components/fields'
import { AsyncNotice, HeaderActions, Segmented, Toggle } from '../components/ui'
import { evaluationKey, useBacktest, useEvaluations } from '../hooks'
import { goalLine } from '../goal-line'
import { termsOf } from '../prop-terms'
import { AXIS_TICK, CHART_MARGIN, COLORS, TOOLTIP_STYLE } from '../theme'
import { NOT_KNOWN, useTags } from '../trade-tags'
import { onTheChart, type Axis, type ChartPage } from '../tv'

type Trade = { n: number; entry_ts: string; exit_ts: string; entry_price: number; exit_price: number; direction: 'long' | 'short'; exit_reason: string }
type Hours = 'ny' | 'full'
const ZOOM = [{ value: '1', label: 'Day' }, { value: '7', label: 'Week' }, { value: '31', label: 'Month' }, { value: '183', label: '6 months' }, { value: '0', label: 'All' }] as const
const DAY = 864e5, noon = (d: string) => Date.parse(d + 'T17:00:00Z')
/** The day after, or Monday: a view that ends on a weekend would cut Friday off. */
const after = (d: string) => noon(d) + (new Date(noon(d)).getUTCDay() === 5 ? 3 : 1) * DAY
const PICK = INPUT + ' !w-auto !py-0.5'
const MODES = [{ value: 'same', label: 'Same dates', title: 'The dates of the candles above, day under day' }, { value: 'whole', label: 'Whole', title: 'All of it at once; click to go to a day' }] as const
const ORDER: Record<string, number> = { balance: 0, target: 1, floor: 2, under: 3 }
const shortDay = (d: string) => day(d).replace(/,? \d{4}$/, '')

/** Height of the graph below the candles: a dragged one is remembered. The candles keep at least 160 px and 30% of the room,
 *  and in a window under 800 px high the graph starts with at most 35% of it. */
const MIN = 120, START = 220, GAP = 14
function useSplit() {
  const box = useRef<HTMLDivElement>(null), [room, setRoom] = useState(600), [want, setWant] = useState(() => Number(localStorage.getItem('sim-graph-height')) || null)
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setRoom(e.contentRect.height))
    o.observe(box.current!)
    return () => o.disconnect()
  }, [])
  const max = Math.max(MIN, Math.floor(Math.min(0.7 * room, room - GAP - 160))), start = window.innerHeight < 800 ? Math.min(START, Math.floor(0.35 * room)) : START, height = Math.round(Math.min(max, Math.max(MIN, want ?? start)))
  const set = (v: number) => { const h = Math.round(Math.min(max, Math.max(MIN, v))); setWant(h); localStorage.setItem('sim-graph-height', String(h)) }
  const reset = () => { setWant(null); localStorage.removeItem('sim-graph-height') }
  return { box, height, max, set, reset }
}
function Handle({ split }: { split: ReturnType<typeof useSplit> }) {
  const from = useRef<{ y: number; h: number } | null>(null), frame = useRef(0), { height, max, set, reset } = split
  const stop = () => { from.current = null; document.body.classList.remove('dragging') }
  useEffect(() => () => document.body.classList.remove('dragging'), [])
  const key = (e: React.KeyboardEvent) => {
    const to = { ArrowUp: height + 20, ArrowDown: height - 20, PageUp: height + 100, PageDown: height - 100, Home: MIN, End: max }[e.key]
    if (to !== undefined) { e.preventDefault(); set(to) }
  }
  return (
    <div role="separator" aria-orientation="horizontal" aria-label="Height of the graph" aria-valuenow={height} aria-valuemin={MIN} aria-valuemax={max} tabIndex={0} title="Drag to resize, double-click to reset"
      className="group flex shrink-0 cursor-row-resize touch-none items-center justify-center rounded" style={{ height: GAP }} onKeyDown={key} onDoubleClick={reset}
      onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); from.current = { y: e.clientY, h: height }; document.body.classList.add('dragging') }}
      onPointerMove={(e) => { const f = from.current, y = e.clientY; if (!f) return; cancelAnimationFrame(frame.current); frame.current = requestAnimationFrame(() => set(f.h + f.y - y)) }}
      onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}>
      <span className="h-1 w-12 rounded-full bg-neutral-600 transition-all group-hover:w-20 group-hover:bg-neutral-300 group-focus-visible:w-20 group-focus-visible:bg-neutral-300 group-active:w-20 group-active:bg-neutral-100" />
    </div>
  )
}

export default function Chart() {
  const { set, plan, info, theme } = useApp(), mode = set.acc
  const [first] = useState(() => ({ start: sessionStorage.getItem('sim-start') ?? '', trade: Number(sessionStorage.getItem('sim-trade')) || null }))
  const frame = useRef<HTMLIFrameElement>(null), goal = useRef<number | null>(first.trade), split = useSplit()
  const [page, setPage] = useState<ChartPage | null>(null), [loaded, setLoaded] = useState(0), [start, setStart] = useState(first.start), [graph, setGraph] = useState(true), [levels, setLevels] = useState(() => localStorage.getItem('sim-levels') !== '0'), [tooWide, setTooWide] = useState(false), [at, setAt] = useState<number | null>(first.trade)
  const [seen, setSeen] = useState<[number, number] | null>(null), [asked, setAsked] = useState<{ s: string; hours: Hours } | null>(null)
  const trades = useGet<Trade[]>(`/api/chart-trades?s=${set.s}`), bt = useBacktest(), ev = useEvaluations()
  const [view, setView] = useState<'same' | 'whole'>(() => (localStorage.getItem('sim-graph-mode') === 'whole' ? 'whole' : 'same')), [axisAt, setAxis] = useState<Axis | null>(null)
  // The answers themselves stay the same between draws; the states around them do not.
  const data = bt.status === 'done' ? bt.data : null, boxes = trades.status === 'done' ? trades.data : null, all = ev.status === 'done' ? ev.data : null
  useEffect(() => { sessionStorage.removeItem('sim-start'); sessionStorage.removeItem('sim-trade') }, [])

  const log = useMemo(() => {
    if (!data) return []
    const { cols, rows } = data.log, c = Object.fromEntries(cols.map((k, i) => [k, i]))
    return rows.map((r) => ({ n: r[c.n] as number, d: r[c.d] as string, xd: r[c.xd] as string, et: r[c.et] as string, xt: r[c.xt] as string, pnl: r[c.pnl] as number }))
  }, [data])
  // A strategy that only trades between 09:30 and 16:00 opens on those candles, any other on the full day.
  const own: Hours = log.every((t) => t.xd === t.d && t.et >= '09:30' && t.xt <= '16:00' && t.et <= t.xt) ? 'ny' : 'full'
  const hours = asked?.s === set.s ? asked.hours : own

  // The chart page starts anew for other candle hours or colours, because the library takes some of them only at the start. It opens on the same dates again.
  const kind = hours + theme, [before, setBefore] = useState(kind), now = useRef(seen), back = useRef<{ s: string; range: [number, number] } | null>(null)
  if (before !== kind) { setBefore(kind); setPage(null); setLoaded(0) }
  useEffect(() => { now.current = seen }, [seen])
  useEffect(() => () => { if (now.current) back.current = { s: set.s, range: now.current } }, [kind, set.s])
  useEffect(() => {
    const on = (e: MessageEvent) => { if (e.data === 'nq-chart' && e.source === frame.current?.contentWindow) setPage(onTheChart(frame.current!.contentWindow!, hours === 'ny', (a, b) => setSeen([a, b]), setTooWide)) }
    addEventListener('message', on)
    return () => removeEventListener('message', on)
  }, [hours])

  useEffect(() => { page?.levels(levels) }, [page, levels])
  useEffect(() => {
    if (!page || !graph || view !== 'same') return
    const off = page.axis(setAxis)
    return () => { off(); setAxis(null) }
  }, [page, graph, view])

  const days = all?.days ?? [], starts = all?.starts ?? []
  const account = starts.find((s) => s.d0 >= start) ?? starts.at(-1)
  const terms = useMemo(() => termsOf(plan, set, info), [plan, set, info])
  // On a prop account the boxes, the list and the text come from the trades the account is made of, not from the $100,000 account.
  const taken = useAsync<Raw>(mode === 'prop' ? `taken|${evaluationKey(set)}` : null, () => calc<Raw>(set, TAKEN)), raw = mode === 'prop' && taken.status === 'done' && !taken.busy ? taken.data : null
  const took = useMemo(() => (raw && account ? accountTrades(raw, plan, account.d0) : null), [raw, plan, account])
  const goals = useMemo(() => (account ? goalLine(account, terms.rounds, plan.cap) : null), [account, terms, plan.cap])
  const i0 = days.findIndex((x) => x.d === account?.d0), dateOf = (i: number) => days[i0 + Math.max(0, i - 1)]?.d ?? ''
  const line = mode === 'prop' && account && goals && i0 >= 0 ? `${accountLine(account, goals, terms.good, dateOf, set.cut === '1' && !cutFor(plan, info).why ? cutFor(plan, info).levels : [])} ${leftOut(took?.left ?? {})}` : ''
  // The trades on the chart: this account's days, or the whole period.
  const shown = useMemo<{ n: number; d: string; xd: string; pnl: number; end?: Taken['end'] }[]>(() => {
    if (mode === 'live') return log
    const by = new Map(log.map((t) => [t.n, t]))
    return (took?.taken ?? []).flatMap((t) => { const x = by.get(t.n); return x ? [{ ...x, pnl: t.got, end: t.end }] : [] })
  }, [log, mode, took])
  // Only when the trades on screen are this strategy's.
  const tags = useTags(set.s), picked = !bt.busy && shown.some((t) => t.n === at) ? at : null
  const goTo = useCallback((n: number) => {
    const t = boxes?.find((x) => x.n === n)
    if (t && page) void page.focus(Date.parse(t.entry_ts), Date.parse(t.exit_ts))
    setAt(n)
  }, [boxes, page])
  // A trade's box is always the strategy's. Its label has what this account made of it, and how the account ended it if it did.
  const boxed = useCallback((list: Taken[]) => {
    const by = new Map(boxes?.map((t) => [t.n, t])), early = new Map(raw?.early.map(([n, m, price]) => [n, { m, price }]))
    return list.flatMap(({ n, got, end }) => {
      const t = by.get(n), e = early.get(n)
      return t ? [{ ...t, pnl: got, ...(end ? { exit_reason: end } : {}), ...(e ? { exit_ts: new Date(Date.parse(t.entry_ts) + e.m * 6e4).toISOString(), exit_price: e.price } : {}) }] : []
    })
  }, [boxes, raw])
  // On a prop account only the trades of the chosen account are drawn: before it starts and after it ends it has none.
  const run = useMemo(() => {
    if (!boxes) return null
    if (mode === 'prop') return took ? boxed(took.taken) : null
    const pnl = new Map(log.map((t) => [t.n, t.pnl]))
    return boxes.filter((t) => pnl.has(t.n)).map((t) => ({ ...t, pnl: pnl.get(t.n) }))
  }, [mode, boxes, log, took, boxed])
  // The chart page takes a new strategy or new settings from the start. Another account of the same ones only changes the trades, the view stays.
  const basis = mode === 'prop' ? raw : run, given = useRef<{ page: ChartPage; basis: object } | null>(null)
  useEffect(() => {
    if (!page || !run || !basis || !data || bt.busy || trades.busy) return
    if (given.current?.page === page && given.current.basis === basis) return page.retrade(run)
    if (!run.length) return
    given.current = { page, basis }
    void page.nq.setRun(run, '30', Date.parse(run.at(-1)!.exit_ts) + DAY).then(() => given.current?.page === page && setLoaded((v) => v + 1))
    page.watch()
  }, [page, run, basis, data, bt.busy, trades.busy])
  const showAccount = () => { if (account) void page?.view(noon(account.d0) - DAY, Math.max(after(account.d1), noon(account.d0) + 6 * DAY)) }
  // Where it opens: the trade that was asked for, the chosen account from start to end, or the last week.
  useEffect(() => {
    if (!page || !loaded) return
    if (goal.current) {
      const n = goal.current, t = log.find((x) => x.n === n)
      // A prop account only has its own trades: one asked for from elsewhere is shown in the account that starts on its day.
      if (t && mode === 'prop' && account && (t.d < account.d0 || t.d > account.d1) && start !== t.d) return setStart(t.d)
      goal.current = null
      if (t) return goTo(n)
    }
    const old = back.current
    back.current = null
    if (old?.s === set.s) return void page.view(...old.range)
    if (mode === 'prop' && account) showAccount()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, mode, start, account?.d0, account?.d1])

  const ends = useMemo(() => (shown.length ? [noon(shown[0].d) - DAY, after(shown.at(-1)!.xd)] : null), [shown])
  const span = (z: string) => {
    if (!page || !ends) return
    if (z === '0') return void page.view(ends[0], ends[1])
    const half = (Number(z) * DAY) / 2, mid = seen ? (seen[0] + seen[1]) / 2 : ends[1]
    if (z === '1') {
      // The nearest day with a trade, from morning to evening.
      const d = noon(shown.reduce((a, t) => (Math.abs(noon(t.d) - mid) < Math.abs(noon(a.d) - mid) ? t : a)).d)
      return void page.view(d - half, d + half)
    }
    const c = Math.max(Math.min(mid, ends[1] - half), ends[0] + half)
    void page.view(c - half, c + half)
  }
  // The button of what is really on screen, also after zooming with the mouse. None when it is something in between.
  const zoom = useMemo(() => {
    if (!seen || !ends) return null
    const wide = (seen[1] - seen[0]) / DAY, whole = (ends[1] - ends[0]) / DAY
    if (seen[0] <= ends[0] + 2 * DAY && seen[1] >= ends[1] - 3 * DAY && wide < whole * 1.5 + 3) return '0'
    if (wide < 1.5) return '1'
    return ZOOM.find((z) => Number(z.value) > 1 && wide / Number(z.value) > 0.6 && wide / Number(z.value) < 1.5)?.value ?? null
  }, [seen, ends])

  const breaks = useMemo(() => (mode === 'prop' ? (account?.rounds ?? []).filter((i) => i < account!.path.length - 1) : []), [mode, account])
  const rows = useMemo<{ x: number; d: string; label: string; balance: number | null; target?: number; floor?: number; under?: number }[]>(() => {
    if (mode === 'prop') {
      return account?.path.flatMap((v, i) => {
        const row = { x: i, d: dateOf(i), label: i ? `Trading day ${i}, ${day(dateOf(i))}` : 'Start', balance: v, target: goals!.target[i], floor: account.floor[i] }
        // The next round starts again at zero: a gap in the line, then a new one.
        return breaks.includes(i) ? [row, { ...row, balance: null }, { ...row, balance: 0, target: terms.rounds[breaks.indexOf(i) + 1].goal, floor: -plan.loss }] : [row]
      }) ?? []
    }
    if (!data) return []
    const s = data.series, step = Math.ceil(s.dates.length / 900)
    return s.dates.flatMap((d, i) => (i % step && i !== s.dates.length - 1 ? [] : [{ x: i, d, label: day(d), balance: (s.equity[i] ?? 0) - 100000, under: Math.min(0, (s.equity[i] ?? 0) - (s.equity[i] ?? 0) / (1 + (s.drawdown[i] ?? 0))) || 0 }]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, account, data, all, breaks, goals, plan.loss])
  const ticks = useMemo(() => (mode === 'prop' ? null : dateTicks(rows.map((r) => r.d), 9)), [rows, mode]), dates = new Map(rows.map((r) => [r.x, r.d]))
  const axis = useMemo(() => niceAxis([0, ...(mode === 'prop' ? [-plan.loss] : []), ...rows.flatMap((r) => [r.balance, r.target, r.floor, r.under])], Math.max(2, Math.round((split.height - 30) / 48))), [rows, mode, plan, split.height])
  // The same, one entry a day, for the graph under the candles.
  const daily = useMemo<GraphDay[]>(() => {
    if (mode === 'prop') {
      return account?.path.slice(1).map((v, j) => {
        const i = j + 1, k = breaks.indexOf(i)
        return { d: dateOf(i), label: `Trading day ${i}, ${day(dateOf(i))}`, tick: `day ${i}`, balance: v, target: goals!.target[i], floor: account.floor[i], ...(k < 0 ? {} : { next: { target: terms.rounds[k + 1].goal, floor: -plan.loss } }) }
      }) ?? []
    }
    if (!data) return []
    const s = data.series
    return s.dates.map((d, i) => ({ d, label: day(d), tick: shortDay(d), balance: (s.equity[i] ?? 0) - 100000, under: Math.min(0, (s.equity[i] ?? 0) - (s.equity[i] ?? 0) / (1 + (s.drawdown[i] ?? 0))) || 0 }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, account, data, all, breaks, goals, plan.loss])
  // The part of the graph that the candles above show.
  const part = useMemo(() => {
    if (!seen) return null
    const inside = rows.filter((r) => noon(r.d) >= seen[0] - DAY / 2 && noon(r.d) <= seen[1] + DAY / 2)
    return inside.length && inside.length < rows.length ? [inside[0].x, inside.at(-1)!.x] : null
  }, [rows, seen])
  const move = (e: { activeTooltipIndex?: unknown }) => {
    const d = rows[Number(e.activeTooltipIndex)]?.d
    if (d) void page?.view(noon(d) - 2 * DAY, noon(d) + 2 * DAY)
  }
  const end = rows.at(-1)?.balance
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 p-3">
      <HeaderActions><span className="text-neutral-400">{mode === 'live' && set.risk !== '0' ? `${set.risk}% risk a trade` : sizeName(set.sz, info.inst.micro, info.inst.code)}, <span className={'font-medium ' + tone(end)}>{usd(end, true)}</span></span></HeaderActions>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {mode === 'prop' && account && (
          <select aria-label="Account by start day" className={PICK} value={account.d0} onChange={(e) => setStart(e.target.value)}>
            {starts.map((s) => <option key={s.d0} value={s.d0}>{day(s.d0)}, {s.end === 'pass' ? 'passed' : s.end === 'fail' ? 'failed' : 'still open'}, {s.days} day{s.days === 1 ? '' : 's'}</option>)}
          </select>
        )}
        <select aria-label="Go to a trade" className={PICK + ' max-w-56'} value={shown.some((t) => t.n === at) ? at! : ''} onChange={(e) => goTo(Number(e.target.value))}>
          <option value="" disabled>Go to a trade ({shown.length.toLocaleString('en-US')})</option>
          {shown.map((t) => <option key={t.n} value={t.n}>{day(t.d)}, {usd(t.pnl, true)}{t.end ? `, ${t.end}` : ''}</option>)}
        </select>
        <Segmented label="Zoom" value={zoom} options={ZOOM} onChange={span} />
        <Segmented label="Candle hours" value={hours} options={[{ value: 'ny', label: 'New York', title: 'Candles from 09:30 to 16:00' }, { value: 'full', label: 'Full day', title: 'Candles from 18:00 the evening before to 17:00' }]} onChange={(h) => { setAsked({ s: set.s, hours: h }) }} />
        <span className="flex gap-3">
          <Toggle pressed={levels} onChange={(v) => { setLevels(v); localStorage.setItem('sim-levels', v ? '1' : '0') }}
            title={tooWide ? 'Zoom in to see the levels: up to about 10 days, candles up to 30 minutes' : "Previous day's high and low (dashed), overnight high and low (dotted), VWAP since 18:00 (solid)"}>Levels</Toggle>
          <Toggle pressed={graph} onChange={setGraph}>Graph</Toggle>
        </span>
        {picked !== null && tags && <p className="-mt-1 basis-full text-xs leading-4 text-neutral-400">At the entry: {tags.get(picked)?.line ?? NOT_KNOWN}</p>}
      </div>
      {taken.status === 'error' && mode === 'prop' ? <AsyncNotice state={taken} what="" errorTitle="The account's trades could not be worked out" /> : null}
      {trades.status === 'error' || bt.status === 'error' ? <AsyncNotice state={trades.status === 'error' ? trades : bt} what="" errorTitle="The trades could not be loaded" /> : null}
      <div ref={split.box} className="flex min-h-0 flex-1 flex-col">
        {bt.status === 'done'
          ? <iframe key={kind} ref={frame} title="Candles with every trade" src="/tv/tv.html" className="min-h-0 w-full flex-1 rounded-md border border-neutral-800" />
          : <div className="flex-1"><AsyncNotice state={bt} what="the trades" errorTitle="The trades could not be loaded" /></div>}
        {graph && <Handle split={split} />}
        {graph && (
          <div className="surface flex shrink-0 flex-col overflow-hidden rounded-md border border-neutral-800" style={{ height: split.height }}>
            <div className="flex items-start gap-3 px-1.5 pt-1.5 text-xs">
              <Segmented label="Dates of the graph" value={view} options={MODES} onChange={(v) => { setView(v); localStorage.setItem('sim-graph-mode', v) }} />
              {line && <p className="min-w-0 self-center leading-4 text-neutral-300">{line}</p>}
            </div>
            {view === 'same' ? (
              <div className="min-h-0 flex-1">
                {axisAt && daily.length > 0 && <AccountGraph ny={hours === 'ny'} axis={axisAt} days={daily} start={mode === 'prop' ? { target: terms.rounds[0].goal, floor: account!.floor[0] } : {}} scale={axis} name={mode === 'prop' ? 'Balance' : 'Profit'}
                  none={`These candles hold none of ${mode === 'prop' ? 'this account' : 'the period'} (${day(daily[0].d)} to ${day(daily.at(-1)!.d)}).`} onShow={() => (mode === 'prop' ? showAccount() : span('0'))} />}
              </div>
            ) : (
              <div className="min-h-0 flex-1 px-1.5 pb-2">
                <ComposedChart responsive width="100%" height="100%" data={rows} margin={CHART_MARGIN} onClick={move} style={{ cursor: 'pointer' }}>
                  <CartesianGrid stroke={COLORS.grid} vertical={false} />
                  <XAxis dataKey="x" type="number" domain={[0, 'dataMax']} ticks={ticks?.at.length ? ticks.at.map((i) => rows[i].x) : undefined} tick={AXIS_TICK} stroke={COLORS.axis} tickLine={false} tickMargin={6} allowDecimals={false} interval={ticks?.at.length ? 'equidistantPreserveStart' : undefined} minTickGap={ticks?.at.length ? 12 : 24}
                    tickFormatter={(v: number) => (mode === 'prop' ? (v ? `day ${v}` : 'start') : (ticks?.format(dates.get(v) ?? '2000-01-01') ?? ''))} />
                  {valueAxis(shortMoney, axis)}
                  <Tooltip {...TOOLTIP_STYLE} isAnimationActive={false} cursor={{ stroke: COLORS.axis }} formatter={moneyTip} itemSorter={(x) => ORDER[String(x.dataKey)]} labelFormatter={(_, p) => String((p?.[0]?.payload as { label?: string } | undefined)?.label ?? '')} />
                  {part && <ReferenceArea x1={part[0]} x2={part[1]} fill={COLORS.strategy} fillOpacity={0.09} stroke={COLORS.axis} />}
                  {breaks.map((x, i) => <ReferenceLine key={x} x={x} stroke={COLORS.split} label={{ value: x > 0.8 * rows.at(-1)!.x ? `then round ${i + 2}` : `round ${i + 2}`, position: x > 0.8 * rows.at(-1)!.x ? 'insideTopRight' : 'insideTopLeft', fill: COLORS.tick, fontSize: 12 }} />)}
                  <ReferenceLine y={0} stroke={COLORS.split} strokeDasharray="3 3" />
                  {mode === 'prop' && <Line dataKey="target" name="Target now" stroke={COLORS.up} dot={false} isAnimationActive={false} type="stepAfter" />}
                  {mode === 'prop' ? <Line dataKey="floor" name="Loss floor" stroke={COLORS.down} dot={false} isAnimationActive={false} type="stepAfter" /> : <Area dataKey="under" name="Below its best" stroke="none" fill={COLORS.down} fillOpacity={0.3} isAnimationActive={false} />}
                  <Line dataKey="balance" name={mode === 'prop' ? 'Balance' : 'Profit'} stroke={COLORS.strategy} strokeWidth={1.75} dot={false} isAnimationActive={false} />
                </ComposedChart>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
