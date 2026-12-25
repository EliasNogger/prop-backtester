// Lists, histograms and dot charts of the Statistics and Trades pages.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, Tooltip, XAxis } from 'recharts'
import { useApp } from './app'
import { valueAxis } from './components/chart'
import { fmtInt } from './format'
import type { Tick } from './stat-log'
import { AXIS_TICK, CHART_MARGIN, COLORS, TOOLTIP_STYLE } from './theme'
import { histogramRows, niceTicks } from './transform'

export type Item = { label: string; value: string; hint?: string; className?: string } | false | null | undefined
/** Label and value lines, in as many columns as fit. */
export function List(props: { items: Item[]; className?: string }) {
  return (
    <dl className={'grid content-start gap-x-8 text-xs tabular-nums ' + (props.className ?? '')}>
      {props.items.map((x) => x && (
        <div key={x.label} title={x.hint} className="flex items-baseline justify-between gap-3 border-b border-neutral-800 py-1">
          <dt className={'text-neutral-400 ' + (x.hint ? 'cursor-help underline decoration-neutral-600 decoration-dotted underline-offset-4' : '')}>{x.label}</dt>
          <dd className={'text-right whitespace-nowrap ' + (x.className || 'text-neutral-100')}>{x.value}</dd>
        </div>
      ))}
    </dl>
  )
}
export const Cap = (props: { children: ReactNode; aside?: ReactNode }) => (
  <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-4 text-[11px] text-neutral-400"><span>{props.children}</span>{props.aside}</div>
)
export const TH = 'px-2 py-1 font-normal text-neutral-400 '
export const TD = 'px-2 py-1 whitespace-nowrap '

