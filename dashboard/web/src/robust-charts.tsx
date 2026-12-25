// Plain SVG scatter and histogram for the robustness pages (1,000 marks stay quick), and the few sums they need.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { niceAxis } from './components/chart'
import { COLORS, TOOLTIP_STYLE } from './theme'
import type { Num, Robust } from './robust'

/** A profit factor as text. */
export const two = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '–' : v.toFixed(2))
/** Writes an axis' ticks: two decimals, or three where the steps need them. */
export const tickText = (ticks: readonly number[]) => { const d = ticks.some((t) => Math.abs(t * 100 - Math.round(t * 100)) > 1e-6) ? 3 : 2; return (v: number) => v.toFixed(d) }
export const count = (v: number) => v.toLocaleString('en-US')
export const real = (v: readonly Num[]) => v.filter((x): x is number => x != null && Number.isFinite(x))
export function median(v: readonly number[]): number | null {
  if (!v.length) return null
  const s = [...v].sort((a, b) => a - b), m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
/** Versions with fewer trades are not counted, as in the background run. */
export const FEW = 30
/** The versions whose settings moved by up to `limit` (0.25 = 25%): which they are, the share that made money in all three stretches and over all years together, the middle profit factor. */
export function within(s: NonNullable<Robust['settings']>, limit: number) {
  const at = s.reach.flatMap((r, i) => (r <= limit + 1e-9 && s.n[i] >= FEW ? [i] : []))
  return { at, share: at.length ? at.filter((i) => s.worst[i] > 1).length / at.length : null, money: at.length ? at.filter((i) => (s.pf[i] ?? 0) > 1).length / at.length : null, middle: median(real(at.map((i) => s.pf[i]))) }
}
/** The top of a graph: the largest value, unless a few stand so far above the rest that they would flatten it. */
export function ceiling(v: readonly number[]) {
  const s = [...v].sort((a, b) => a - b), q = s[Math.floor(0.995 * (s.length - 1))] ?? 1, max = s[s.length - 1] ?? 1
  return max > q * 1.25 ? q : max
}
/** How many values fall in each of `n` equal parts of lo to hi. */
export function bins(values: readonly number[], lo: number, hi: number, n: number) {
  const out = Array<number>(n).fill(0)
  for (const v of values) out[Math.max(0, Math.min(n - 1, Math.floor(((v - lo) / (hi - lo)) * n)))]++
  return out
}
/** Moves labels apart: the same order, at least `gap` between neighbours, kept inside lo to hi when they fit. */
export function spread(at: readonly number[], gap: number, lo: number, hi: number) {
  const order = at.map((_, i) => i).sort((a, b) => at[a] - at[b]), out = [...at]
  let edge = lo
  for (const i of order) { out[i] = Math.max(at[i], edge); edge = out[i] + gap }
  edge = hi
  for (const i of order.reverse()) { out[i] = Math.min(out[i], edge); edge = out[i] - gap }
  return out
}
/** The row for each label, so that none covers another: the first row with room. */
export function stack(boxes: readonly (readonly [number, number])[], gap = 10) {
  const ends: number[] = [], out = Array<number>(boxes.length).fill(0)
  for (const i of boxes.map((_, i) => i).sort((a, b) => boxes[a][0] - boxes[b][0])) {
    let r = 0
    while (ends[r] !== undefined && ends[r] + gap > boxes[i][0]) r++
    ends[r] = boxes[i][1]
    out[i] = r
  }
  return out
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null), [width, setWidth] = useState(0)
  useEffect(() => {
    const see = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)))
    see.observe(ref.current!)
    return () => see.disconnect()
  }, [])
  return [ref, width] as const
}

/** A tooltip beside a point at x, on whichever side has room. */
export function Tip({ x, width, top = 0, children }: { x: number; width: number; top?: number; children: ReactNode }) {
  const w = Math.min(300, width), left = x + 14 + w <= width ? x + 14 : Math.max(0, x - 14 - w)
  return <div className="pointer-events-none absolute z-20 text-neutral-100" style={{ ...TOOLTIP_STYLE.contentStyle, left, top, width: w }}>{children}</div>
}

const TEXT = { fill: COLORS.tick, fontSize: 12 }
export type Dot = { x: number; y: number; kind: 'good' | 'bad' | 'few' }
/** The marks of a scatter: they differ by shape as well as colour. */
export const DOT = { good: { r: 2.6, fill: COLORS.up, stroke: 'none' }, bad: { r: 2.6, fill: 'none', stroke: COLORS.down }, few: { r: 2.2, fill: 'none', stroke: COLORS.benchmark } }
export function DotKey({ kind, children }: { kind: Dot['kind']; children: ReactNode }) {
  return <span className="inline-flex items-center gap-1.5"><svg width="9" height="9" aria-hidden="true"><circle cx="4.5" cy="4.5" r="3.4" fill={DOT[kind].fill} stroke={DOT[kind].stroke} strokeWidth="1.3" /></svg>{children}</span>
}
export function OwnKey({ children }: { children: ReactNode }) {
  return <span className="inline-flex items-center gap-1.5"><svg width="11" height="11" aria-hidden="true"><path d="M5.5 0.5 10.5 5.5 5.5 10.5 0.5 5.5Z" fill="var(--color-neutral-50)" /></svg>{children}</span>
}

