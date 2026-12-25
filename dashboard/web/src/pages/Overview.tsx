// One screen without scrolling. A prop account: that account and the normal one side by side. The normal account: that one alone, with more of it.
import { Fragment, useEffect, useMemo, useState } from 'react'
import { Area, AreaChart, CartesianGrid, ComposedChart, Line, LineChart, ReferenceLine, XAxis } from 'recharts'
import { day, pc, sizeName, tone, usd, useApp, wholeDays, type Backtest, type Settings } from '../app'
import { useAsync } from '../api'
import { loadCalc, calcSet, useCalc } from '../calc'
import { dateAxis, moneyTip, monthName, niceAxis, pctTip, shortMoney, tooltip, valueAxis } from '../components/chart'
import { PathsChart } from '../components/PathsChart'
import { quickSizes } from '../components/Sidebar'
import { AsyncNotice, HeaderActions, Key, Segmented, Stat } from '../components/ui'
import { useBacktest, useEvaluations } from '../hooks'
import { coinFlip, everyStart, loadDays, monteCarlo, rulesOf, summary, type Day, type Start } from '../prop'
import type { Plan } from '../app'
import { hasMoney } from '../prop-money'
import { AXIS_TICK, CHART_MARGIN, COLORS } from '../theme'
import { roundGoal } from '../tv'
import { divergingColor, seriesRows } from '../transform'

type View = 'real' | 'mc'
const BOX = 'surface flex min-h-0 min-w-0 flex-col gap-4 rounded-md border border-neutral-800 px-5 py-4 transition-opacity '
const FACTS = 'grid grid-cols-4 gap-x-4 gap-y-3 [@media(max-height:760px)]:gap-y-1.5'
const num = (v: number | null | undefined, d = 2) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(d).replace('-', '−'))
const plain = { dot: false, isAnimationActive: false } as const

/** The panel's name, its main number and what it means, with a short comparison on the right. */
function Lead(props: { title: string; value: string; unit?: string; className?: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-6">
      <div className="max-w-[70%] flex-none">
        <h2 className="text-sm font-medium text-neutral-300">{props.title.replace(/ (?=\S+$)/, '\u00a0')}</h2>
        <p className={'text-4xl leading-tight font-medium tracking-tight whitespace-nowrap [@media(max-height:760px)]:text-3xl ' + (props.className || 'text-neutral-50')}>
          {props.value}{props.unit && <span className="ml-2 text-base font-normal tracking-normal text-neutral-400">{props.unit}</span>}
        </p>
      </div>
      <div className="pb-1 text-right text-sm text-neutral-400">{props.children}</div>
    </div>
  )
}

// ---------------------------------------------------------------- the $100,000 account

/** 2,000 random histories as long as the log, by the project's own calculation (design/normal.js). */
type Fan = { at: number[]; mid: number[]; lo: number[]; hi: number[]; lines: number[][]; med: number; nlo: number; nhi: number; lose: number; y1: number; broke: number; dmed: number; dbad: number }
const FAN = '(f=>({at:f.at,mid:f.mid,lo:f.lo,hi:f.hi,lines:f.lines.slice(0,30),med:f.med,nlo:f.nlo,nhi:f.nhi,lose:f.lose,y1:f.y1,broke:f.broke,dmed:f.dmed,dbad:f.dbad}))(fan(s))'

