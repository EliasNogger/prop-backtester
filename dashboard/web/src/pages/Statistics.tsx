// Is the edge real, how is it shaped, and how does it compare with holding the market. The $100,000 account, no prop rules.
import { RobustNote } from '../robust-parts'
import { useMemo } from 'react'
import { CartesianGrid, Line, LineChart, XAxis } from 'recharts'
import { useAsync, usePost } from '../api'
import { accountQuery, day, pc, tone, useApp, type Backtest } from '../app'
import { dateAxis, niceAxis, shortMoney, tooltip, valueAxis } from '../components/chart'
import { AsyncNotice, Key, Panel } from '../components/ui'
import { useBacktest } from '../hooks'
import { days, dayStats, type Days, type DayStats } from '../stat-calc'
import { count, logTrades, num, plain, plainPc, reach, ticks, usd, type LogTrade } from '../stat-log'
import { metricGroups, type Metric } from '../stat-metrics'
import { Cap, DotChart, Histogram, List, TD, TH } from '../stat-parts'
import { AXIS_TICK, CHART_MARGIN, COLORS } from '../theme'
import { logAxis } from '../transform'
import type { Metrics } from '../types'

type Quant = { metrics: Metric[]; greeks: { Strategy?: { alpha: number | null; beta: number | null } } }
type Luck = { tried: number; expected_best: number | null; this: { sharpe: number; psr: number | null; dsr: number | null; days: number } | null; from: string; to: string }
type Part = { bt: Backtest; log: LogTrade[]; d: Days; x: DayStats; jq: (name: string) => number | null; code: string }

