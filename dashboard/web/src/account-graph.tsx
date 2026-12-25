// The account under the candles, on the same dates: every trading day lies under its own candles, and its result is reached at that day's close.
import { useEffect, useRef, useState } from 'react'
import { usd } from './app'
import { shortMoney } from './components/chart'
import { COLORS, TOOLTIP_STYLE } from './theme'
import { nyTime, type Axis } from './tv'

/** One day of the account, with what holds after its close. next: a new round starts after it, from zero again. */
export type GraphDay = { d: string; label: string; tick: string; balance: number; target?: number; floor?: number; under?: number; next?: { target: number; floor: number } }
type Props = {
  axis: Axis; days: GraphDay[]; start: { target?: number; floor?: number }; scale: { domain: [number, number]; ticks: number[] }
  name: string; none: string; onShow: () => void; /** Only the candles from 09:30 to 16:00 are shown. */ ny: boolean
}
const TOP = 6, BOTTOM = 18, OFF = 40

/** The first pixel whose candle is not earlier than t. Before the first candle there is no time. */
const first = (times: Axis['times'], t: number) => { let a = 0, z = times.length; while (a < z) { const m = (a + z) >> 1; if ((times[m] ?? -Infinity) < t) a = m + 1; else z = m } return a }

export default function AccountGraph({ axis, days, start, scale, name, none, onShow, ny }: Props) {
  const box = useRef<HTMLDivElement>(null), [height, setHeight] = useState(0), [mouse, setMouse] = useState<number | null>(null)
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setHeight(Math.floor(e.contentRect.height)))
    o.observe(box.current!)
    return () => o.disconnect()
  }, [])
  const { left, width, times, cross } = axis
  // A day's candles run from 18:00 the evening before to 17:00, whatever hours are shown. Outside the picture, a little past its edge.
  // At the left edge a candle close to t is the edge itself: the picture begins there. ny: the day's first candle is then the 09:30 one.
  const at = (t: number, begins = t) => { const i = first(times, t); return i <= 0 ? ((times[0] ?? Infinity) - begins <= 4 * 3600 ? 0 : -OFF) : i >= times.length ? width + OFF : i - 0.5 }
  const xs = days.map((x) => ({ a: at(nyTime(x.d, -6), nyTime(x.d, ny ? 9.5 : -6)), z: at(nyTime(x.d, 17)) }))
  const [lo, hi] = scale.domain, h = Math.max(1, height - TOP - BOTTOM), y = (v: number) => TOP + ((hi - v) / (hi - lo || 1)) * h

  // The lines. Balance moves during a day; target and floor step at its close.
  let balance = '', target = '', floor = '', under = '', was = 0, goal = start.target, low = start.floor, fresh = true
  const point = (x: number, v: number) => `${x},${y(v).toFixed(2)}`
  days.forEach((d, i) => {
    const { a, z } = xs[i]
    if (fresh) {
      balance += `M${point(a, 0)}`
      if (goal !== undefined) target += `M${point(a, goal)}`
      if (low !== undefined) floor += `M${point(a, low)}`
      if (d.under !== undefined) under += `M${point(a, 0)}`
    } else balance += `L${point(a, was)}`
    balance += `L${point(z, d.balance)}`
    if (goal !== undefined && d.target !== undefined) { target += `L${point(z, goal)}L${point(z, d.target)}`; goal = d.target }
    if (low !== undefined && d.floor !== undefined) { floor += `L${point(z, low)}L${point(z, d.floor)}`; low = d.floor }
    if (d.under !== undefined) under += `L${point(z, d.under)}`
    was = d.balance
    fresh = !!d.next
    if (d.next) { was = 0; goal = d.next.target; low = d.next.floor }
  })
  if (under) under += `L${point(xs.at(-1)!.z, 0)}Z`

  const inside = days.flatMap((_, i) => (xs[i].z > 0 && xs[i].a < width ? [i] : [])), few = inside.length <= 6
  const ticks: { x: number; text: string }[] = []
  let edge = -Infinity
  for (const i of inside) {
    const x = (Math.max(0, xs[i].a) + Math.min(width, xs[i].z)) / 2, half = days[i].tick.length * 3.4
    if (x - half > edge && x - half >= -left && x + half <= width + 4) { ticks.push({ x, text: days[i].tick }); edge = x + half + 12 }
  }
  const from = times.find((t) => t !== null) ?? 0, to = times.at(-1) ?? 0
  const outside = days.length > 0 && (to < nyTime(days[0].d, -6) || from >= nyTime(days.at(-1)!.d, 17))

  const over = mouse ?? (cross === null ? null : (first(times, cross) + first(times, cross + 1)) / 2)
  const hover = over === null || over < 0 || over >= width || outside ? null : over
  let k = -1
  if (hover !== null) for (let i = 0; i < days.length && xs[i].a <= hover; i++) k = i
  const rows: [string, number | undefined][] = [[name, k < 0 ? 0 : days[k].balance], ['Target now', k < 0 ? start.target : days[k].target], ['Loss floor', k < 0 ? start.floor : days[k].floor], ['Below its best', k < 0 ? undefined : days[k].under]]

  return (
    <div ref={box} className="relative h-full min-h-0 overflow-hidden" onMouseLeave={() => setMouse(null)} onMouseMove={(e) => setMouse(e.clientX - e.currentTarget.getBoundingClientRect().left - left)}>
      {height > 0 && (
        <svg width={left + width + axis.right} height={height} className="block text-xs" role="img" aria-label="The account on the dates of the candles above">
          {scale.ticks.map((v) => (
            <g key={v}>
              <line x1={left} x2={left + width} y1={y(v)} y2={y(v)} stroke={v ? COLORS.grid : COLORS.split} strokeDasharray={v ? undefined : '3 3'} />
              <text x={left + width + 7} y={y(v) + 4} fill={COLORS.tick}>{shortMoney(v)}</text>
            </g>
          ))}
          <line x1={left} x2={left + width} y1={TOP + h} y2={TOP + h} stroke={COLORS.axis} />
          <svg x={left} y={0} width={width} height={height} overflow="hidden">
            {inside.length <= 31 && inside.map((i) => [xs[i].a, xs[i].z].map((x, j) => <line key={`${i}-${j}`} x1={x} x2={x} y1={TOP} y2={TOP + h} stroke={COLORS.grid} />))}
            {!outside && (
              <>
                {under && <path d={under} fill={COLORS.down} fillOpacity={0.3} />}
                {days.map((d, i) => d.next && <line key={i} x1={xs[i].z} x2={xs[i].z} y1={TOP} y2={TOP + h} stroke={COLORS.split} />)}
                {target && <path d={target} fill="none" stroke={COLORS.up} />}
                {floor && <path d={floor} fill="none" stroke={COLORS.down} />}
                <path d={balance} fill="none" stroke={COLORS.strategy} strokeWidth={1.75} strokeLinejoin="round" />
                {few && inside.map((i) => {
                  const { z } = xs[i], v = days[i].balance
                  return z <= width && (
                    <g key={i}>
                      <circle cx={z} cy={y(v)} r={2.5} fill={COLORS.strategy} />
                      <text x={Math.max(z - 5, 56)} y={Math.max(TOP + 10, y(v) - 7)} textAnchor="end" fill={COLORS.strategy} stroke="var(--bg-surface)" strokeWidth={4} paintOrder="stroke">{usd(v, true)}</text>
                    </g>
                  )
                })}
              </>
            )}
            {hover !== null && <line x1={hover} x2={hover} y1={TOP} y2={TOP + h} stroke={COLORS.tick} strokeDasharray="2 2" />}
          </svg>
          {!outside && ticks.map((t) => <text key={t.x} x={left + t.x} y={height - 4} textAnchor="middle" fill={COLORS.tick}>{t.text}</text>)}
        </svg>
      )}
      {outside && (
        <p className="absolute inset-0 flex items-center justify-center gap-2 px-4 text-center text-xs text-neutral-400">
          {none}
          <button type="button" className="shrink-0 rounded border border-neutral-700 px-2 py-0.5 text-neutral-200 hover:bg-neutral-800" onClick={onShow}>Show it</button>
        </p>
      )}
      {hover !== null && mouse !== null && (
        <div className="pointer-events-none absolute top-0 z-10 whitespace-nowrap tabular-nums" style={{ ...TOOLTIP_STYLE.contentStyle, padding: '4px 8px', lineHeight: '16px', ...(hover > width / 2 ? { right: width + axis.right - hover + 10 } : { left: left + hover + 10 }) }}>
          <div style={TOOLTIP_STYLE.labelStyle}>{k < 0 ? 'Start' : days[k].label}</div>
          {rows.map(([label, v]) => v !== undefined && <div key={label} className="flex justify-between gap-4 text-neutral-100"><span>{label}</span><span>{usd(v)}</span></div>)}
        </div>
      )}
    </div>
  )
}