const useName = () => {
  const { set, info } = useApp()
  return `$100,000 account, ${set.risk !== '0' ? `${set.risk}% risk` : sizeName(set.sz, info.inst.micro, info.inst.code)}`
}
/** At most 800 rows, the last one always kept. */
function useRows(bt: Backtest | null) {
  return useMemo(() => {
    const all = bt ? seriesRows(bt.series).rows : [], step = Math.ceil(all.length / 800)
    return all.filter((_, i) => i % step === 0 || i === all.length - 1)
  }, [bt])
}
function BalanceChart(props: { rows: ReturnType<typeof useRows>; nq?: boolean }) {
  const { rows, nq } = props
  return (
    <LineChart responsive width="100%" height="100%" data={rows} margin={CHART_MARGIN} syncId="overview">
      <CartesianGrid stroke={COLORS.grid} vertical={false} />
      {dateAxis(rows)}
      {valueAxis(shortMoney, niceAxis(rows.flatMap((r) => [r.equity, nq ? r.benchmark : null]), 5))}
      {tooltip(moneyTip)}
      {nq && <Line dataKey="benchmark" name="Holding NQ" stroke={COLORS.benchmark} strokeWidth={1.25} {...plain} />}
      <Line dataKey="equity" name="Balance" stroke={COLORS.strategy} strokeWidth={1.75} {...plain} />
    </LineChart>
  )
}
const EXAMPLE = Array.from({ length: 30 }, (_, j) => (r: { lines: number[] }) => r.lines[j])
const band = (r: { lo: number; hi: number }) => [r.lo, r.hi]
function FanChart({ f }: { f: Fan }) {
  const rows = useMemo(() => f.at.map((t, i) => ({ t, mid: f.mid[i], lo: f.lo[i], hi: f.hi[i], lines: f.lines.map((l) => l[i]) })), [f])
  return (
    <ComposedChart responsive width="100%" height="100%" data={rows} margin={CHART_MARGIN}>
      <CartesianGrid stroke={COLORS.grid} vertical={false} />
      <XAxis dataKey="t" type="number" domain={[0, 'dataMax']} tick={AXIS_TICK} stroke={COLORS.axis} tickLine={false} tickMargin={6} minTickGap={40} tickFormatter={(t: number) => (t ? `day ${t}` : 'start')} />
      {valueAxis(shortMoney, niceAxis([...f.lo, ...f.hi], 5))}
      {tooltip((v) => (Array.isArray(v) ? `${usd(v[0])} to ${usd(v[1])}` : moneyTip(v)), (t) => `After ${t} days with a trade`)}
      <Area dataKey={band} name="19 in 20" stroke="none" fill={COLORS.fan} fillOpacity={0.12} activeDot={false} {...plain} />
      {EXAMPLE.slice(0, f.lines.length).map((k, j) => <Line key={j} dataKey={k} stroke={COLORS.path} strokeOpacity={0.22} strokeWidth={0.75} activeDot={false} tooltipType="none" {...plain} />)}
      <ReferenceLine y={100000} stroke={COLORS.exitBand} strokeDasharray="3 3" />
      <Line dataKey="mid" name="Median" stroke={COLORS.strategy} strokeWidth={2} {...plain} />
    </ComposedChart>
  )
}
const fanFacts = (f: Fan, bt: Backtest) => [
  { label: '19 in 20 end at', value: `${shortMoney(f.nlo)} to ${shortMoney(f.nhi)}`, title: '95% of the random histories', wide: true },
  { label: 'Goes broke', value: pc(f.broke, 1), className: f.broke ? 'text-red-300' : '', title: 'Share of histories where the balance reaches $0' },
  { label: 'Ends lower', value: pc(f.lose, 1), title: 'Ends below $100,000' },
  { label: 'First year loses', value: pc(f.y1, 1), title: 'Chance that the first 12 months end below $100,000' },
  { label: 'Usual deepest drop', value: pc(f.dmed, 1), className: 'text-red-300', title: 'Median over the histories' },
  { label: '1 in 20 drops', value: pc(f.dbad, 1), className: 'text-red-300', title: '1 in 20 histories falls further than this' },
  { label: 'Real history', value: shortMoney(bt.account.final), title: 'The final balance of the log itself' },
]
function FanLead({ f, title }: { f: Fan; title: string }) {
  return <Lead title={title} value={usd(f.med)} unit="median">2,000 random histories<br />as long as the real one</Lead>
}