function AgainstMarket({ bt, x, code }: Part) {
  const m = bt.metrics.full!, b = bt.benchmark_metrics.full!, years = bt.calendar.annual
  const of = (k: 'strategy' | 'benchmark', f: (...a: number[]) => number) => f(...years.map((y) => y[k]))
  const lines: [string, (m: Metrics) => string, string?][] = [
    ['Return a year', (v) => pc(v.cagr, 1)], ['Total return', (v) => pc(v.total_return, Math.abs(v.total_return) < 0.1 ? 1 : 0)], ['Volatility a year', (v) => pc(v.ann_vol, 1)], ['Sharpe', (v) => num(v.sharpe)], ['Sortino', (v) => num(v.sortino)],
    ['Deepest drawdown', (v) => pc(v.max_drawdown, 1)], ['Return ÷ drawdown', (v) => num(v.max_drawdown && v.cagr !== null ? v.cagr / -v.max_drawdown : null)],
  ]
  const ends: [string, string, string][] = [['Best year', pc(of('strategy', Math.max), 1), pc(of('benchmark', Math.max), 1)], ['Worst year', pc(of('strategy', Math.min), 1), pc(of('benchmark', Math.min), 1)]]
  // The line at NQ's risk only means something while the account would have survived it.
  const alive = x.same.every((v) => v > 0.01)
  const { rows, axis, log } = useMemo(() => {
    const S = bt.series, step = Math.ceil(S.dates.length / 900), e0 = S.equity[0]!, b0 = S.benchmark_equity[0]!
    const all = S.dates.map((date, i) => ({ date, own: (S.equity[i] ?? 0) / e0, nq: (S.benchmark_equity[i] ?? b0) / b0, same: alive ? (i ? x.same[i - 1] : 1) : null })).filter((_, i, a) => i % step === 0 || i === a.length - 1)
    const v = all.flatMap((r) => [r.own, r.nq, ...(r.same === null ? [] : [r.same])]).filter((q) => q > 0)
    return { rows: all.map((r) => (r.own > 0 ? r : { ...r, own: null })), ...(Math.max(...v) > 2.5 * Math.min(...v) ? { axis: logAxis(Math.min(...v), Math.max(...v))!, log: true } : { axis: niceAxis(v), log: false }) }
  }, [bt, x, alive])
  const times = (v: number) => `${Number(v.toFixed(v < 2 ? 2 : 1))}×`
  return (
    <Panel title={`Against holding ${code}`} subtitle={`${code} is bought with all of the $100,000 on the first day and held. Its dividends are not included.`}>
      <div className="grid gap-6 lg:grid-cols-[minmax(20rem,2fr)_3fr]">
        <table className="h-fit w-full text-xs tabular-nums">
          <thead><tr><th /><th className={TH + 'text-right'}>Strategy</th><th className={TH + 'text-right'}>{code}</th></tr></thead>
          <tbody>
            {[...lines.map(([label, f]) => [label, f(m), f(b)]), ...ends].map(([label, own, nq]) => (
              <tr key={label} className="border-t border-neutral-800"><td className="py-1.5 text-neutral-400">{label}</td><td className={TD + 'text-right text-neutral-100'}>{own}</td><td className={TD + 'text-right text-neutral-300'}>{nq}</td></tr>
            ))}
          </tbody>
        </table>
        <div>
          <Cap aside={<span className="flex flex-wrap gap-x-3"><Key color={COLORS.strategy}>Strategy</Key>{alive && <Key color={COLORS.strategy} dashed>Strategy at {code}’s risk, {num(x.scale, 1)}× the size</Key>}<Key color={COLORS.benchmark}>Holding {code}</Key></span>}>Growth{log && ', log scale'}</Cap>
          <LineChart responsive width="100%" height={270} data={rows} margin={CHART_MARGIN}>
            <CartesianGrid stroke={COLORS.grid} vertical={false} />
            {dateAxis(rows)}
            {valueAxis(times, { log, domain: axis.domain, ticks: axis.ticks, width: 48 })}
            {tooltip((v) => (typeof v === 'number' ? `${v.toFixed(2)}×` : '—'))}
            <Line dataKey="nq" name={`Holding ${code}`} stroke={COLORS.benchmark} strokeWidth={1.25} dot={false} isAnimationActive={false} />
            {alive && <Line dataKey="same" name={`Strategy at ${code}’s risk`} stroke={COLORS.strategy} strokeWidth={1} strokeDasharray="4 3" dot={false} isAnimationActive={false} />}
            <Line dataKey="own" name="Strategy" stroke={COLORS.strategy} strokeWidth={1.75} dot={false} isAnimationActive={false} />
          </LineChart>
        </div>
      </div>
    </Panel>
  )
}

