// Results on days that came after all rules were fixed, next to what is usual for each strategy. Read only: they come from design/forward/data.js.
import { LAST_MONTH } from '../last-day'
import { useMemo, useState } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, Tooltip, XAxis } from 'recharts'
import { day, pc, sizeName, tone, usd, useApp } from '../app'
import { once, useAsync } from '../api'
import { loadCalc } from '../calc'
import { oldFile, useCompare, type Compare, type Row } from '../all-data'
import { CELL, HEAD, LINK, TABLE } from '../all-parts'
import { valueAxis } from '../components/chart'
import { AsyncNotice, Panel, Stat } from '../components/ui'
import { status, useStopRules, type StopRule, type StopStatus } from '../stop-rules'
import { AXIS_TICK, CHART_MARGIN, COLORS } from '../theme'
import { niceTicks } from '../transform'

/** day, side, entry date and time, entry price, exit time, exit price, reason, points after costs, share of the size */
type Trade = [string, number, string, string, number, string, number, string, number, number]
type Log = { start: string; updated: string; days: [string, number][]; trades: Record<string, Trade[]>; runs: string[]; out: Record<string, string>; changed: string[]; note: string }
type Old = { bandAt: (r: Row, n: number) => number[]; pairUp: (a: Trade[], b: Trade[]) => Trade[] }
// Columns that only show when the table has room.
const WIDER = 'hidden @xl:table-cell'
const STARS = 'sim-forward-stars', money = (t: Trade) => t[8] * t[9] * 2
const starred = (): string[] => { try { return JSON.parse(localStorage.getItem(STARS) ?? '[]') as string[] } catch { return [] } }

type Point = { i: number; band: number[]; got: number | null; stop: number | null; d?: string; T: Trade[] }
const WIDE = (r: Point) => [r.band[0], r.band[4]], HALF = (r: Point) => [r.band[1], r.band[3]], MIDDLE = (r: Point) => r.band[2]
function Tip({ active, payload }: { active?: boolean; payload?: readonly { payload?: Point }[] }) {
  const p = payload?.[0]?.payload
  if (!active || !p) return null
  return (
    <div className="rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-xs text-neutral-200">
      <p className="text-neutral-50">{p.d ? day(p.d) : p.i ? `Day ${p.i}` : 'Start'}</p>
      {p.got !== null && p.i > 0 && <><p>Result so far {usd(p.got, true)}</p>{p.T.length ? p.T.map((t, i) => <p key={i} className="text-neutral-400">{t[1] > 0 ? 'Long' : 'Short'} {t[3]} to {t[5]}: <span className={tone(money(t))}>{usd(money(t), true)}</span></p>) : <p className="text-neutral-400">No trade</p>}</>}
      <p className="text-neutral-400">Usual range {usd(p.band[0])} to {usd(p.band[4])}</p>
      {p.stop !== null && <p className="text-neutral-400">Stop level {usd(p.stop)}</p>}
    </div>
  )
}

const WORD = { normal: 'Normal', watch: 'Watch', stop: 'Stop' }, LOOK = { normal: 'text-neutral-400', watch: 'rounded-sm border border-neutral-400 px-1 font-semibold text-neutral-50', stop: 'font-semibold text-red-300' }

