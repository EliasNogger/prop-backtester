// What single trades look like, when they work, and the list of all of them. The $100,000 account, no prop rules.
import { useMemo, useState } from 'react'
import { useAsync } from '../api'
import { accountQuery, day, pc, sizeName, tone, useApp, type Backtest } from '../app'
import { TradesTable } from '../components/TradesTable'
import { niceAxis, shortMoney } from '../components/chart'
import { AsyncNotice, Key, Panel, Segmented } from '../components/ui'
import { useBacktest } from '../hooks'
import { buckets, entryCuts, marketBefore, type Bucket } from '../stat-calc'
import { slotWidth, splits, timeSlots } from '../stat-groups'
import { avg, clock, count, logTrades, middle, num, plain, reach, span, sum, ticks, totals, usd, type LogTrade } from '../stat-log'
import { Cap, DotChart, Histogram, List, TD, TH } from '../stat-parts'
import { COLORS } from '../theme'

const WON = <span className="flex gap-x-3"><Key color={COLORS.up} glyph="●">won</Key><Key color={COLORS.down} glyph="●">lost</Key></span>
const about = (t: LogTrade) => <>Trade {t.n}, {day(t.d)}<br />{t.s > 0 ? 'Long' : 'Short'} {t.et} to {t.xt}, <span className={tone(t.pnl)}>{usd(t.pnl, true)}</span></>

function useOpen() {
  const { go } = useApp()
  return (n: number) => { sessionStorage.setItem('sim-trade', String(n)); go('chart') }
}