function AlphaBeta({ d, x, jq, code }: Part) {
  const dots = useMemo(() => d.on.map((i) => ({ x: d.m[i], y: d.r[i], tone: 'grey' as const, id: i })), [d])
  const xm = Math.max(0.01, reach(d.m.map(Math.abs))), ym = Math.max(0.002, reach(d.on.map((i) => Math.abs(d.r[i])), 0.995)) * 1.05
  const [ta, tb] = x.reg.t, big = x.curve.t[2]
  return (
    <Panel title="Alpha and beta" subtitle={`How much of the result comes from ${code} itself. Alpha is what is left without it.`}>
      <div className="grid gap-6 lg:grid-cols-[minmax(20rem,2fr)_3fr]">
        <List className="sm:grid-cols-2 lg:grid-cols-1" items={[
          { label: 'Alpha a year', value: pc(x.alpha, 1), hint: `Yearly return left after taking out the part explained by ${code}. The table at the bottom counts the days in a year slightly differently`, className: tone(x.alpha) },
          { label: 'Alpha T-stat', value: num(ta), hint: 'Above 2 is unlikely to be chance' },
          { label: 'Beta', value: num(x.beta), hint: `How much the account moves when ${code} moves 1%` },
          { label: 'Beta T-stat', value: num(tb) },
          { label: 'R²', value: pc(jq('R²'), 1), hint: `Share of the daily ups and downs explained by ${code}` },
          { label: 'Correlation', value: num(x.corr) },
          { label: 'Information ratio', value: num(x.ir), hint: `Alpha for each unit of risk that ${code} does not explain` },
          { label: `On ${code}’s up days`, value: `${pc(x.upDays, 1)} of the move`, hint: 'Average result of those days as a share of the market’s average move' },
          { label: `On ${code}’s down days`, value: `${pc(x.downDays, 1)} of the move`, hint: 'Below 0: the account made money while the market fell' },
          { label: 'Big-move T-stat', value: num(big), hint: `Above 2: it earns more when ${code} moves a lot, in either direction` },
        ]} />
        <div>
          <Cap aside={<span className="flex gap-x-3"><Key color={COLORS.strategy}>beta</Key><Key color={COLORS.strategy} dashed>with big moves</Key></span>}>Each day with a closed trade: account (up) against {code} (right)</Cap>
          <DotChart label="Daily result of the account against the market" dots={dots} x={[-xm, xm]} y={[-ym, ym]} xt={ticks(-xm, xm, plainPc, 6)} yt={ticks(-ym, ym, plainPc)} height={290}
            lines={[{ at: (v) => x.reg.b[0] + x.reg.b[1] * v }, { at: (v) => x.curve.b[0] + x.curve.b[1] * v + x.curve.b[2] * v * v, dashed: true }]}
            tip={(i) => <>{day(d.dates[i])}<br />Account <span className={tone(d.r[i])}>{pc(d.r[i], 2)}</span><br />{code} {pc(d.m[i], 2)}</>} />
        </div>
      </div>
    </Panel>
  )
}