export function Scatter(props: {
  dots: Dot[]; xMax: number; xFormat: (v: number) => string; xLabel: string; height: number
  own: Num; limit?: { x: number; label: string }; line?: { x: number; y: number }[]; tip: (i: number) => ReactNode
}) {
  const [ref, width] = useWidth(), [hover, setHover] = useState<number | null>(null)
  const { dots, own, height, xMax } = props
  const left = 52, right = 88, top = 22, bottom = 42, w = Math.max(10, width - left - right), h = height - top - bottom
  const cap = useMemo(() => Math.max(ceiling(dots.map((d) => d.y)), own ?? 1), [dots, own])
  const axis = useMemo(() => niceAxis([...dots.map((d) => Math.min(d.y, cap)), own, 1], 6), [dots, own, cap])
  const [lo, hi] = axis.domain, xAxis = niceAxis([0, xMax], 5)
  const X = (v: number) => left + (v / xMax) * w, Y = (v: number) => top + h - ((v - lo) / (hi - lo)) * h
  const marks = useMemo(() => dots.map((d, i) => <circle key={i} cx={left + (d.x / xMax) * w} cy={top + h - ((Math.min(d.y, hi) - lo) / (hi - lo)) * h} {...DOT[d.kind]} />), [dots, xMax, w, h, lo, hi])
  const above = dots.filter((d) => d.y > hi).length
  const lines = [{ y: 1, name: 'Break-even', dash: '5 4', color: COLORS.benchmark }, ...(own == null ? [] : [{ y: own, name: 'Your version', dash: undefined, color: 'var(--color-neutral-50)' }])]
  const labels = spread(lines.map((l) => Y(l.y)), 32, top + 8, top + h - 12)
  const move = (e: { clientX: number; clientY: number; currentTarget: SVGSVGElement }) => {
    const box = e.currentTarget.getBoundingClientRect(), mx = e.clientX - box.left, my = e.clientY - box.top
    let best: number | null = null, near = 100
    dots.forEach((d, i) => { const q = (X(d.x) - mx) ** 2 + (Y(Math.min(d.y, hi)) - my) ** 2; if (q < near) { near = q; best = i } })
    setHover(best)
  }
  const at = hover !== null ? dots[hover] : undefined
  return (
    <>
    <div ref={ref} className="relative min-w-0" style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} className="block" role="img" aria-label={`Profit factor against ${props.xLabel}`} onMouseMove={move} onMouseLeave={() => setHover(null)}>
          {axis.ticks.map((t) => <g key={t}><line x1={left} x2={left + w} y1={Y(t)} y2={Y(t)} stroke={COLORS.grid} /><text x={left - 8} y={Y(t) + 4} textAnchor="end" {...TEXT}>{tickText(axis.ticks)(t)}</text></g>)}
          {xAxis.ticks.filter((t) => t >= 0 && t <= xMax + 1e-9).map((t) => <text key={t} x={X(t)} y={top + h + 18} textAnchor="middle" {...TEXT}>{props.xFormat(t)}</text>)}
          <line x1={left} x2={left + w} y1={top + h} y2={top + h} stroke={COLORS.axis} />
          <text x={left + w / 2} y={height - 6} textAnchor="middle" {...TEXT}>{props.xLabel}</text>
          <text transform={`translate(12 ${top + h / 2}) rotate(-90)`} textAnchor="middle" {...TEXT}>Profit factor</text>
          {marks}
          {props.line && <polyline points={props.line.map((p) => `${X(p.x)},${Y(p.y)}`).join(' ')} fill="none" stroke="var(--color-neutral-50)" strokeWidth="2" />}
          {props.limit && <g><line x1={X(props.limit.x)} x2={X(props.limit.x)} y1={top - 6} y2={top + h} stroke={COLORS.benchmark} /><text x={X(props.limit.x)} y={11} textAnchor={X(props.limit.x) > left + w - 70 ? 'end' : X(props.limit.x) < left + 70 ? 'start' : 'middle'} {...TEXT}>{props.limit.label}</text></g>}
          {lines.map((l, i) => (
            <g key={l.name}>
              <line x1={left} x2={left + w} y1={Y(l.y)} y2={Y(l.y)} stroke={l.color} strokeWidth="1.5" strokeDasharray={l.dash} />
              <text x={left + w + 8} y={labels[i] - 2} {...TEXT} fill={l.color}>{l.name}</text>
              <text x={left + w + 8} y={labels[i] + 12} {...TEXT} fill={l.color}>{l.y.toFixed(2)}</text>
            </g>
          ))}
          {own != null && <path d={`M${left},${Y(own) - 6}l6,6 -6,6 -6,-6Z`} fill="var(--color-neutral-50)" />}
          {at && <circle cx={X(at.x)} cy={Y(Math.min(at.y, hi))} r="5.5" fill="none" stroke="var(--color-neutral-50)" strokeWidth="1.5" />}
        </svg>
      )}
      {at && <Tip x={X(at.x)} width={width}>{props.tip(hover!)}</Tip>}
    </div>
    {above > 0 && <p className="mt-2 text-xs text-neutral-500">{count(above)} {above === 1 ? 'mark is' : 'marks are'} higher than the graph and drawn on its top edge. Point at one for its value.</p>}
    </>
  )
}