function Summary({ log, a }: { log: LogTrade[]; a: Backtest['account'] }) {
  const { info } = useApp(), f = info.facts, open = useOpen()
  const W = log.filter((t) => t.pnl > 0), Z = log.filter((t) => t.pnl <= 0)
  // As in design/quant.js: what winners kept of their best open profit, and the losers that were first 0.25% ahead.
  const kept = f.hasMfe && W.length ? sum(W.map((t) => t.pnl)) / sum(W.map((t) => t.best ?? 0)) : null
  const ratio = f.hasMfe && f.hasMae ? sum(log.map((t) => (t.best ?? 0) / (t.q * t.ep))) / -sum(log.map((t) => (t.worst ?? 0) / (t.q * t.ep))) : null
  const gave = f.hasMfe && Z.length ? Z.filter((t) => (t.best ?? 0) / (t.q * t.ep * info.unit.up) >= 0.0025).length / Z.length : null
  const absent = 'not in the log', both = f.hasMfe && f.hasMae
  const xs = log.map((t) => (both ? -t.worst! : t.held / 60)), ys = log.map((t) => (both ? t.best! : t.pnl)), xm = Math.max(1, reach(xs)), ym = Math.max(1, reach(ys)), low = both ? 0 : Math.min(...ys)
  const byN = useMemo(() => new Map(log.map((t) => [t.n, t])), [log])
  const dots = useMemo(() => log.map((t, i) => ({ x: xs[i], y: ys[i], tone: t.pnl > 0 ? 'up' as const : 'down' as const, id: t.n })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [log])
  return (
    <Panel title="Wins and losses" subtitle="After all costs, at the chosen size. The best and worst open results are before costs.">
      <div className="grid gap-6 lg:grid-cols-[minmax(20rem,2fr)_3fr]">
        <List className="sm:grid-cols-2 lg:grid-cols-1" items={[
          { label: 'Trades', value: count(log.length) }, { label: 'Won', value: pc(a.won, 1) }, { label: 'Average trade', value: usd(a.avg, true), className: tone(a.avg) },
          { label: 'Average win', value: usd(a.avg_win), className: 'text-emerald-300' }, { label: 'Average loss', value: usd(a.avg_loss), className: 'text-red-300' }, { label: 'Average win ÷ loss', value: num(a.avg_win !== null && a.avg_loss ? a.avg_win / -a.avg_loss : null) },
          { label: a.best_trade > 0 ? 'Largest win' : 'Best trade', value: usd(a.best_trade), className: tone(a.best_trade) }, { label: a.worst_trade < 0 ? 'Largest loss' : 'Worst trade', value: usd(a.worst_trade), className: tone(a.worst_trade) }, { label: 'Profit factor', value: num(a.pf) },
          { label: 'Average best open profit', value: f.hasMfe ? usd(avg(log.map((t) => t.best!))) : absent }, { label: 'Average worst open loss', value: f.hasMae ? usd(avg(log.map((t) => t.worst!))) : absent },
          { label: 'Open profit ÷ open loss', value: ratio === null ? absent : num(ratio), hint: 'Average best open profit divided by average worst open loss, both as a share of the price. Above 1 is good' },
          { label: 'Kept of the best profit', value: f.hasMfe ? pc(kept) : absent, hint: 'Winners: the profit taken as a share of the best open profit' },
          { label: 'Losers once 0.25% ahead', value: f.hasMfe ? pc(gave) : absent, hint: 'Losing trades that had first been 0.25% of the price in profit' },
        ]} />
        <div>
          <Cap aside={WON}>{both ? 'Best open profit (up) against worst open loss (right)' : 'Result (up) against hours held (right). The log has no best and worst open results'}. Click a trade to open it</Cap>
          <DotChart label={both ? 'Best open profit against worst open loss' : 'Result against hours held'} dots={dots} height={330} x={[0, xm]} y={[low, ym]} xt={ticks(0, xm, both ? (v) => shortMoney(-v) : (v) => `${plain(v)} h`, 6)} yt={ticks(low, ym, shortMoney)} onPick={open}
            tip={(n) => { const t = byN.get(n)!; return <>{about(t)}{both && <><br />best {usd(t.best)}, worst {usd(t.worst)}</>}</> }} />
        </div>
      </div>
    </Panel>
  )
}

function Closing({ log }: { log: LogTrade[] }) {
  const reasons = [...new Set(log.map((t) => t.why))].map((why) => ({ why, list: log.filter((t) => t.why === why) })).sort((a, b) => b.list.length - a.list.length)
  const W = log.filter((t) => t.pnl > 0), Z = log.filter((t) => t.pnl <= 0), hold = (l: LogTrade[]) => l.map((t) => t.held), h = hold(log)
  const pnl = useMemo(() => log.map((t) => t.pnl), [log]), wide = Math.max(1, reach(pnl.map(Math.abs), 0.99))
  const nights = log.some((t) => t.xd > t.d), top = Math.max(1, reach(h, 0.99)), inDays = nights && top > 2880
  const held = useMemo(() => log.map((t) => t.held / (inDays ? 1440 : 60)), [log, inDays])
  // Logs on half-hour bars only have a few lengths: one bar for each.
  const each = [...new Set(h)].sort((a, b) => a - b), gap = Math.max(top / 40, Math.min(top, ...each.slice(1).map((v, i) => v - each[i]))), bins = Math.max(1, Math.ceil(top / gap + 0.01)), end = (bins * gap) / (inDays ? 1440 : 60)
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Panel title="How trades end">
        <Cap>Result of a trade{pnl.some((v) => Math.abs(v) > wide) ? '. The outer bars hold everything beyond them' : ''}</Cap>
        <Histogram values={pnl} lo={-wide} hi={wide} bins={60} split format={shortMoney} what="trades" height={220} />
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-xs tabular-nums">
            <thead><tr>{['Closed by', 'Trades', 'Share', 'Won', 'Average', 'Total', 'Median time'].map((t, i) => <th key={t} className={TH + (i ? 'text-right' : 'text-left')}>{t}</th>)}</tr></thead>
            <tbody>{reasons.map(({ why, list }) => {
              const s = totals(list.map((t) => t.pnl))
              return (
                <tr key={why} className="border-t border-neutral-800">
                  <td className={TD}>{why}</td><td className={TD + 'text-right'}>{count(s.n)}</td><td className={TD + 'text-right'}>{pc(s.n / log.length)}</td><td className={TD + 'text-right'}>{pc(s.won)}</td>
                  <td className={TD + 'text-right ' + tone(s.mean)}>{usd(s.mean, true)}</td><td className={TD + 'text-right ' + tone(s.net)}>{usd(s.net, true)}</td><td className={TD + 'text-right'}>{span(middle(hold(list)))}</td>
                </tr>
              )
            })}</tbody>
          </table>
        </div>
      </Panel>
      <Panel title="Time held">
        <Cap>{inDays ? 'Days' : 'Hours'} from entry to exit</Cap>
        <Histogram values={held} lo={0} hi={end} bins={bins} format={plain} what="trades" height={220} />
        <table className="mt-4 w-full text-xs tabular-nums">
          <thead><tr>{['', 'Average', 'Median', 'Shortest', 'Longest'].map((t, i) => <th key={i} className={TH + 'text-right'}>{t}</th>)}</tr></thead>
          <tbody>{([['All trades', log], ['Won', W], ['Lost', Z]] as const).map(([name, l]) => (
            <tr key={name} className="border-t border-neutral-800"><td className={TD}>{name}</td>{[avg(hold(l)), middle(hold(l)), l.length ? Math.min(...hold(l)) : null, l.length ? Math.max(...hold(l)) : null].map((v, i) => <td key={i} className={TD + 'text-right'}>{span(v)}</td>)}</tr>
          ))}</tbody>
        </table>
      </Panel>
    </div>
  )
}

