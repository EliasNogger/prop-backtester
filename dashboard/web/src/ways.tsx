// A pair of strategies put together in other ways: who goes first, split sizes, split days. Only for strategies that are a pair.
import { LAST } from './last-day'
import { useMemo, useState } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis } from 'recharts'
import { useGet } from './api'
import { useApp } from './app'
import { legs, monthsOf, result, waysOf } from './combine'
import { niceAxis, shortMoney, valueAxis } from './components/chart'
import { AsyncNotice, ChartTitle, Panel } from './components/ui'
import { FEW, LineKey, two } from './robust-charts'
import { AXIS_TICK, COLORS, TOOLTIP_STYLE } from './theme'

type Log = { cols: string[]; rows: unknown[][] }

export function Ways({ thirds }: { thirds: string[] }) {
  const { info, catalog } = useApp(), [a, b] = info.pair ?? [], [open, setOpen] = useState('first')
  const A = useGet<Log>(a ? `/api/trades?s=${a}` : null), B = useGet<Log>(b ? `/api/trades?s=${b}` : null)
  const name = (id: string) => catalog.strategies.find((s) => s.id === id)?.name ?? id, unit = info.inst.point / 10
  const got = useMemo(() => {
    if (!a || !b || A.status !== 'done' || B.status !== 'done') return null
    const x = legs(A.data, LAST), y = legs(B.data, LAST), months = monthsOf(x, y)
    return { months, rows: waysOf(name(a), name(b)).map((w) => result(w, w.pick(x, y), months, unit)) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a, b, A, B, unit])
  if (!a || !b) return null
  if (!got) return <Panel title="Other ways to combine the two"><AsyncNotice state={A.status === 'done' ? B : A} what="the two trade lists" errorTitle="Could not load the trades" /></Panel>
  const { rows, months } = got, others = rows.filter((r) => r.id !== 'first'), held = (r: (typeof rows)[number]) => r.n >= FEW && r.parts.every((v) => v != null && v > 1)
  const good = others.filter(held).length, own = rows[0], shown = rows.find((r) => r.id === open) ?? own, other = shown === own ? null : shown
  const data = months.map((m, i) => ({ m, ...Object.fromEntries(rows.map((r) => [r.id, r.line[i]])) }))
  const axis = niceAxis([0, ...rows.flatMap((r) => r.line)]), year = (m: string) => m.slice(0, 4), ticks = months.filter((m) => m.endsWith('-01') && +year(m) % 2 === 0)
  const cash = (v: number) => (v < 0 ? '−$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US'), tone = (v: number | null) => (v != null && v <= 1 ? 'text-red-300' : '')
  const num = 'px-2 py-1.5 text-right whitespace-nowrap'
  return (
    <Panel title="Other ways to combine the two" subtitle={`Never more than one trade open. ${good} of the ${others.length} other ways made money in all three stretches of years; yours ${held(own) ? 'did too' : 'did not'}.`}>
      <div className="grid items-start gap-x-6 gap-y-4 2xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead className="text-xs text-neutral-400">
              <tr className="border-b border-neutral-800">
                <th className="min-w-56 py-1.5 pr-2 pl-1 text-left font-medium">Way</th><th className={num + ' font-medium'}>Trades a year</th><th className={num + ' font-medium'}>Profit factor</th>
                {thirds.map((t) => <th key={t} className={num + ' font-medium'}>{t}</th>)}
                <th className={num + ' font-medium'}>Made, 1 {info.inst.micro}</th><th className={num + ' font-medium'}>Biggest drop</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} onClick={() => setOpen(r.id)} className={'cursor-pointer border-b border-neutral-800/60 hover:bg-neutral-800/50 ' + (r === shown ? 'bg-neutral-800/70' : '')}>
                  <td className="py-1.5 pr-2 pl-1"><button type="button" aria-pressed={r === shown} className={'text-left ' + (r === own ? 'font-semibold text-neutral-50' : 'text-neutral-200')}>{r.name}</button>{r.note && <span className="block text-xs text-neutral-500">{r.note}</span>}</td>
                  <td className={num}>{Math.round(r.yearly)}</td><td className={`${num} font-medium ${tone(r.pf)}`}>{two(r.pf)}</td>
                  {r.parts.map((v, i) => <td key={i} className={`${num} ${tone(v)}`}>{two(v)}</td>)}
                  <td className={`${num} ${r.made < 0 ? 'text-red-300' : ''}`}>{cash(r.made)}</td><td className={num}>{cash(r.drop)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <ChartTitle legend={<><LineKey color="var(--color-neutral-50)" width={2.5}>Yours</LineKey>{other && <LineKey color="var(--color-neutral-300)" width={2} dash="6 4">{other.name}</LineKey>}<LineKey color="var(--color-neutral-600)">The others</LineKey></>}>Money made with 1 {info.inst.micro}</ChartTitle>
          <ResponsiveContainer width="100%" height={330}>
            <LineChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
              <CartesianGrid vertical={false} stroke={COLORS.grid} />
              <XAxis dataKey="m" ticks={ticks} tickFormatter={year} tick={AXIS_TICK} stroke={COLORS.axis} tickLine={false} />
              {valueAxis(shortMoney, { domain: axis.domain, ticks: axis.ticks, width: 52 })}
              <ReferenceLine y={0} stroke={COLORS.benchmark} />
              <Tooltip isAnimationActive={false} cursor={{ stroke: COLORS.axis }} content={({ active, payload }) => {
                const m = active ? (payload?.[0]?.payload as { m: string } | undefined)?.m : undefined, i = m ? months.indexOf(m) : -1
                return i < 0 ? null : (
                  <div style={TOOLTIP_STYLE.contentStyle} className="text-neutral-100">
                    <div className="text-neutral-400">End of {new Date(m + '-15T12:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })}</div>
                    {[own, ...(other ? [other] : [])].map((r) => <div key={r.id} className="flex justify-between gap-4"><span>{r === own ? 'Yours' : r.name}</span><span>{cash(r.line[i])}</span></div>)}
                  </div>
                )
              }} />
              {[...others.filter((r) => r !== other), ...(other ? [other] : []), own].map((r) => <Line key={r.id} dataKey={r.id} name={r.name} dot={false} isAnimationActive={false} stroke={r === own ? 'var(--color-neutral-50)' : r === other ? 'var(--color-neutral-300)' : 'var(--color-neutral-600)'} strokeWidth={r === own ? 2.5 : r === other ? 2 : 1} strokeDasharray={r === other ? '6 4' : undefined} />)}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
      <p className="mt-3 text-xs text-neutral-500">Click a way to draw it next to yours. Good is when most ways look alike: then the result does not hang on this one choice. Don’t switch to the best line afterwards, that would be fitting the past. {name(a)} and {name(b)} keep their own rules, stops and exits, after costs and 1 tick of slippage. A trade still counts in full when it was opened before noon and closed after it.</p>
    </Panel>
  )
}