function StopPanel({ rule, now, days, sz }: { rule: StopRule; now: StopStatus | null; /** null: not in the forward test. */ days: number | null; sz: string }) {
  const { info } = useApp()
  if (rule.stop == null) return <p className="text-neutral-300">{rule.trades} trades from 2023 to {LAST_MONTH}: too few trades for a rule.</p>
  // A risk size has no fixed number of micros, so only 1 MNQ is shown for it.
  const times = sz[0] === 'R' ? 1 : sz[0] === 'N' ? Number(sz.slice(1)) * 10 : Number(sz)
  const sizes = [[1, '1 MNQ'], ...(times > 1 ? [[times, sizeName(sz, info.inst.micro, info.inst.code)]] : [])] as [number, string][]
  const end = rule.stop * 1.15, X = (v: number) => `${Math.min(100, (v / end) * 100)}%`, live = !!days && now
  return (
    <div className="space-y-3">
      <div>
        <p className="mb-1.5 text-neutral-200">{live ? <>Drop now {usd(now.drop)} of {usd(rule.stop)} <span className={'ml-2 ' + LOOK[now.state]}>{WORD[now.state]}</span></> : days === null ? 'Not in the forward test, so there is no drop to show.' : 'No finished day yet, so no drop.'}</p>
        <div role="img" aria-label={`Drop now ${usd(live ? now.drop : 0)}, watch at ${usd(rule.watch)}, stop at ${usd(rule.stop)}, 1 MNQ`} className="relative h-2 bg-neutral-800">
          {live && <span className={'absolute inset-y-0 left-0 ' + (now.state === 'stop' ? 'bg-red-400' : 'bg-neutral-300')} style={{ width: X(now.drop) }} />}
          <span className="absolute -inset-y-1 w-0.5 bg-neutral-400" style={{ left: X(rule.watch!) }} />
          <span className="absolute -inset-y-1 w-0.5 bg-red-400" style={{ left: X(rule.stop) }} />
        </div>
        <div className="relative mt-1 h-4 text-xs text-neutral-400">
          <span className="absolute -translate-x-1/2" style={{ left: X(rule.watch!) }}>watch</span>
          <span className="absolute -translate-x-1/2 text-red-300" style={{ left: X(rule.stop) }}>stop</span>
        </div>
        {live && now.state === 'stop' && now.drop < rule.stop && <p className="text-red-300">The drop reached {usd(now.worst)} on an earlier day. A stop stays, even after a recovery.</p>}
      </div>
      <table className={TABLE} aria-label="Stop levels">
        <thead><tr><th className={HEAD + 'text-left'}>Drop from the best result</th>{sizes.map(([, t]) => <th key={t} className={HEAD + 'text-right'}>{t}</th>)}</tr></thead>
        <tbody>{([['Watch at', rule.watch], ['Stop at', rule.stop], ['Usual worst drop in a year', rule.usual]] as const).map(([k, v]) => (
          <tr key={k}><td className={CELL}>{k}</td>{sizes.map(([x, t]) => <td key={t} className={CELL + 'text-right'}>{usd(-v! * x)}</td>)}</tr>
        ))}</tbody>
      </table>
      <p className="text-neutral-300">Trading days without a new high: {live ? now.since : '—'}. Watch after more than {rule.quiet}.</p>
      <p className="text-neutral-400">A strategy that is still as good as before breaks this rule in about 1 of {Math.round(1 / rule.alarm!)} years. If it had turned into a coin flip, the rule would notice within a year in {pc(rule.caught)} of cases. On a prop plan, the account's own loss limit can end things earlier.</p>
      <p className="text-neutral-400">Levels fixed on {day(rule.made)}.</p>
    </div>
  )
}