function LuckPanel({ bt, log, d, x, jq }: Part) {
  const { set, info, catalog } = useApp()
  const state = usePost<Luck>('/api/luck', { s: set.s, per: set.per }), l = state.status === 'done' ? state.data : null
  const n = x.sharpes.length, at = (q: number) => x.sharpes[Math.floor(q * n)], ci = bt.metrics.full!.sharpe_ci95, zero = x.sharpes.filter((v) => v <= 0).length / n, own = x.p.sharpe
  const lo = Math.min(-0.5, x.sharpes[0], own), hi = Math.max(0.5, x.sharpes[n - 1], own)
  return (
    <Panel title="Luck" subtitle="Could a coin flip have done this? The more ideas were tried, the better the best one looks by luck alone.">
      <div className="mb-4"><RobustNote /></div>
      <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <List className="sm:grid-cols-2 lg:grid-cols-1" items={[
          { label: 'T-stat, days', value: num(x.p.t), hint: 'How many standard errors the average day is above zero. Above 2 is unlikely to be chance' },
          { label: 'T-stat, trades', value: num(x.tradeT) },
          { label: 'Chance with a coin flip', value: pc(x.pv, 2), hint: 'How often a strategy without an edge gets a T-stat for days this far from zero (two-sided)' },
          { label: 'Sharpe', value: num(own) },
          { label: 'Sharpe, 95% range', value: ci ? `${num(ci[0])} to ${num(ci[1])}` : '—', hint: 'From the formula, as if days were unrelated' },
          { label: 'The same, rebuilt histories', value: `${num(at(0.025))} to ${num(at(0.975))}` },
          { label: 'Histories with a Sharpe of 0 or less', value: zero ? pc(zero, 1) : `none of ${count(n)}` },
          { label: 'Chance that the true Sharpe is above 0', value: pc((jq('Prob. Sharpe Ratio') ?? NaN) / 100, 1), hint: 'Before counting how many ideas were tried' },
          { label: 'Days', value: count(d.dates.length) }, { label: 'Trades', value: count(log.length) },
        ]} />
        <div>
          <Cap>Sharpe of {count(n)} histories rebuilt from random 10-day blocks</Cap>
          <Histogram values={x.sharpes} lo={lo} hi={hi} bins={44} format={plain} what="histories" bad={(v) => v <= 0} marks={[{ x: own, label: `real ${num(own)}` }]} />
        </div>
        <div className="lg:col-span-2 xl:col-span-1">
          <Cap>Chance that the edge is real if this was the best of</Cap>
          <Tries tries={x.tries} tried={info.tried} many={catalog.strategies.length} />
          <div className="mt-4">
            <AsyncNotice state={state} what="the luck check" errorTitle="The luck check could not be run" />
            {l && (l.this ? (
              <List items={[
                { label: `Against the ${l.tried} strategies here`, value: pc(l.this.dsr, 1), hint: 'The engine’s deflated Sharpe ratio: the chance that the true Sharpe is above what the best of all strategies in this dashboard would show by luck, on the same days with 1 micro' },
                { label: 'Best Sharpe expected from luck', value: num(l.expected_best), hint: 'What the best of these strategies would show if none of them had an edge' },
                { label: 'This one, 1 micro', value: num(l.this.sharpe) },
              ]} />
            ) : <p className="text-xs text-neutral-400">Fewer than 30 trades in this period, too few to compare with the other strategies.</p>)}
          </div>
        </div>
      </div>
    </Panel>
  )
}
function Tries({ tries, tried, many }: { tries: DayStats['tries']; tried: number; many: number }) {
  return (
    <div className="text-xs tabular-nums">
      {tries.map(([n, v]) => (
        <div key={n} className="grid grid-cols-[7.5rem_1fr_3.5rem] items-center gap-2 py-1" title={n === tried ? 'The number of tested variants in the strategy’s own notes' : n === many ? 'The number of strategies in this dashboard' : undefined}>
          <span className={n === tried ? 'text-neutral-100' : 'text-neutral-400'}>{n === 1 ? '1 idea' : `${count(n)} ideas`}{n === tried ? ' (noted)' : ''}</span>
          <span className="relative h-2.5 bg-neutral-800"><span className="absolute inset-y-0 left-0 bg-neutral-400" style={{ width: `${(v ?? 0) * 100}%` }} /><span className="absolute -inset-y-0.5 left-[95%] w-px bg-neutral-200" /></span>
          <span className="text-right text-neutral-100">{pc(v, 1)}</span>
        </div>
      ))}
      <p className="mt-1 text-[11px] text-neutral-400">Line: 95%.{tried ? '' : ' How many variants were tried is not in this strategy’s notes.'}</p>
    </div>
  )
}

