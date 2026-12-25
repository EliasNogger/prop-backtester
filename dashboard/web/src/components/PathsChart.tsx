// Every evaluation, one line each, between the target and the loss floor. Drawn on a canvas, since there can be thousands.
import { useEffect, useMemo, useRef, useState } from 'react'
import { day, usd, useApp } from '../app'
import type { Start } from '../prop'
import { niceAxis } from './chart'

const L = 58, R = 12, T = 12, B = 26
export function PathsChart(props: { starts: Start[]; goal: number; loss: number; height: number | string; onPick?: (s: Start) => void }) {
  const { goal, loss } = props, { theme, plan } = useApp(), rounds = plan.rounds ?? 1
  // Every round starts again at zero, so only the first one is drawn: green when that round was passed.
  const starts = useMemo(() => props.starts.map((s): Start & { whole: Start } => {
    const end = rounds > 1 ? s.rounds?.[0] : undefined
    return end === undefined ? { ...s, whole: s } : { ...s, path: s.path.slice(0, end + 1), days: end, end: 'pass', whole: s }
  }), [props.starts, rounds])
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState([0, 0]), [at, setAt] = useState<{ s: (typeof starts)[number]; x: number; y: number } | null>(null)
  // Shows as many days as 95% of the evaluations need, so a few very long ones do not squeeze the rest.
  const days = useMemo(() => {
    const lengths = starts.map((s) => s.days).sort((a, b) => a - b)
    return Math.max(5, lengths[Math.floor(lengths.length * 0.95)] ?? 5)
  }, [starts])
  const top = goal * 1.08, bottom = -loss * 1.08, [w, h] = size
  const X = (d: number) => L + (d / days) * (w - L - R), Y = (v: number) => T + ((top - v) / (top - bottom)) * (h - T - B)
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setSize([Math.round(e.contentRect.width), Math.round(e.contentRect.height)]))
    o.observe(box.current!)
    return () => o.disconnect()
  }, [])
  /** All lines once; the one under the mouse is drawn over a copy of them. */
  const all = useRef<HTMLCanvasElement | null>(null)
  const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim()
  const line = (g: CanvasRenderingContext2D, s: Start) => {
    g.beginPath()
    s.path.slice(0, days + 1).forEach((v, d) => (d ? g.lineTo(X(d), Y(Math.max(bottom, Math.min(top, v)))) : g.moveTo(X(0), Y(v))))
    g.stroke()
  }
  useEffect(() => {
    if (!w || !h) return
    const c = document.createElement('canvas'), k = devicePixelRatio
    c.width = w * k
    c.height = h * k
    const g = c.getContext('2d')!
    g.scale(k, k)
    g.font = `12px ${css('--font-sans')}`
    g.textAlign = 'right'
    // Dollar labels, except where the target or the limit already has one.
    for (const v of niceAxis([-loss, goal], h > 260 ? 5 : 3).ticks) {
      if (v < bottom || v > top || [goal, -loss].some((e) => e !== v && Math.abs(Y(e) - Y(v)) < 16)) continue
      g.strokeStyle = css(v ? '--color-neutral-800' : '--color-neutral-600')
      g.beginPath()
      g.moveTo(L, Y(v))
      g.lineTo(w - R, Y(v))
      g.stroke()
      g.fillStyle = css('--color-neutral-400')
      g.fillText(usd(v), L - 8, Y(v) + 4)
    }
    g.globalAlpha = Math.max(0.045, Math.min(0.6, 45 / starts.length))
    for (const s of starts) {
      g.strokeStyle = css(s.end === 'pass' ? '--up' : s.end === 'fail' ? '--down' : '--color-neutral-400')
      line(g, s)
    }
    g.globalAlpha = 1
    for (const [v, c2] of [[goal, '--up'], [-loss, '--down']] as const) {
      g.strokeStyle = css(c2)
      g.beginPath()
      g.moveTo(L, Y(v))
      g.lineTo(w - R, Y(v))
      g.stroke()
      g.fillStyle = css('--color-neutral-200')
      g.fillText(usd(v), L - 8, Y(v) + 4)
    }
    g.fillStyle = css('--color-neutral-400')
    g.textAlign = 'center'
    const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500].find((s) => days / s <= Math.max(3, w / 90)) ?? 1000
    for (let d = step; d <= days; d += step) g.fillText(d === step ? `day ${d}` : String(d), Math.min(X(d), w - 16), h - 6)
    all.current = c
    setAt(null)
    paint(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [starts, goal, loss, w, h, theme])
  const paint = (s: Start | null) => {
    const c = cv.current!, g = c.getContext('2d')!, k = devicePixelRatio
    if (!all.current) return
    c.width = w * k
    c.height = h * k
    g.drawImage(all.current, 0, 0)
    if (!s) return
    g.scale(k, k)
    g.strokeStyle = css('--color-neutral-50')
    g.lineWidth = 2
    line(g, s)
  }
  const find = (e: React.MouseEvent) => {
    const r = cv.current!.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top
    const d = Math.round(((x - L) / (w - L - R)) * days)
    let best: (typeof starts)[number] | null = null, gap = 14
    for (const s of starts) {
      const v = s.path[d]
      if (v === undefined) continue
      const q = Math.abs(Y(v) - y)
      if (q < gap) [best, gap] = [s, q]
    }
    return best && { s: best, x, y }
  }
  const show = (v: typeof at) => {
    if (v?.s !== at?.s) paint(v?.s ?? null)
    setAt(v)
  }
  return (
    <div className="flex min-h-0 flex-col" style={{ height: props.height }}>
      {rounds > 1 && <p className="text-right text-xs text-neutral-400">First of {rounds} rounds. Green passed this one, the next starts again at $0.</p>}
      <div ref={box} className="relative min-h-0 flex-1">
      <canvas ref={cv} role="img" aria-label="Balance of every evaluation, by trading day" className="absolute inset-0 h-full w-full" style={{ cursor: at && props.onPick ? 'pointer' : 'default' }}
        onMouseMove={(e) => show(find(e))} onMouseLeave={() => show(null)} onClick={(e) => { const f = find(e); if (f) props.onPick?.(f.s.whole) }} />
      {at && (
        <div className="pointer-events-none absolute z-10 rounded-md border border-neutral-700 bg-neutral-900 px-2.5 py-1.5 text-xs whitespace-nowrap text-neutral-100" style={{ top: Math.max(0, at.y - 50), ...(at.x > w / 2 ? { right: w - at.x + 12 } : { left: at.x + 12 }) }}>
          {at.s.d0 && <>Started {day(at.s.d0)}<br /></>}
          {at.s.whole.end === 'pass' ? 'Passed' : at.s.whole.end === 'fail' ? 'Failed' : 'Still open'} after {at.s.whole.days} trading day{at.s.whole.days === 1 ? '' : 's'}
          {/* The line is cut where the graph ends, or shows one round: say so, or it would seem to contradict this. */}
          {at.s.days > days ? <><br />This account goes on past the graph</> : at.s.whole.days > at.s.days && <><br />The line shows the first round only</>}{props.onPick && <><br /><span className="text-neutral-400">Click for the chart</span></>}
        </div>
      )}
      </div>
    </div>
  )
}