/** The normal account beside a prop account. */
function Normal({ view }: { view: View }) {
  const state = useBacktest(), bt = state.status === 'done' ? state.data : null, rows = useRows(bt), title = useName(), mc = view === 'mc'
  const fan = useCalc<Fan>(mc ? FAN : null), f = fan.status === 'done' ? fan.data : null
  if (!bt || (mc && !f)) return <section className={BOX}><AsyncNotice state={bt ? fan : state} what="the $100,000 account" errorTitle="This account could not be worked out" /></section>
  const a = bt.account, m = bt.metrics.full!, b = bt.benchmark_metrics.full!, years = bt.calendar.annual
  return (
    <section aria-label="Normal account" className={BOX + (state.busy || (mc && fan.busy) ? 'opacity-50' : '')}>
      {mc && f ? <FanLead f={f} title={title} /> : (
        <Lead title={title} value={usd(a.final)}><span className={tone(a.net)}>{usd(a.net, true)}</span> after costs<br />{pc(m.total_return)}, holding NQ {pc(b.total_return)}</Lead>
      )}
      {a.broke && !mc && <p role="alert" className="text-sm text-red-300">The account was lost on {day(a.broke)}.</p>}
      <div className="min-h-[7rem] flex-1">{mc && f ? <FanChart f={f} /> : <BalanceChart rows={rows} />}</div>
      <div className={FACTS}>
        {mc && f ? fanFacts(f, bt).map(({ wide, ...x }) => <div key={x.label} className={wide ? 'col-span-2' : ''}><Stat {...x} /></div>) : <>
          <Stat label="Return a year" value={pc(m.cagr, 1)} sub={`NQ ${pc(b.cagr, 1)}`} className={tone(m.cagr)} title="Compound annual growth rate (CAGR)" />
          <Stat label="Deepest drop, by trade" value={pc(a.worst_drop_pct, 1)} sub={usd(a.worst_drop)} className="text-red-300" title="Maximum drawdown, trade by trade" />
          <Stat label="Sharpe" value={num(m.sharpe)} sub={m.sharpe_ci95 ? `likely ${num(m.sharpe_ci95[0], 1)} to ${num(m.sharpe_ci95[1], 1)}` : undefined} title="Average return divided by its swings, over a year, with its 95% confidence interval" />
          <Stat label="Profit factor" value={num(a.pf)} sub={`Sortino ${num(m.sortino)}`} title="Everything won divided by everything lost" />
          <Stat label="Won" value={pc(a.won)} sub={`${usd(a.avg_win)}, ${usd(a.avg_loss)}`} title="Share of trades that made money, with the average win and loss" />
          <Stat label="Average trade" value={usd(a.avg, true)} sub={`costs ${usd(a.costs)}`} className={tone(a.avg)} title="After costs. Below: all costs together" />
          <Stat label="Trades a year" value={String(Math.round(a.tpy))} sub={a.skipped ? `${a.skipped.toLocaleString('en-US')} too large` : `${a.trades.toLocaleString('en-US')} in all`} title={a.skipped ? 'Trades left out because one contract is more than this size or risk allows' : undefined} />
          <Stat label="Losing years" value={`${years.filter((y) => y.strategy < 0).length} of ${years.length}`} sub={`worst ${pc(Math.min(...years.map((y) => y.strategy)), 1)}`} />
        </>}
      </div>
    </section>
  )
}