type Bin = ReturnType<typeof histogramRows>[number] & { plus: number; minus: number; plain: number; curve?: number }
/** Bars of how often a value came up. The outer bars also hold everything beyond them. `split`: green above zero, red below. */
export function Histogram(props: { values: readonly number[]; lo: number; hi: number; bins: number; format: (v: number) => string; what: string; split?: boolean; bad?: (v: number) => boolean; marks?: { x: number; label: string; right?: boolean }[]; curve?: (v: number) => number; height?: number }) {
  const { values, lo, hi, bins } = props
  const rows = useMemo<Bin[]>(() => {
    const step = (hi - lo) / bins, c = Array<number>(bins).fill(0)
    for (const v of values) c[Math.max(0, Math.min(bins - 1, Math.floor((v - lo) / step)))]++
    return histogramRows(c, Array.from({ length: bins + 1 }, (_, i) => lo + i * step)).map((r) => {
      const plus = props.split ? r.mid > 0 : false, minus = props.split ? r.mid < 0 : !!props.bad?.(r.mid)
      return { ...r, plus: plus ? r.count : 0, minus: minus ? r.count : 0, plain: plus || minus ? 0 : r.count, curve: props.curve && props.curve(r.mid) * values.length * step }
    })
    // The functions follow from the values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values, lo, hi, bins])
  const bar = { stackId: 'a', isAnimationActive: false } as const
  return (
    <ComposedChart responsive width="100%" height={props.height ?? 240} data={rows} margin={{ ...CHART_MARGIN, top: props.marks ? 20 : 8 }} barCategoryGap={1}>
      <CartesianGrid stroke={COLORS.grid} vertical={false} />
      <XAxis dataKey="mid" type="number" domain={[lo, hi]} ticks={niceTicks(lo, hi)} tick={AXIS_TICK} stroke={COLORS.axis} tickLine={false} tickFormatter={props.format} minTickGap={16} />
      {valueAxis((v) => fmtInt(v), { width: 48 })}
      <Tooltip {...TOOLTIP_STYLE} isAnimationActive={false} cursor={{ fill: 'var(--color-neutral-700)', fillOpacity: 0.4 }} content={({ payload, active }) => {
        const r = payload?.[0]?.payload as Bin | undefined
        if (!active || !r) return null
        const range = r.tail === 'low' && values.some((v) => v < lo) ? `below ${props.format(r.hi)}` : r.tail === 'high' && values.some((v) => v > hi) ? `above ${props.format(r.lo)}` : `${props.format(r.lo)} to ${props.format(r.hi)}`
        return <div style={TOOLTIP_STYLE.contentStyle} className="text-neutral-100">{range}<br />{fmtInt(r.count)} {props.what}, {(r.share * 100).toFixed(1)}%</div>
      }} />
      <Bar dataKey="plain" fill={COLORS.hist} {...bar} />
      {(props.split || props.bad) && <Bar dataKey="minus" fill={COLORS.down} {...bar} />}
      {props.split && <Bar dataKey="plus" fill={COLORS.up} {...bar} />}
      {props.curve && <Line dataKey="curve" stroke={COLORS.strategy} strokeDasharray="4 3" dot={false} activeDot={false} isAnimationActive={false} />}
      {props.marks?.map((m) => <ReferenceLine key={m.label} x={m.x} stroke={COLORS.strategy} strokeWidth={1.5} label={{ value: m.label, position: 'top', textAnchor: m.x < lo + (hi - lo) * 0.15 ? 'start' : m.x > lo + (hi - lo) * 0.85 ? 'end' : 'middle', fill: 'var(--color-neutral-200)', fontSize: 11 }} />)}
    </ComposedChart>
  )
}

export type Dot = { x: number; y: number; tone: 'up' | 'down' | 'grey'; id: number }
const L = 60, R = 10, T = 8, B = 22
/** One dot per trade or day, on a canvas since there can be thousands. Values beyond the axes sit on the edge. */
export function DotChart(props: { dots: Dot[]; x: [number, number]; y: [number, number]; xt: Tick[]; yt: Tick[]; lines?: { at: (x: number) => number; dashed?: boolean }[]; tip: (id: number) => ReactNode; onPick?: (id: number) => void; label: string; height?: number }) {
  const { dots, x: [x0, x1], y: [y0, y1], xt, yt, lines } = props
  useApp() // drawn again when the theme changes
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null)
  const [w, setW] = useState(0), [at, setAt] = useState<Dot | null>(null), h = props.height ?? 260
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
  const X = (v: number) => L + ((clamp(v, x0, x1) - x0) / (x1 - x0 || 1)) * (w - L - R), Y = (v: number) => T + ((y1 - clamp(v, y0, y1)) / (y1 - y0 || 1)) * (h - T - B)
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)))
    o.observe(box.current!)
    return () => o.disconnect()
  }, [])
  useEffect(() => {
    const c = cv.current!, g = c.getContext('2d')
    if (!w || !g) return
    const k = devicePixelRatio, css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim()
    c.width = w * k
    c.height = h * k
    g.scale(k, k)
    g.font = `11px ${css('--font-sans')}`
    g.fillStyle = css('--color-neutral-400')
    const stroke = (color: string, dash: number[], width: number, path: () => void) => { g.strokeStyle = css(color); g.setLineDash(dash); g.lineWidth = width; g.beginPath(); path(); g.stroke() }
    g.textAlign = 'right'
    for (const t of yt) {
      stroke(t.v === 0 ? '--color-neutral-600' : '--color-neutral-800', [], 1, () => { g.moveTo(L, Y(t.v)); g.lineTo(w - R, Y(t.v)) })
      g.fillText(t.label, L - 6, Y(t.v) + 4)
    }
    let last = -99
    for (const t of xt) {
      const half = g.measureText(t.label).width / 2, px = clamp(X(t.v), L + half - 6, w - half - 1)
      if (px - half < last + 10) continue
      last = px + half
      g.textAlign = 'center'
      g.fillText(t.label, px, h - 6)
    }
    if (x0 < 0 && xt.some((t) => t.v === 0)) stroke('--color-neutral-600', [], 1, () => { g.moveTo(X(0), T); g.lineTo(X(0), h - B) })
    g.globalAlpha = clamp(900 / dots.length, 0.3, 0.8)
    for (const d of dots) {
      g.fillStyle = css(d.tone === 'up' ? '--up' : d.tone === 'down' ? '--down' : '--color-neutral-400')
      g.beginPath()
      g.arc(X(d.x), Y(d.y), 2.2, 0, 7)
      g.fill()
    }
    g.globalAlpha = 1
    for (const l of lines ?? []) stroke('--color-neutral-100', l.dashed ? [5, 4] : [], 1.75, () => {
      for (let i = 0; i <= 80; i++) { const v = x0 + ((x1 - x0) * i) / 80, y = l.at(v); if (y >= y0 && y <= y1) g.lineTo(X(v), Y(y)); else g.moveTo(X(v), Y(y)) }
    })
    if (at) { stroke('--color-neutral-50', [], 2, () => g.arc(X(at.x), Y(at.y), 5, 0, 7)) }
  })
  const near = (e: React.MouseEvent) => {
    const b = box.current!.getBoundingClientRect(), mx = e.clientX - b.left, my = e.clientY - b.top
    let best: Dot | null = null, d = 200
    for (const p of dots) { const q = (X(p.x) - mx) ** 2 + (Y(p.y) - my) ** 2; if (q < d) { d = q; best = p } }
    return best
  }
  const left = at ? X(at.x) : 0
  return (
    <div ref={box} className="relative" style={{ height: h }} onMouseMove={(e) => { const n = near(e); if (n !== at) setAt(n) }} onMouseLeave={() => setAt(null)} onClick={(e) => { const n = near(e); if (n) props.onPick?.(n.id) }}>
      <canvas ref={cv} role="img" aria-label={props.label} style={{ width: '100%', height: h, cursor: at && props.onPick ? 'pointer' : undefined }} />
      {at && <div className="pointer-events-none absolute z-10 rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-xs whitespace-nowrap text-neutral-200" style={{ top: clamp(Y(at.y) - 30, 0, h - 70), ...(left > w / 2 ? { right: w - left + 12 } : { left: left + 12 }) }}>{props.tip(at.id)}</div>}
    </div>
  )
}