function Shape({ log, d, x, jq }: Part) {
  const best = useMemo(() => log.map((t) => t.pnl).sort((a, b) => b - a), [log]), net = best.reduce((a, b) => a + b, 0)
  const left = useMemo(() => {
    const out = [{ k: 0, v: net }]
    for (const v of best.slice(0, Math.min(150, Math.ceil(best.length / 3)))) out.push({ k: out.length, v: out.at(-1)!.v - v })
    return out
  }, [best, net])
  const half = left.find((r) => r.v <= net / 2)?.k, gone = left.find((r) => r.v <= 0)?.k
  const results = useMemo(() => d.on.map((i) => d.r[i]), [d]), a = Math.max(0.0005, x.sd * 4.5)
  return (
    <Panel title="Shape" subtitle={net > 0 && half ? `The best ${count(half)} of ${count(log.length)} trades make half the profit.${gone ? ` Without the best ${count(gone)} there is no profit left.` : ''}` : 'How the days and trades are spread.'}>
      <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <List className="sm:grid-cols-2 lg:grid-cols-1" items={[
          { label: 'Best day', value: pc((jq('Best Day') ?? NaN) / 100, 2), className: 'text-emerald-300' }, { label: 'Worst day', value: pc((jq('Worst Day') ?? NaN) / 100, 2), className: 'text-red-300' },
          { label: '1 day in 20 is worse than', value: pc(x.day20, 2), hint: 'Value at risk 95%, from the real days, days without a trade included' }, { label: 'Average of the worst 1 in 20', value: pc(x.day20avg, 2), hint: 'Expected shortfall 95%' },
          { label: '1 day in 100 is worse than', value: pc(x.day100, 2), hint: 'Value at risk 99%' }, { label: 'Average of the worst 1 in 100', value: pc(x.day100avg, 2), hint: 'Expected shortfall 99%' },
          { label: 'Big wins ÷ big losses', value: x.tail === null ? 'too few losing days' : num(x.tail), hint: 'The 1 in 20 best day against the 1 in 20 worst day' },
          { label: 'Skew', value: num(jq('Skew')), hint: 'Above 0: surprises are more often wins' }, { label: 'Kurtosis', value: num(jq('Kurtosis'), 1), hint: '0 is a normal curve; higher means more extreme days' },
          { label: 'Omega', value: num(jq('Omega')), hint: 'All gains divided by all losses, by day' }, { label: 'One day to the next', value: num(x.link), hint: 'Correlation of a day’s result with the next day’s' },
          { label: 'Longest streaks, trades', value: `${x.won} won, ${x.lost} lost` }, { label: 'Longest streaks, days', value: `${jq('Max Consecutive Wins') ?? '—'} won, ${jq('Max Consecutive Losses') ?? '—'} lost` },
        ]} />
        <div>
          <Cap aside={<Key color={COLORS.strategy} dashed>normal curve</Key>}>Days with a closed trade</Cap>
          <Histogram values={results} lo={-a} hi={a} bins={50} split format={plainPc} what="days" curve={(v) => Math.exp(-(((v - x.mu) / x.sd) ** 2) / 2) / x.sd / Math.sqrt(2 * Math.PI)} height={270} />
        </div>
        <div className="lg:col-span-2 xl:col-span-1">
          <Cap>Profit left without the best trades</Cap>
          <LineChart responsive width="100%" height={270} data={left} margin={CHART_MARGIN}>
            <CartesianGrid stroke={COLORS.grid} vertical={false} />
            <XAxis dataKey="k" type="number" domain={[0, 'dataMax']} tick={AXIS_TICK} stroke={COLORS.axis} tickLine={false} tickFormatter={(v: number) => (v ? `best ${v}` : 'all')} minTickGap={24} />
            {valueAxis(shortMoney, { ...niceAxis([0, ...left.map((r) => r.v)]), width: 56 })}
            {tooltip((v) => usd(v as number), (k) => (k ? `Without the best ${String(k)} (${pc(Number(k) / log.length, 1)} of trades)` : 'All trades'))}
            <Line dataKey="v" name="Profit" stroke={COLORS.strategy} strokeWidth={1.75} dot={false} isAnimationActive={false} />
          </LineChart>
        </div>
      </div>
    </Panel>
  )
}