const WIDTHS = [{ value: '0', label: 'Auto' }, { value: '1', label: 'Exact' }, { value: '5', label: '5 min' }, { value: '15', label: '15 min' }, { value: '30', label: '30 min' }, { value: '60', label: '1 hour' }] as const
function EntryTime({ log }: { log: LogTrade[] }) {
  const open = useOpen(), [width, setWidth] = useState<(typeof WIDTHS)[number]['value']>('0')
  const slots = useMemo(() => timeSlots(log, Number(width) || slotWidth(log)).map((s) => ({ ...s, ...totals(s.list.map((t) => t.pnl)) })), [log, width])
  const byN = useMemo(() => new Map(log.map((t) => [t.n, t])), [log]), top = Math.max(1, ...slots.map((s) => Math.abs(s.net)))
  const at = [...new Set(log.map((t) => t.at))].sort((a, b) => a - b), gap = Math.min(30, ...at.slice(1).map((v, i) => v - at[i])), ym = Math.max(1, reach(log.map((t) => Math.abs(t.pnl)), 0.995))
  // Few entry times would hide the dots behind each other, so those are spread sideways within their own time.
  const spread = at.length === 1 ? 2 : at.length <= 30 ? gap * 0.6 : 0, x0 = at[0] - Math.max(5, spread), x1 = at.at(-1)! + Math.max(5, spread), step = [5, 10, 15, 30, 60, 120, 240].find((s) => (x1 - x0) / s <= 9) ?? 240
  const dots = useMemo(() => log.map((t) => ({ x: t.at + spread * (((t.n * 0.618034) % 1) - 0.5), y: t.pnl, tone: t.pnl > 0 ? 'up' as const : 'down' as const, id: t.n })), [log, spread])
  const xt = Array.from({ length: Math.floor(x1 / step) - Math.ceil(x0 / step) + 1 }, (_, i) => (Math.ceil(x0 / step) + i) * step).map((v) => ({ v, label: clock(v) }))
  return (
    <Panel title="Entry time" subtitle="New York time." actions={<Segmented label="Length of a block" value={width} options={WIDTHS} onChange={setWidth} />}>
      <div className="grid gap-6 xl:grid-cols-2">
        <div>
          <Cap aside={WON}>Result of every trade by the minute it was opened{spread ? '. Trades of one minute are spread sideways' : ''}</Cap>
          <DotChart label="Result by entry time" dots={dots} height={330} x={[x0, x1]} y={[-ym, ym]} xt={xt.length ? xt : [{ v: at[0], label: clock(at[0]) }]} yt={ticks(-ym, ym, shortMoney, 6)} onPick={open} tip={(n) => about(byN.get(n)!)} />
        </div>
        <div className="max-h-[22rem] overflow-auto">
          <table className="w-full text-xs tabular-nums">
            <thead className="sticky top-0 z-10 bg-neutral-900"><tr>{['Opened', 'Trades', 'Won', 'Average', 'Profit factor', 'Total', ''].map((t, i) => <th key={i} className={TH + (i ? 'text-right' : 'text-left')}>{t}</th>)}</tr></thead>
            <tbody>{slots.map((s) => (
              <tr key={s.at} className="border-t border-neutral-800">
                <td className={TD + 'text-neutral-100'}>{s.name}</td><td className={TD + 'text-right'}>{count(s.n)}</td><td className={TD + 'text-right'}>{pc(s.won)}</td><td className={TD + 'text-right ' + tone(s.mean)}>{usd(s.mean, true)}</td><td className={TD + 'text-right'}>{num(s.pf)}</td><td className={TD + 'text-right ' + tone(s.net)}>{usd(s.net, true)}</td>
                <td className="w-1/5 px-2"><span className="block h-2.5" style={{ width: `${(Math.abs(s.net) / top) * 100}%`, background: s.net < 0 ? 'var(--down)' : 'var(--up)' }} /></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    </Panel>
  )
}

function Edge({ log, settings }: { log: LogTrade[]; settings: string }) {
  const { set, info } = useApp()
  const state = useAsync(`edge|${settings}`, async () => {
    const list = splits(log, info.facts.hasStop, await marketBefore(set), info.inst.code, await entryCuts(set))
    return { log, list, b: await buckets(set, log.map((t) => t.pnl), list.map((s) => s.group)) }
  })
  if (state.status !== 'done') return <Panel title="Edge by group"><AsyncNotice state={state} what="the groups" errorTitle="The groups could not be worked out" /></Panel>
  const { list, b } = state.data, known = b.flat().filter((x): x is NonNullable<Bucket> => !!x && x.n >= 10), clear = known.filter((x) => x.lo > 0).length
  return (
    <Panel title="Edge by group" subtitle={`Average trade with its 95% range. Coloured when the whole range is on one side of zero: ${clear} of ${known.length} groups are clearly above it. With this many groups some look good or bad by chance, so do not filter on a single row.`}>
      <div className={'gap-8 transition-opacity xl:columns-2 ' + (state.busy ? 'opacity-50' : '')}>
        {list.map((s, k) => {
          // Each table has its own scale; ranges of groups with under 10 trades may run off its ends.
          const all = b[k].filter((x) => x !== null), sure = all.filter((x) => x.n >= 10), m = niceAxis([0, ...all.map((x) => Math.abs(x.m)), ...sure.flatMap((x) => [Math.abs(x.lo), Math.abs(x.hi)])], 2).domain[1]
          const X = (v: number) => `${50 + (Math.max(-m, Math.min(m, v)) / m) * 50}%`
          return <table key={s.title} className="mb-5 w-full table-fixed break-inside-avoid text-xs tabular-nums">
            <thead><tr>
              <th className="w-[30%] py-1 text-left font-semibold text-neutral-200" title={s.note}><span className={s.note ? 'cursor-help underline decoration-neutral-600 decoration-dotted underline-offset-4' : ''}>{s.title}</span></th>
              {[['Trades', 'w-[11%]'], ['Won', 'w-[9%]'], ['Average', 'w-[13%]']].map(([t, w]) => <th key={t} className={`py-1 text-right font-normal text-neutral-400 ${w}`}>{t}</th>)}
              <th className="px-3 text-center font-normal text-neutral-400"><span className="flex justify-between"><span>{usd(-m)}</span><span>{usd(m)}</span></span></th>
              <th className="w-[9%] py-1 text-right font-normal text-neutral-400" title="Average divided by its standard error. Above 2 is unlikely to be chance">T</th>
            </tr></thead>
            <tbody>{s.names.map((name, g) => {
              const x = b[k][g]
              if (!x) return null
              const color = x.n < 2 ? COLORS.hist : x.lo > 0 ? COLORS.up : x.hi < 0 ? COLORS.down : COLORS.hist, won = state.data.log.filter((t, i) => s.group[i] === g && t.pnl > 0).length / x.n
              return (
                <tr key={name} className="border-t border-neutral-800" title={x.n > 1 ? `${name}: ${usd(x.lo)} to ${usd(x.hi)}` : undefined}>
                  <td className="truncate py-1 text-neutral-300">{name}</td><td className="text-right">{count(x.n)}</td><td className="text-right">{pc(won)}</td><td className={'text-right ' + tone(x.m)}>{usd(x.m, true)}</td>
                  <td className="px-3"><span className="relative block h-3"><span className="absolute inset-y-0 left-1/2 w-px bg-neutral-600" />
                    {x.n > 1 && <span className="absolute top-1/2 h-0.5 -translate-y-1/2" style={{ left: X(x.lo), right: `calc(100% - ${X(x.hi)})`, background: color }} />}
                    <span className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: X(x.m), background: color }} /></span></td>
                  <td className="text-right">{x.n > 1 ? num(x.t, 1) : '—'}</td>
                </tr>
              )
            })}</tbody>
          </table>
        })}
      </div>
    </Panel>
  )
}

export default function Trades() {
  const { set, info } = useApp()
  const state = useBacktest(), bt = state.status === 'done' ? state.data : null
  const got = useMemo(() => bt && { log: logTrades(bt.log, info.unit.up, info.facts), settings: JSON.stringify(accountQuery(set)) },
    // The log belongs to the backtest, not to the strategy that is being loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bt])
  if (!bt || !got) return <div className="p-4"><AsyncNotice state={state} what="the backtest" errorTitle="This backtest could not be run" /></div>
  const a = bt.account
  return (
    <div className={'space-y-4 p-4 transition-opacity ' + (state.busy ? 'opacity-50' : '')}>
      {a.broke && <p role="alert" className="text-sm text-red-300">The account was lost on {day(a.broke)}. The trades stop there.</p>}
      {a.skipped > 0 && <p className="text-xs text-neutral-300">{count(a.skipped)} trades did not fit the account at {set.risk !== '0' ? `${set.risk}% risk` : sizeName(set.sz, info.inst.micro, info.inst.code)} and are left out.</p>}
      <Summary log={got.log} a={a} />
      <Closing log={got.log} />
      <EntryTime log={got.log} />
      <Edge log={got.log} settings={got.settings} />
      <TradesTable key={got.settings} trades={got.log} />
    </div>
  )
}