/** A legend line drawn with the chart's own dashes. */
export function LineKey({ color, dash, width = 1.5, children }: { color: string; dash?: string; width?: number; children: ReactNode }) {
  return <span className="inline-flex items-center gap-1.5"><svg width="22" height="6" aria-hidden="true"><line x1="0" x2="22" y1="3" y2="3" stroke={color} strokeWidth={width} strokeDasharray={dash} /></svg>{children}</span>
}

export type Mark = { v: number; label: string; dash?: string; strong?: boolean }
export function Histogram(props: { values: number[]; range: readonly number[]; marks: Mark[]; xLabel: string; noun: string; height: number; parts?: number; name?: string }) {
  const [ref, width] = useWidth(), [hover, setHover] = useState<number | null>(null)
  const { values, height, parts = 40 } = props
  const axis = niceAxis(props.range, 7), [lo, hi] = axis.domain
  const n = bins(values, lo, hi, parts), most = niceAxis([0, Math.max(1, ...n)], 4)
  const left = 52, right = 12, bottom = 42, w = Math.max(10, width - left - right)
  const X = (v: number) => left + ((v - lo) / (hi - lo)) * w
  // Each label sits above its line, in the first row where it covers no other.
  const boxes = props.marks.map((m) => { const size = m.label.length * 6.4, a = Math.max(0, Math.min(width - size, X(m.v) - size / 2)); return [a, a + size] as const })
  const rows = stack(boxes), top = 12 + 16 * (Math.max(0, ...rows) + 1), h = height - top - bottom
  const Y = (v: number) => top + h - (v / most.domain[1]) * h, step = w / parts
  const above = values.filter((v) => v > hi).length
  return (
    <>
    <div ref={ref} className="relative min-w-0" style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} className="block" role="img" aria-label={`How often each ${props.xLabel.toLowerCase()} came up`} onMouseLeave={() => setHover(null)}
          onMouseMove={(e) => { const i = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - left) / step); setHover(i >= 0 && i < parts ? i : null) }}>
          {most.ticks.filter(Number.isInteger).map((t) => <g key={t}><line x1={left} x2={left + w} y1={Y(t)} y2={Y(t)} stroke={COLORS.grid} /><text x={left - 8} y={Y(t) + 4} textAnchor="end" {...TEXT}>{count(t)}</text></g>)}
          {n.map((v, i) => <rect key={i} x={left + i * step + 0.5} y={Y(v)} width={Math.max(1, step - 1)} height={top + h - Y(v)} fill={hover === i ? 'var(--color-neutral-300)' : COLORS.benchmark} />)}
          {axis.ticks.map((t) => <text key={t} x={X(t)} y={top + h + 18} textAnchor="middle" {...TEXT}>{tickText(axis.ticks)(t)}</text>)}
          <line x1={left} x2={left + w} y1={top + h} y2={top + h} stroke={COLORS.axis} />
          <text x={left + w / 2} y={height - 6} textAnchor="middle" {...TEXT}>{props.xLabel}</text>
          <text transform={`translate(12 ${top + h / 2}) rotate(-90)`} textAnchor="middle" {...TEXT}>{props.noun}</text>
          {props.marks.map((m, i) => <line key={m.label} x1={X(m.v)} x2={X(m.v)} y1={16 * (rows[i] + 1) + 2} y2={top + h} stroke={m.strong ? 'var(--color-neutral-50)' : 'var(--color-neutral-300)'} strokeWidth={m.strong ? 2 : 1} strokeDasharray={m.dash} />)}
          {/* Drawn after every line, with an edge in the panel's colour, so no line runs through the words. */}
          {props.marks.map((m, i) => <text key={m.label} x={boxes[i][0]} y={16 * rows[i] + 12} {...TEXT} fill={m.strong ? 'var(--color-neutral-50)' : COLORS.tick} fontWeight={m.strong ? 600 : 400} stroke="var(--color-neutral-900)" strokeWidth="5" paintOrder="stroke" textLength={boxes[i][1] - boxes[i][0]} lengthAdjust="spacingAndGlyphs">{m.label}</text>)}
        </svg>
      )}
      {hover !== null && (
        <Tip x={left + (hover + 0.5) * step} width={width} top={top}>
          <div className="text-neutral-400">{props.name ?? 'Profit factor'} {(lo + (hover * (hi - lo)) / parts).toFixed(2)} to {(lo + ((hover + 1) * (hi - lo)) / parts).toFixed(2)}</div>
          <div>{count(n[hover])} {props.noun.toLowerCase()}</div>
        </Tip>
      )}
    </div>
    {above > 0 && <p className="mt-2 text-xs text-neutral-500">The last bar also holds the {count(above)} above {hi.toFixed(2)}.</p>}
    </>
  )
}