function Stability({ bt, log, x, code }: Part) {
  const years = bt.calendar.annual, good = years.filter((y) => y.strategy > 0).length, both = years.some((y) => y.strategy < 0), top = Math.max(0.001, ...years.map((y) => Math.abs(y.strategy)))
  return (
    <Panel title="Stability" subtitle={`${good} of ${years.length} calendar ${years.length === 1 ? 'year' : 'years'} made money. The bars show the return of the account; rolling Sharpe and beta are on the Performance page.`}>
      <div className="overflow-x-auto">
        <table className="w-full text-xs tabular-nums">
          <thead><tr>{['Year', 'Trades', 'Result', 'Return', '', code, 'T-stat'].map((h, i) => <th key={i} className={TH + (i ? 'text-right' : 'text-left')}>{h}</th>)}</tr></thead>
          <tbody>
            {years.map((y) => {
              const t = log.filter((q) => q.xd.startsWith(String(y.year)))
              return (
                <tr key={y.year} className="border-t border-neutral-800">
                  <td className={TD + 'text-neutral-300'}>{y.year}{y.partial && <span className="text-neutral-400"> part</span>}</td>
                  <td className={TD + 'text-right'}>{count(t.length)}</td>
                  <td className={TD + 'text-right ' + tone(y.strategy)}>{usd(t.reduce((s, q) => s + q.pnl, 0), true)}</td>
                  <td className={TD + 'text-right ' + tone(y.strategy)}>{pc(y.strategy, 1)}</td>
                  <td className="w-[45%] px-2"><YearBar v={y.strategy / top} both={both} /></td>
                  <td className={TD + 'text-right text-neutral-300'}>{pc(y.benchmark, 1)}</td>
                  <td className={TD + 'text-right'}>{num(x.years.find((q) => q.y === String(y.year))?.t, 1)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}
/** Losses go left and gains right of a middle line; without a losing year the bars start at the left. */
const YearBar = ({ v, both }: { v: number; both: boolean }) => (
  <span className="relative block h-2.5"><span className={'absolute inset-y-0 w-px bg-neutral-600 ' + (both ? 'left-1/2' : 'left-0')} />
    <span className="absolute inset-y-0" style={{ background: v < 0 ? COLORS.down : COLORS.up, width: `${Math.abs(v) * (both ? 50 : 100)}%`, ...(v < 0 ? { right: '50%' } : { left: both ? '50%' : 0 }) }} /></span>
)

function Drawdowns({ bt, d, x, jq }: Part) {
  const n = x.falls.length, bad = x.falls[Math.floor(n * 0.95)], own = -x.p.dd, hi = Math.max(x.falls[n - 1], own) * 1.02, date = (i: number) => d.dates[i]
  const between = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5), len = (v: number) => `${count(v)} ${v === 1 ? 'day' : 'days'}`
  return (
    <Panel title="Drawdowns" subtitle={own > 0.9995 ? 'The account was lost, so there is no deeper fall to plan for.' : `Rebuilt from random 10-day blocks, 1 history in 20 falls more than ${pc(bad, 1)}. ${bad > own ? `Plan for that, not for the ${pc(own, 1)} that happened` : `What really happened was worse: ${pc(own, 1)}`}.`}>
      <div className="grid gap-6 xl:grid-cols-2">
        <div>
          <Cap>The worst five, in calendar days</Cap>
          <div className="overflow-x-auto">
            <table className="w-full text-xs tabular-nums">
              <thead><tr>{['Fell from', 'Lowest on', 'Depth', 'To the bottom', 'To recover'].map((h, i) => <th key={h} className={TH + (i > 1 ? 'text-right' : 'text-left')}>{h}</th>)}</tr></thead>
              <tbody>{x.drops.map((q) => (
                <tr key={q.from} className="border-t border-neutral-800">
                  <td className={TD}>{day(date(q.from))}</td><td className={TD}>{day(date(q.low))}</td><td className={TD + 'text-right text-red-300'}>{pc(q.dd, 1)}</td>
                  <td className={TD + 'text-right'}>{len(between(date(q.from), date(q.low)))}</td><td className={TD + 'text-right'}>{q.to < 0 ? (bt.ruined ? 'never' : 'not yet') : len(between(date(q.low), date(q.to)))}</td>
                </tr>
              ))}</tbody>
            </table>
            {!x.drops.length && <p className="py-2 text-xs text-neutral-400">The account was never below its best day.</p>}
          </div>
          <List className="mt-3 sm:grid-cols-2" items={[
            { label: 'Ulcer index', value: pc(jq('Ulcer Index'), 2), hint: 'Typical depth below the best point, with deep falls counting more' }, { label: 'Days below the best point', value: pc(x.under) },
            { label: 'Average drawdown', value: pc((jq('Avg Drawdown') ?? NaN) / 100, 1) }, { label: 'Longest drawdown', value: jq('Max DD Duration') === null ? '—' : len(jq('Max DD Duration')!) },
            { label: 'Total return ÷ deepest', value: num(own ? bt.metrics.full!.total_return / own : null, 1) }, { label: '1 history in 100 falls more than', value: pc(x.falls[Math.floor(n * 0.99)], 1) },
          ]} />
        </div>
        <div>
          <Cap aside={<Key color={COLORS.down} glyph="▮">worst 1 in 20</Key>}>Deepest drawdown of {count(n)} reshuffled histories</Cap>
          <Histogram values={x.falls} lo={0} hi={hi} bins={50} format={plainPc} what="histories" bad={(v) => v > bad} marks={[{ x: own, label: `real ${pc(own, 1)}` }]} height={250} />
        </div>
      </div>
    </Panel>
  )
}

function EveryFigure({ metrics, years, code }: { metrics: Metric[]; years: number; code: string }) {
  return (
    <Panel title="Every figure" subtitle="Worked out by jquantstats from the daily results. Point at an underlined name for what it means.">
      <div className="gap-8 lg:columns-2 2xl:columns-3">
        {metricGroups(metrics, years).map(([title, rows]) => (
          <table key={title} className="mb-6 w-full break-inside-avoid text-xs tabular-nums">
            <thead><tr><th className="py-1 text-left font-semibold text-neutral-200">{title}</th><th className={TH + 'w-24 text-right'}>Strategy</th><th className={TH + 'w-24 text-right'}>{code}</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.name} className="border-t border-neutral-800" title={r.hint}>
                <td className="py-1 text-neutral-400"><span className={r.hint ? 'cursor-help underline decoration-neutral-600 decoration-dotted underline-offset-4' : ''}>{r.label}</span></td>
                <td className={TD + 'text-right text-neutral-100'}>{r.strategy}</td><td className={TD + 'text-right text-neutral-300'}>{r.nq}</td>
              </tr>
            ))}</tbody>
          </table>
        ))}
      </div>
    </Panel>
  )
}

export default function Statistics() {
  const { set, info, catalog } = useApp()
  const state = useBacktest(), quant = usePost<Quant>('/api/quant', accountQuery(set))
  const bt = state.status === 'done' ? state.data : null
  const base = useMemo(() => {
    if (!bt) return null
    const log = logTrades(bt.log, info.unit.up, info.facts)
    return { bt, log, d: days(bt, log) }
    // The log belongs to the backtest, not to the strategy that is being loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bt])
  const stats = useAsync(base && !state.busy ? `stats|${JSON.stringify(accountQuery(set))}` : null, async () => ({ ...base!, x: await dayStats(set, base!.d, base!.log, info.tried, catalog.strategies.length) }))
  const failed = [state, stats, quant].find((s) => s.status === 'error')
  if (failed) return <div className="p-4"><AsyncNotice state={failed} what="" errorTitle="The statistics could not be worked out" /></div>
  if (stats.status !== 'done' || quant.status !== 'done') return <div className="p-4"><AsyncNotice state={{ status: 'loading' }} what="the statistics" errorTitle="" /></div>
  const find = new Map(quant.data.metrics.map((m) => [m.Metric, m.Strategy])), code = info.inst.code
  const part: Part = { ...stats.data, jq: (name) => find.get(name) ?? null, code }
  const S = part.d.dates, years = (Date.parse(S.at(-1)!) - Date.parse(S[0])) / 31557600000
  return (
    <div className={'space-y-4 p-4 transition-opacity ' + (state.busy || stats.busy || quant.busy ? 'opacity-50' : '')}>
      {part.bt.ruined && <p role="alert" className="text-sm text-red-300">The account was lost on {day(part.bt.ruin_date!)}. The figures stop there.</p>}
      <AgainstMarket {...part} />
      <AlphaBeta {...part} />
      <LuckPanel {...part} />
      <Shape {...part} />
      <Stability {...part} />
      <Drawdowns {...part} />
      <EveryFigure metrics={quant.data.metrics} years={years} code={code} />
    </div>
  )
}
