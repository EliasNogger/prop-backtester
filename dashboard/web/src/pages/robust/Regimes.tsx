// What if one kind of market became much more common? Days that happened are drawn again in other mixes.
import { useState } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, XAxis, YAxis } from 'recharts'
import { pc } from '../../app'
import { CELL, HEAD, LINK, TABLE } from '../../all-parts'
import { niceAxis, tooltip } from '../../components/chart'
import { ChartTitle, Key, Panel, Segmented } from '../../components/ui'
import type { Robust } from '../../robust'
import { RobustPage, VerdictLine } from '../../robust-parts'
import { NONE, num2, outOf100 } from '../../robust-tables'
import { AXIS_TICK, COLORS } from '../../theme'

let lastKind = '', lastName = '', lastShare = 70
const remember = (kind: string, name: string) => { lastKind = kind; lastName = name; return { kind, name } }

export default function Regimes() {
  return <RobustPage need="regime">{(d) => <Body d={d} />}</RobustPage>
}

function Body({ d }: { d: Robust }) {
  const { groups, shares, pf, trades } = d.regime
  const [want, setWant] = useState({ kind: lastKind, name: lastName }), [at, setAt] = useState(lastShare)
  const kinds = [...new Set(groups.map((g) => g.kind))]
  const g = groups.find((x) => x.kind === want.kind && x.name === want.name) ?? groups.find((x) => x.kind === want.kind && x.trades > 0) ?? groups.find((x) => x.trades > 0) ?? groups[0]
  if (!g) return <><VerdictLine data={d} check="regime" /><p className="text-neutral-400">No kind of day has enough known days to be remixed.</p></>
  const select = (kind: string, name: string) => setWant(remember(kind, name))
  const worst = groups.reduce((a, b) => (b.two[1] < a.two[1] ? b : a))
  const max = Math.max(1.5, ...groups.map((x) => x.pf ?? 0))
  return (
    <>
      <VerdictLine data={d} check="regime">With one kind as two thirds of all days, the lowest middle profit factor is {num2(worst.two[1])} ({worst.kind.toLowerCase()}: {worst.name}).</VerdictLine>
      <div className="grid items-start gap-4 2xl:grid-cols-2">
        <Panel title="Each kind of day as it was" subtitle={`All days together: profit factor ${num2(pf)} from ${trades.toLocaleString('en-US')} trades. Click a kind to remix it.`}>
          <table className={TABLE} aria-label="Profit factor by kind of day">
            <thead><tr>
              <th className={HEAD + '!pl-0 text-left'}>Kind of day</th><th className={HEAD + 'text-right'}>Share of days</th><th className={HEAD + 'text-right'}>Trades</th>
              <th className={HEAD + 'text-right'}>PF</th><th className={HEAD + 'w-[22%] text-left'}>PF, line at 1.00</th><th className={HEAD + '!pr-0 text-right'} title="Middle outcome when this kind is two thirds of all days">PF at two thirds</th>
            </tr></thead>
            {kinds.map((kind) => (
              <tbody key={kind}>
                <tr><th scope="rowgroup" colSpan={6} className="border-b border-neutral-700 pt-3 pb-1 text-left text-sm font-medium text-neutral-100">{kind}</th></tr>
                {groups.filter((x) => x.kind === kind).map((x) => (
                  <tr key={x.name} aria-current={x === g || undefined} onClick={() => select(x.kind, x.name)} className={'cursor-pointer ' + (x === g ? 'bg-neutral-800' : 'hover:bg-neutral-800/60')}>
                    <td className={CELL + '!pl-1'}><button type="button" className={'text-left ' + LINK}>{x.name}</button></td>
                    <td className={CELL + 'text-right'}>{pc(x.share)}</td>
                    <td className={CELL + 'text-right'}>{x.trades.toLocaleString('en-US')}{x.few && <span className="block text-neutral-400">few trades</span>}</td>
                    <td className={CELL + 'text-right ' + (x.pf !== null && x.pf < 1 ? 'text-red-300' : '')} title={x.pf === null ? (x.trades ? 'No losing trade, so there is no profit factor' : 'No trades on these days') : undefined}>{num2(x.pf)}</td>
                    <td className={CELL}>{x.pf !== null && (
                      <span aria-hidden="true" className="relative block h-3">
                        <span className={'absolute inset-y-0.5 left-0 ' + (x.pf < 1 ? 'bg-neutral-600' : 'bg-neutral-400')} style={{ width: `${(100 * x.pf) / max}%` }} />
                        <span className="absolute inset-y-0 w-px bg-neutral-100" style={{ left: `${100 / max}%` }} />
                      </span>
                    )}</td>
                    <td className={CELL + '!pr-1 text-right ' + (x.two[1] < 1 ? 'text-red-300' : '')}>{num2(x.two[1])}</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
          <p className="mt-3 max-w-[75ch] text-xs text-neutral-400">This only remixes days that happened. A kind of market never seen before is not in it.</p>
        </Panel>
        <Remix d={d} g={g} shares={shares} kinds={kinds} at={at} setAt={(v) => setAt((lastShare = v))} select={select} />
      </div>
    </>
  )
}

function Remix({ d, g, shares, kinds, at, setAt, select }: { d: Robust; g: Robust['regime']['groups'][number]; shares: number[]; kinds: string[]; at: number; setAt: (v: number) => void; select: (kind: string, name: string) => void }) {
  // A mix made only of days without a single trade has no profit factor (the file holds a 0 there).
  const empty = (s: number) => (s === 1 && g.trades === 0) || (s === 0 && g.trades === d.regime.trades)
  const rows = shares.map((s, i) => ({ share: Math.round(100 * s), range: empty(s) ? null : [g.band[i][0], g.band[i][2]], mid: empty(s) ? null : g.band[i][1] }))
  // Only shares that were worked out can be picked.
  const step = rows.length > 1 ? rows[1].share - rows[0].share : 100
  const i = rows.reduce((b, r, k) => (Math.abs(r.share - at) < Math.abs(rows[b].share - at) ? k : b), 0), mid = rows[i].mid, made = g.band[i][3]
  const now = Math.round(100 * g.share), y = niceAxis([...rows.flatMap((r) => r.range ?? []), 1])
  const inMix = d.regime.groups.filter((x) => x.kind === g.kind)
  return (
    <Panel title="Make one kind more common" subtitle="Days of each sort are drawn again, many times, in the new mix.">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented label="Sort of market" value={g.kind} onChange={(k) => select(k, d.regime.groups.find((x) => x.kind === k)!.name)} options={kinds.map((k) => ({ value: k, label: k }))} />
        <Segmented label="Kind of day" value={g.name} onChange={(n) => select(g.kind, n)} options={inMix.map((x) => ({ value: x.name, label: x.name }))} />
      </div>
      <label className="flex items-center gap-3 text-neutral-400">
        <span className="whitespace-nowrap">Share of all days</span>
        <input type="range" min={0} max={100} step={step} value={rows[i].share} onChange={(e) => setAt(Number(e.target.value))} className="min-w-0 flex-1 accent-neutral-300" />
        <span className="w-10 text-right text-neutral-50 tabular-nums">{rows[i].share}%</span>
      </label>
      <p className="mt-2 mb-4 text-base text-neutral-100" aria-live="polite">
        If days of the kind “{g.name}” were {rows[i].share}% of all days instead of {now}%:{' '}
        {mid === null ? 'there would be no trades at all, so there is no profit factor.' : <>middle profit factor <span className={'font-semibold ' + (mid < 1 ? 'text-red-300' : '')}>{num2(mid)}</span>, made money in {made == null ? NONE : outOf100(made)} outcomes.</>}
        {g.few && <span className="text-neutral-400">{g.trades === 0 ? ' The strategy never traded on such days.' : ` Only ${g.trades} trades fell on such days, so this is shaky.`}</span>}
      </p>
      <ChartTitle legend={<>
        <Key color={COLORS.strategy}>Middle outcome</Key><Key color={COLORS.hist} glyph="■">5% to 95% of outcomes</Key>
        <Key color={COLORS.vol} dashed>Share today, {now}%</Key><Key color={COLORS.strategy}>Your pick, {rows[i].share}%</Key><Key color={COLORS.exitBand} dashed>Break even, 1.00</Key>
      </>}>Profit factor against the share</ChartTitle>
      <div className="h-80">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 8, right: 16, bottom: 18, left: 8 }}>
            <CartesianGrid stroke={COLORS.grid} vertical={false} />
            <XAxis dataKey="share" type="number" domain={[0, 100]} ticks={[0, 20, 40, 60, 80, 100]} tickFormatter={(v) => `${v}%`} tick={AXIS_TICK} stroke={COLORS.axis} tickLine={false} tickMargin={6} label={{ value: 'Share of all days that are this kind', position: 'insideBottom', offset: -14, fill: COLORS.tick, fontSize: 12 }} />
            <YAxis width={58} domain={y.domain} ticks={y.ticks} tickFormatter={(v: number) => v.toFixed(2)} tick={AXIS_TICK} axisLine={false} tickLine={false} label={{ value: 'Profit factor', angle: -90, position: 'insideLeft', fill: COLORS.tick, fontSize: 12, style: { textAnchor: 'middle' } }} />
            {tooltip((v) => (Array.isArray(v) ? `${num2(Number(v[0]))} to ${num2(Number(v[1]))}` : num2(Number(v))), (v) => `${v}% of all days`)}
            <Area dataKey="range" name="5% to 95%" stroke="none" fill={COLORS.hist} fillOpacity={0.22} isAnimationActive={false} />
            <Line dataKey="mid" name="Middle outcome" stroke={COLORS.strategy} strokeWidth={2} dot={{ r: 2, fill: COLORS.strategy }} isAnimationActive={false} />
            <ReferenceLine y={1} stroke={COLORS.exitBand} strokeDasharray="2 3" />
            <ReferenceLine x={now} stroke={COLORS.vol} strokeDasharray="5 4" />
            <ReferenceLine x={rows[i].share} stroke={COLORS.strategy} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  )
}