/** The normal account alone, over the whole screen. */
function Live({ view }: { view: View }) {
  const state = useBacktest(), bt = state.status === 'done' ? state.data : null, rows = useRows(bt), title = useName(), mc = view === 'mc', tall = useRoom('(min-height: 860px)')
  const fan = useCalc<Fan>(mc ? FAN : null), f = fan.status === 'done' ? fan.data : null
  if (!bt || (mc && !f)) return <div className="p-4"><AsyncNotice state={bt ? fan : state} what="the $100,000 account" errorTitle="This account could not be worked out" /></div>
  const a = bt.account, m = bt.metrics.full!, b = bt.benchmark_metrics.full!, years = [...bt.calendar.annual].reverse(), months = bt.calendar.monthly, largest = Math.max(...months.map((x) => Math.abs(x.strategy)), 0.01)
  const byMonth = tall && months.length <= 24, drop = niceAxis([0, -0.01, ...rows.map((r) => r.drawdown)], 2)
  const facts: [string, string, string?, string?][] = [
    ['Return a year', pc(m.cagr, 1), tone(m.cagr), 'Compound annual growth rate (CAGR)'], ['Deepest drop, by trade', `${pc(a.worst_drop_pct, 1)}, ${usd(a.worst_drop)}`, 'text-red-300', 'Maximum drawdown, trade by trade'],
    ['Sharpe', num(m.sharpe) + (m.sharpe_ci95 ? `, likely ${num(m.sharpe_ci95[0], 1)} to ${num(m.sharpe_ci95[1], 1)}` : ''), '', 'Average return divided by its swings, over a year, with its 95% confidence interval'], ['Sortino', num(m.sortino), '', 'Like Sharpe, counting only the swings downwards'],
    ['Profit factor', num(a.pf), '', 'Everything won divided by everything lost'], ['Swings a year', pc(m.ann_vol, 1), '', 'Annualized volatility'],
    ['Won', pc(a.won)], ['Average win, loss', `${usd(a.avg_win)}, ${usd(a.avg_loss)}`], ['Average trade', usd(a.avg, true), tone(a.avg)], ['Best, worst trade', `${usd(a.best_trade)}, ${usd(a.worst_trade)}`],
    ['Trades a year', `${Math.round(a.tpy)}, ${a.trades.toLocaleString('en-US')} in all`], ['Days in the market', pc(m.pct_days_in_market)], ['All costs', usd(a.costs)], ...(a.skipped ? [['Too large to take', `${a.skipped.toLocaleString('en-US')} trades`]] as [string, string][] : []),
  ]
  return (
    <div className={'grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_15rem] grid-rows-[minmax(0,1fr)] gap-3 p-3 transition-opacity xl:grid-cols-[minmax(0,1fr)_21rem] 2xl:grid-cols-[minmax(0,1fr)_25rem] ' + (state.busy || (mc && fan.busy) ? 'opacity-50' : '')}>
      <section aria-label="Balance" className={BOX}>
        {mc && f ? <FanLead f={f} title={title} /> : (
          <Lead title={title} value={usd(a.final)}>
            <span className={tone(a.net)}>{usd(a.net, true)}</span> after costs<br />
            <span className="inline-flex flex-wrap justify-end gap-x-4"><Key color={COLORS.strategy}>account {pc(m.total_return)}</Key><Key color={COLORS.benchmark}>holding NQ {pc(b.total_return)}</Key></span>
          </Lead>
        )}
        {a.broke && !mc && <p role="alert" className="text-sm text-red-300">The account was lost on {day(a.broke)}.</p>}
        <div className="min-h-0 flex-[3]">{mc && f ? <FanChart f={f} /> : <BalanceChart rows={rows} nq />}</div>
        {!mc && (
          <div className="min-h-0 flex-1">
            <AreaChart responsive width="100%" height="100%" data={rows} margin={CHART_MARGIN} syncId="overview">
              <CartesianGrid stroke={COLORS.grid} vertical={false} />
              <XAxis dataKey="date" hide />
              {valueAxis((v) => (v ? pc(v, Math.abs(v * 100) % 1 > 1e-6 ? 1 : 0) : 'best'), drop)}
              {tooltip(pctTip)}
              <Area dataKey="drawdown" name="Below its best" stroke={COLORS.down} fill={COLORS.down} fillOpacity={0.22} {...plain} />
            </AreaChart>
          </div>
        )}
      </section>
      <section aria-label="Figures" className={BOX + ' !gap-3 overflow-hidden'}>
        <dl className="shrink-0 text-xs xl:text-sm">
          {(mc && f ? fanFacts(f, bt).map((x): (typeof facts)[number] => [x.label, x.value, x.className, x.title]) : facts).map(([k, v, c, t]) => (
            <div key={k} title={t} className="flex items-baseline justify-between gap-3 border-b border-neutral-800 py-[3px] xl:py-1 [@media(min-height:1000px)]:py-1.5"><dt className="shrink-0 text-neutral-400">{k}</dt><dd className={'text-right font-medium ' + (c || 'text-neutral-100')}>{v.split(', ').map((x, i, all) => <Fragment key={i}><span className="whitespace-nowrap">{x}{i < all.length - 1 && ','}</span> </Fragment>)}</dd></div>
          ))}
        </dl>
        {/* Up to two years month by month if there is room, otherwise year by year with a shade per month. */}
        <div className="flex min-h-0 flex-1 flex-col text-xs xl:text-sm">
          <div className="flex gap-2 pb-1 text-xs text-neutral-400"><span className="flex-1">{byMonth ? 'Month' : 'Year'}</span><span className="w-14 text-right">account</span>{!byMonth && <span className="w-10 text-right">NQ</span>}</div>
          <ol className="grid min-h-0 flex-1 auto-rows-[minmax(0,1.75rem)] overflow-hidden">
            {byMonth ? [...months].reverse().map((x) => (
              <li key={`${x.year}-${x.month}`} className="flex items-center gap-2 leading-none">
                <span className="w-16 text-neutral-400">{monthName(`${x.year}-${String(x.month).padStart(2, '0')}-01`)}</span>
                <span className="flex h-1.5 flex-1"><span className="flex flex-1 justify-end">{x.strategy < 0 && <span style={{ width: `${(-x.strategy / largest) * 100}%`, background: COLORS.down }} />}</span><span className="flex-1 border-l border-neutral-600">{x.strategy > 0 && <span className="block h-full" style={{ width: `${(x.strategy / largest) * 100}%`, background: COLORS.up }} />}</span></span>
                <span className={'w-14 text-right font-medium ' + tone(x.strategy)}>{pc(Math.abs(x.strategy) < 5e-4 ? 0 : x.strategy, 1)}</span>
              </li>
            )) : years.map((y) => (
              <li key={y.year} className="flex items-center gap-2 leading-none" title={y.partial ? 'Only part of this year is in the period' : undefined}>
                <span className="w-9 text-neutral-400">{y.year}</span>
                <span className="grid h-[55%] flex-1 grid-cols-12 gap-px">
                  {Array.from({ length: 12 }, (_, i) => { const x = months.find((q) => q.year === y.year && q.month === i + 1); return x ? <span key={i} title={`${monthName(`${y.year}-${String(i + 1).padStart(2, '0')}-01`)}: ${pc(x.strategy, 1)}`} style={{ background: divergingColor(x.strategy, largest) }} /> : <span key={i} /> })}
                </span>
                <span className={'w-14 text-right font-medium ' + tone(y.strategy)}>{pc(y.strategy, 1)}</span>
                <span className="w-10 text-right text-neutral-400">{pc(y.benchmark)}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  )
}

// ---------------------------------------------------------------- the prop account

const pause = () => new Promise((ok) => setTimeout(ok))
/** Random evaluations from the prop simulator: real days drawn in runs of about ten. The first 1,000 are drawn as lines. */
function random(days: Day[], plan: Plan, set: Settings, draw = 1000) {
  // An evaluation that runs out of its calendar days has failed.
  const max = plan.instant ? null : rulesOf(plan, set.pay, set.fee)?.steps[0].max
  const r = monteCarlo(days, plan, set, { paths: 2000, tracePaths: draw }), p = r.perAttempt, n = p.attemptsObserved
  const open = max ? 0 : p.failureBreakdown.abandoned / n
  const starts = (r.trace?.challenge ?? []).map((t): Start => ({ d0: '', d1: '', end: t.outcome === 'passed' ? 'pass' : t.outcome === 'abandoned' && !max ? 'open' : 'fail', days: t.equity.length, path: [0, ...t.equity.map((v) => v - plan.cap)], floor: [], ...((plan.rounds ?? 1) > 1 ? { rounds: t.stepBoundaries } : {}) }))
  const won = starts.filter((s) => s.end === 'pass').map((s) => s.days).sort((a, b) => a - b), at = (q: number) => won[Math.min(won.length - 1, Math.floor(q * won.length))]
  return { pass: p.passProbability, open, idle: p.failureBreakdown.inactivity / n, fail: 1 - p.passProbability - open, starts, median: at(0.5), nine: at(0.9), first: r.funded?.payoutProbability ?? null, wait: r.funded?.daysToFirstPayout?.p50 ?? null }
}

/** How sure the chance is: the whole log rebuilt 400 times (design/monte.js). Size after size, in short slices. */
function useRanges(list: string[], on: boolean) {
  const { set } = useApp(), key = JSON.stringify([set.s, set.plan, set.per, set.slip, set.stop, set.keep, set.deal, set.news, set.cut, list])
  const [got, setGot] = useState<{ key: string; by: Record<string, { lo: number; hi: number }> }>({ key: '', by: {} })
  useEffect(() => {
    if (!on) return
    let live = true
    void (async () => {
      const w = (await loadCalc(set)) as unknown as Window & { eval: (c: string) => unknown }
      for (const sz of list) {
        if (!live) return
        const run = w.eval('(s,alive)=>range({...S,...s},alive)') as (s: object, alive: () => boolean) => Promise<{ lo: number; hi: number } | null>
        const r = await run({ ...calcSet({ ...set, sz }) }, () => live).catch(() => null)
        if (r && live) setGot((old) => ({ key, by: { ...(old.key === key ? old.by : {}), [sz]: { lo: r.lo, hi: r.hi } } }))
      }
    })()
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, on])
  return got.key === key ? got.by : {}
}

function SizeRow({ view }: { view: View }) {
  const { set, plan, info, period, change } = useApp(), mc = view === 'mc'
  // design/monte.js knows only the rules of Topstep 50K and Vest. For other plans the coin flip stands there instead.
  const sure = mc && !plan.rules
  const list = quickSizes(info, plan, period, set.sz)
  const state = useAsync(`sizes|${view}|${JSON.stringify([set.s, set.plan, set.per, set.slip, set.stop, set.keep, set.deal, set.news, set.cut, list])}`, async () => {
    const out: { sz: string; pass: number | null; flip: number | null; days: number | null }[] = []
    for (const sz of list) {
      const days = await loadDays({ ...set, sz }).catch(() => [])
      const ok = days.length >= 5, r = ok && mc ? random(days, plan, set) : null, s = ok && !mc ? summary(everyStart(days, plan)) : null
      out.push({ sz, pass: r?.pass ?? s?.pass ?? null, flip: ok ? summary(coinFlip(days, plan)).pass : null, days: (r ? r.median : s?.days) ?? null })
      await pause()
    }
    return out
  })
  const ranges = useRanges(list, sure && state.status === 'done')
  if (state.status !== 'done') return <div className="h-[7.5rem]"><AsyncNotice state={state} what="the other sizes" errorTitle="The other sizes could not be run" /></div>
  return (
    <div className="-mx-2 grid grid-cols-6 border-t border-neutral-800 pt-2" role="group" aria-label="Pass chance by size">
      <p className="col-span-6 px-2 pb-0.5 text-xs text-neutral-500">By size: pass chance, {sure ? 'its 95% range' : 'the coin flip'}, median trading days {plan.inst ? 'to earn it back' : 'to pass'}</p>
      {state.data.map((r) => (
        <button key={r.sz} type="button" aria-pressed={r.sz === set.sz} onClick={() => change({ sz: r.sz })} title={sure ? 'Below the chance: its 95% range, from the log rebuilt 400 times' : `Coin flip ${pc(r.flip)}`}
          className={'min-w-0 rounded-md px-2 py-1 text-left transition-colors ' + (r.sz === set.sz ? 'bg-neutral-800' : 'hover:bg-neutral-800')}>
          <span className="block truncate text-xs text-neutral-400">{sizeName(r.sz, info.inst.micro, info.inst.code)}</span>
          <span className={'block text-base font-medium ' + (r.sz === set.sz ? 'text-neutral-50' : 'text-neutral-200')}>{pc(r.pass)}</span>
          <span className="block truncate text-xs text-neutral-400">{sure ? (ranges[r.sz] ? `${pc(ranges[r.sz].lo).replace('%', '')} to ${pc(ranges[r.sz].hi)}` : '…') : `flip ${pc(r.flip)}`}</span>
          <span className="block truncate text-xs text-neutral-300">{r.days == null || !Number.isFinite(r.days) ? 'none passed' : `${wholeDays(r.days)} ${wholeDays(r.days) === '1' ? 'day' : 'days'}`}</span>
        </button>
      ))}
    </div>
  )
}

function Prop({ view }: { view: View }) {
  const { set, plan, info, go } = useApp(), mc = view === 'mc', instant = !!(plan.inst || plan.instant)
  const state = useEvaluations(), d = state.status === 'done' ? state.data : null, bt = useBacktest(), a = bt.status === 'done' && bt.data.account.trades ? bt.data.account : null
  // Emptied first: while opening, the page worked out some sizes with Topstep's rules.
  const slow = useCalc<number>('(memo={},(r=>r.late/r.n)(sim(s)))', { rk: '0' })
  const money = useCalc<{ p1: number; mid: number; lost: number; days: number }>(hasMoney(plan) ? '(e=>({p1:e.p1,mid:e.mid,lost:e.lost,days:e.days}))(econ(s))' : null)
  const draw = useAsync(mc && d ? `random|${JSON.stringify([set.s, set.plan, set.per, set.sz, set.slip, set.stop, set.pay, set.fee, set.keep, set.deal, set.news, set.cut])}` : null, async () => { const days = await loadDays(set); await pause(); return random(days, plan, set) })
  const r = draw.status === 'done' ? draw.data : null
  if (!d || (mc && !r)) return <section className={BOX}><AsyncNotice state={d ? draw : state} what="every evaluation" errorTitle="The evaluations could not be run" /></section>
  const s = d.sum, $ = money.status === 'done' ? money.data : null, now = mc && r ? r : s, idle = mc && r ? r.idle : d.starts.filter((x) => x.why === 'idle').length / d.starts.length
  const pick = (x: { d0: string }) => { sessionStorage.setItem('sim-start', x.d0); go('chart') }
  // A strategy the plan does not allow still gets its figures, in grey and said to be only a what-if.
  const banned = (plan.flat ? info.facts.prop : info.facts.noClock).length > 0, grey = banned ? 'grayscale ' : ''
  const wait = r?.wait == null ? null : wholeDays(r.wait), paid = $ && Number.isFinite($.days) ? wholeDays($.days) : null
  return (
    <section aria-label="Prop account" className={BOX + (state.busy || (mc && draw.busy) ? 'opacity-50' : '')}>
      <Lead title={`${plan.name}, ${sizeName(set.sz, info.inst.micro, info.inst.code)}${set.stop !== '0' ? `, ${usd(Number(set.stop))} daily limit` : ''}`} value={pc(now.pass)} className={banned ? 'text-neutral-400' : undefined} unit={plan.inst ? 'earn the price back' : instant ? 'cover the price in profit' : (plan.rounds ?? 1) > 1 ? plan.rounds === 2 ? 'pass both rounds' : `pass all ${plan.rounds} rounds` : 'pass'}>
        coin flip <span className="font-medium text-neutral-100">{pc(d.flip.pass)}</span><br />{mc ? '2,000 random histories' : `${s.n.toLocaleString('en-US')} real start days`}
        {a && <><br />{Math.round((a.tpy * (a.trades + a.skipped)) / a.trades)} trades a year</>}
      </Lead>
      {banned && <p className="-mt-2 text-sm text-neutral-200">If it were allowed: this strategy is not usable on {plan.name}.</p>}
      <div className={grey + 'flex h-1.5 shrink-0 gap-0.5'} role="img" aria-label={`${pc(now.pass)} pass, ${pc(now.fail)} fail, ${pc(now.open)} still open`}>
        <span style={{ width: `${now.pass * 100}%`, background: 'var(--up)' }} /><span style={{ width: `${now.fail * 100}%`, background: 'var(--down)' }} /><span className="flex-1 bg-neutral-600" />
      </div>
      <div className={grey + 'min-h-[7rem] flex-1'}><PathsChart starts={mc && r ? r.starts : d.starts} goal={roundGoal(plan)} loss={plan.loss} height="100%" onPick={mc ? undefined : pick} /></div>
      <div className={grey + FACTS}>
        <Stat label="Failed" value={pc(now.fail)} sub={idle >= 0.005 ? `${pc(idle)} for not trading` : `still open ${pc(now.open)}`} className="text-red-300" />
        {mc && r
          ? <Stat label="Median days" value={wholeDays(r.median)} sub={r.nine ? `9 in 10 within ${wholeDays(r.nine)}` : 'none passed'} title="Trading days until it passes" />
          : <Stat label="Median days" value={wholeDays(s.days)} sub={Number.isFinite(s.calendar) ? `${wholeDays(s.calendar)} on the calendar` : 'none passed'} title="Trading days until it passes" />}
        {mc && r
          ? <Stat label="First payout" value={pc(r.first)} sub={wait ? `median ${wait} ${wait === '1' ? 'day' : 'days'}` : 'none paid'} title="Chance of at least one payout after passing, within 252 trading days" />
          : instant
            ? <Stat label="First payout" value={$ ? pc($.p1) : '…'} sub={paid ? `median ${paid} ${paid === '1' ? 'day' : 'days'}` : undefined} title="In trading days" />
            : !plan.cons ? <Stat label="Consistency" value="No rule" sub="one big day is fine" title="This plan has no limit on the best day" />
            : <Stat label="Slowed down" value={slow.status === 'done' ? pc(slow.data) : '…'} sub="by consistency" title="Accounts that needed longer because of the consistency rule" />}
        <Stat label="12 months" value={$ ? usd($.mid) : hasMoney(plan) && money.status !== 'error' ? '…' : '—'} sub={$ ? `${pc($.lost)} lose money` : hasMoney(plan) ? undefined : 'price unknown'} className={$ ? tone($.mid) : ''} title="Median of any 12 months of the real history after fees, and how many of them lose money" />
      </div>
      <div className={grey || undefined}><SizeRow view={view} /></div>
    </section>
  )
}

/** Whether the window is at least this large. */
function useRoom(q: string) {
  const [wide, setWide] = useState(() => matchMedia(q).matches)
  useEffect(() => {
    const m = matchMedia(q), on = () => setWide(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [q])
  return wide
}
export default function Overview() {
  const { set, plan } = useApp(), wide = useRoom('(min-width: 1180px)'), live = set.acc === 'live'
  const [view, setView] = useState<View>('real'), [side, setSide] = useState<'prop' | 'normal'>('prop')
  return (
    <>
      <HeaderActions>
        {!live && !wide && <Segmented label="Account shown" value={side} options={[{ value: 'prop', label: plan.firm }, { value: 'normal', label: '$100,000' }]} onChange={setSide} />}
        <Segmented label="Real history or Monte Carlo" value={view} options={[{ value: 'real', label: 'Real history' }, { value: 'mc', label: 'Monte Carlo', title: 'Random histories built from the real days' }]} onChange={setView} />
      </HeaderActions>
      {live ? <Live view={view} /> : (
        <div className={'grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-3 p-3 ' + (wide ? 'grid-cols-2' : 'grid-cols-1')}>
          {(wide || side === 'prop') && <Prop view={view} />}
          {(wide || side === 'normal') && <Normal view={view} />}
        </div>
      )}
    </>
  )
}