function View({ data, log, old }: { data: Compare; log: Log; old: Old }) {
  const { catalog, info, set, change } = useApp()
  const [stars, setStars] = useState(starred)
  const stops = useStopRules(), rules = stops.status === 'done' ? stops.data.rules : undefined
  const star = (id: string) => setStars((s) => { const n = s.includes(id) ? s.filter((x) => x !== id) : [...s, id]; localStorage.setItem(STARS, JSON.stringify(n)); return n })
  const { rows, days, trades } = useMemo(() => {
    const trades = { ...log.trades }, runs = [...log.runs], days = log.days.filter((d) => d[1]).map((d) => d[0]), known = new Set(days)
    // A pair trades what its two parts trade, one position at a time.
    for (const s of catalog.strategies) if (s.pair && s.pair.every((p) => runs.includes(p)) && !runs.includes(s.id)) { runs.push(s.id); trades[s.id] = old.pairUp(trades[s.pair[0]] ?? [], trades[s.pair[1]] ?? []) }
    const rows = runs.flatMap((id) => {
      const r = data.rows.find((x) => x.id === id)
      if (!r) return []
      const T = (trades[id] ?? []).filter((t) => known.has(t[0])), net = T.reduce((a, t) => a + money(t), 0), band = old.bandAt(r, days.length)
      const stop = status(rules?.[id], days.map((d) => T.reduce((a, t) => (t[0] === d ? a + money(t) : a), 0)))
      return [{ id, r, T, net, band, stop, clear: data.ns.find((_, i) => r.band[i][0] > 0) ?? null, at: !days.length ? '' : net < band[0] ? 'Below' : net > band[4] ? 'Above' : 'Inside' }]
    })
    return { rows, days, trades }
  }, [data, log, old, catalog, rules])
  const n = days.length, skipped = log.days.length - n, me = rows.find((r) => r.id === set.s)
  const order = [...rows].sort((a, b) => Number(stars.includes(b.id)) - Number(stars.includes(a.id)) || b.net - a.net || (b.r.q.n?.t ?? 0) - (a.r.q.n?.t ?? 0))
  const under = rows.filter((r) => r.at === 'Below').length, over = rows.filter((r) => r.at === 'Above').length, share = Math.max(1, Math.round(rows.length * 0.05))
  const span = Math.max(21, Math.ceil(n * 1.35))
  const rule = rules?.[set.s]
  const points = useMemo<Point[]>(() => {
    if (!me) return []
    let sum = 0, top = 0
    const all: Point[] = []
    for (let i = 0; i <= span; i++) {
      const T = i && i <= n ? (trades[me.id] ?? []).filter((t) => t[0] === days[i - 1]) : [], seen = i <= n && n > 0
      for (const t of T) sum += money(t)
      top = Math.max(top, sum)
      all.push({ i, band: old.bandAt(me.r, i), got: seen ? sum : null, stop: seen && rule?.stop != null ? top - rule.stop : null, d: i ? days[i - 1] : undefined, T })
    }
    // The stop level is left out when it lies below the chart, so that it never squeezes the scale.
    const low = Math.min(...all.map((p) => Math.min(p.band[0], p.got ?? 0)))
    return all.some((p) => p.stop !== null && p.stop < low) ? all.map((p) => ({ ...p, stop: null })) : all
  }, [me, span, n, days, trades, old, rule])
  const line = points.some((p) => p.stop !== null)
  const ruled = rows.filter((r) => r.stop), stopped = ruled.filter((r) => r.stop!.state === 'stop').length, watched = ruled.filter((r) => r.stop!.state === 'watch').length
  const chance = ruled.reduce((a, r) => a + rules![r.id].alarm!, 0)
  const expected = Math.floor(chance) === Math.ceil(chance) || chance < 1 ? `${Math.round(chance)}` : `${Math.floor(chance)} or ${Math.ceil(chance)}`
  const problem = [skipped ? `${skipped} day${skipped === 1 ? '' : 's'} left out because prices were incomplete.` : '', log.changed.length ? `The rule files changed since the start: ${log.changed.map((f) => f.split('/').at(-1)).join(', ')}.` : ''].filter(Boolean)
  return (
    <div className="grid items-start gap-4 p-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="min-w-0 space-y-4">
        <div className="grid grid-cols-2 gap-x-6 gap-y-3 surface rounded-md border border-neutral-800 p-5 md:grid-cols-4 xl:grid-cols-2 2xl:grid-cols-4">
          {([
            ['Trading days so far', String(n), log.note ? `${log.note}, days that were already known` : n ? `since ${day(log.start)}` : `starts with the session of ${day(log.start)}`],
            ['Until a clear answer', me ? (me.clear ? `${Math.max(0, me.clear - n)} days` : 'over a year') : '—', me ? (me.clear ? `clear after about ${me.clear}` : 'a losing year stays normal') : 'not followed'],
            ['Result, 1 MNQ', me && n ? usd(me.net, true) : '—', me && n ? `usual ${usd(me.band[0])} to ${usd(me.band[4])}` : 'no finished day yet'],
            ['Against its range', me && n ? me.at : '—', n ? `of all: ${under} below, ${over} above` : `${rows.length} strategies followed`],
          ] as const).map(([k, v, s], i) => (
            <Stat key={k} label={k} value={v} sub={s} className={i === 2 && me && n ? tone(me.net) : i === 3 && me?.at === 'Below' ? 'text-red-300' : ''} />
          ))}
          {ruled.length > 0 && <p className="col-span-full border-t border-neutral-800 pt-3 text-neutral-400">Stop rule: <span className={stopped ? 'text-red-300' : 'text-neutral-100'}>{stopped} at stop</span>, <span className="text-neutral-100">{watched} at watch</span>, of {ruled.length} strategies with a rule. Even if all are as good as before, about {expected} stops in a year are expected by chance alone.</p>}
        </div>
        <Panel title={info.name} subtitle={me ? '1 MNQ after costs. Solid line: result. Inner band: half of all cases. Outer band: 9 in 10. Dashed: the middle.' + (line ? ' Red dashes: stop level.' : '') : undefined}>
          {!me ? <p className="text-neutral-300">This strategy is not in the forward test: it {log.out[set.s] ?? 'has no program here that can run on new prices'}.</p> : <>
            <ComposedChart responsive width="100%" height={320} data={points} margin={CHART_MARGIN}>
              <CartesianGrid stroke={COLORS.grid} vertical={false} />
              <XAxis dataKey="i" type="number" domain={[0, span]} ticks={niceTicks(0, span, 5).filter((t) => Number.isInteger(t))} tick={AXIS_TICK} stroke={COLORS.axis} tickLine={false} tickFormatter={(v: number) => (v ? `day ${v}` : 'start')} />
              {valueAxis((v) => usd(v))}
              <Tooltip isAnimationActive={false} content={<Tip />} />
              <ReferenceLine y={0} stroke={COLORS.axis} />
              <Area dataKey={WIDE} stroke="none" fill={COLORS.fan} fillOpacity={0.12} dot={false} activeDot={false} isAnimationActive={false} />
              <Area dataKey={HALF} stroke="none" fill={COLORS.fan} fillOpacity={0.22} dot={false} activeDot={false} isAnimationActive={false} />
              <Line dataKey={MIDDLE} stroke={COLORS.hist} strokeDasharray="4 4" dot={false} activeDot={false} isAnimationActive={false} />
              {line && <Line dataKey="stop" type="stepAfter" stroke={COLORS.down} strokeWidth={1} strokeDasharray="5 4" dot={false} activeDot={false} isAnimationActive={false} />}
              <Line dataKey="got" stroke={COLORS.strategy} strokeWidth={2.25} dot={false} isAnimationActive={false} />
            </ComposedChart>
            <p className="mt-2 text-neutral-400">{me.clear ? `Needs about ${me.clear} trading days before 19 of 20 cases show a profit, even if it is as good as in 2023 to 2026. A loss before that proves little.` : 'Even if this strategy is as good as in 2023 to 2026, a losing year would be normal. Judge it by the range, not by profit or loss.'}</p>
          </>}
        </Panel>
        <Panel title="When to stop" subtitle={info.name}>
          {rules ? (rule ? <StopPanel rule={rule} now={me?.stop ?? status(rule, [])} days={me ? n : null} sz={set.sz} /> : <p className="text-neutral-300">No stop rule has been fixed for this strategy.</p>) : <AsyncNotice state={stops} what="the stop rules" errorTitle="The stop rules could not be loaded" />}
        </Panel>
        <div className="space-y-1 text-neutral-400">
          <p>Rules are locked as of {day(log.start)}. Every evening after the close the new prices are saved and all strategies run on them. {n > 0 && `By chance alone, expect about ${share} strategies on each side of the range. Strategies that are alike leave it in groups.`}</p>
          <p>Last run {day(log.updated.slice(0, 10))}, {log.updated.slice(11)} New York time.</p>
          {problem.length > 0 && <p role="alert" className="text-neutral-100">{problem.join(' ')}</p>}
        </div>
      </div>
      <div className="max-h-[calc(100vh-5.5rem)] min-h-64 min-w-0 @container surface overflow-auto rounded-md border border-neutral-800">
        <table className={TABLE} aria-label="Forward test, every strategy">
          <thead><tr>
            <th className={HEAD}><span className="sr-only">Follow</span></th><th className={HEAD + 'text-left'}>Strategy</th><th className={HEAD + 'text-left'}>Status</th><th className={HEAD + 'text-right whitespace-nowrap'} title="Drop from the best result so far at which to stop, 1 MNQ">Stops at</th><th className={HEAD + 'text-right ' + WIDER}>Trades</th><th className={HEAD + 'text-right'}>Result, 1 MNQ</th>
            <th className={HEAD + 'text-right ' + WIDER} title={`9 in 10 cases, if the strategy is as good as in 2023 to ${LAST_MONTH}`}>{n ? 'Usual range' : 'Usual range, 21 days'}</th>{n > 0 && <th className={HEAD + 'text-left'}>Range</th>}<th className={HEAD + 'text-right ' + WIDER} title="Trading days until 19 of 20 cases show a profit, if the strategy is as good as before">Clear after</th>
          </tr></thead>
          <tbody>{order.map((o) => {
            const on = o.id === set.s, star_ = stars.includes(o.id), b = n ? o.band : old.bandAt(o.r, 21)
            return (
              <tr key={o.id} aria-current={on || undefined} onClick={() => change({ s: o.id })} className={'cursor-pointer ' + (on ? 'bg-neutral-800' : 'hover:bg-neutral-800/60')}>
                <td className={CELL + 'w-8 text-center'}><button type="button" aria-pressed={star_} aria-label={`Keep ${o.r.name} on top`} title="Keep on top" className={'text-sm leading-none ' + (star_ ? 'text-neutral-50' : 'text-neutral-500 hover:text-neutral-200')} onClick={(e) => { e.stopPropagation(); star(o.id) }}>{star_ ? '★' : '☆'}</button></td>
                <td className={CELL + (on ? 'font-semibold' : '')}><button type="button" className={'text-left ' + LINK} onClick={() => change({ s: o.id })}>{o.r.name}</button></td>
                <td className={CELL}>{n && o.stop ? <span className={LOOK[o.stop.state]}>{WORD[o.stop.state]}</span> : <span className="text-neutral-500">—</span>}</td>
                <td className={CELL + 'text-right whitespace-nowrap'}>{rules?.[o.id]?.stop != null ? usd(-rules[o.id].stop!) : <span className="text-neutral-500" title={rules?.[o.id] ? 'Too few trades for a rule' : undefined}>{rules?.[o.id] ? 'too few trades' : '—'}</span>}</td>
                <td className={CELL + 'text-right ' + WIDER}>{n ? o.T.length : '—'}</td><td className={CELL + 'text-right ' + (n ? tone(o.net) : '')}>{n ? usd(o.net, true) : '—'}</td>
                <td className={CELL + 'text-right whitespace-nowrap text-neutral-400 ' + WIDER}>{usd(b[0])} to {usd(b[4])}</td>
                {n > 0 && <td className={CELL + (o.at === 'Below' ? 'text-red-300' : o.at === 'Above' ? 'text-emerald-300' : 'text-neutral-400')}>{o.at}</td>}
                <td className={CELL + 'text-right whitespace-nowrap ' + WIDER}>{o.clear ? `${o.clear} days` : 'over a year'}</td>
              </tr>
            )
          })}</tbody>
        </table>
      </div>
    </div>
  )
}

export default function Forward() {
  const { set } = useApp()
  const [opened] = useState(() => Date.now())
  const data = useCompare()
  // Read again on every visit, since new days arrive while the dashboard is open.
  const log = useAsync(`forward|${opened}`, () => oldFile<Log>('forward/data.js', 'FORWARD', `forward|${opened}`))
  const old = useAsync('old|forward', async () => {
    const page = await once('old|pages', () => loadCalc({ ...set, keep: '0' }))
    return page.eval('({bandAt,pairUp})') as Old
  })
  const wait = [log, data, old].find((x) => x.status !== 'done')
  if (log.status !== 'done' || data.status !== 'done' || old.status !== 'done') return <div className="p-5"><AsyncNotice state={wait!} what="the forward test" errorTitle="The forward test could not be loaded" /></div>
  if (!log.data.runs.length) return <div className="max-w-prose space-y-2 p-5 text-neutral-300"><p className="font-semibold text-neutral-50">No forward test yet</p><p>This page follows strategies on days after their rules were fixed, against the range the backtest makes likely. Write the new trades into design/forward/data.js; the file says how.</p></div>
  return <View data={data.data} log={log.data} old={old.data} />
}
