// The account's own balances, then where the runs from today stood after 1, 2, 3 ... trading days.
import { useEffect, useMemo, useRef, useState } from 'react'
import { day, useApp } from '../app'
import { bands, thisRound } from '../my-account'
import type { Start } from '../prop'
import { niceAxis } from './chart'

const L = 66, R = 92, T = 20, B = 26
/** d null: the first balance of a round, which has no day. */
export type Point = { d: string | null; balance: number; floor: number | null }
/** Monday to Friday between two dates, so the past has about the same step as the days ahead. */
const apart = (a: string | null, b: string | null) => (a && b ? Math.max(1, Math.round(((Date.parse(b) - Date.parse(a)) / 864e5) * (5 / 7))) : 1)

/** starts: path and floor are profit from `base`, the start balance, beginning at today's. floor and target are balances. at: how a balance is written. */
export function MyGraph(props: { log: Point[]; starts: Start[]; base: number; floor: number; target: number | null; good: string; at: (v: number) => string; rounds?: boolean }) {
  const { log, base, floor, target, at: $ } = props, { theme } = useApp()
  const starts = useMemo(() => thisRound(props.starts), [props.starts])
  const past = useMemo(() => log.reduce<number[]>((out, x, i) => [...out, i ? out[i - 1] + apart(log[i - 1].d, x.d) : 0], []), [log])
  const now = past.at(-1) ?? 0
  // As many days as 95% of the runs need, so a few very long ones do not squeeze the rest.
  const ahead = useMemo(() => {
    const lengths = starts.map((s) => s.days).sort((a, b) => a - b)
    return starts.length ? Math.max(5, lengths[Math.floor(lengths.length * 0.95)] ?? 5) : 0
  }, [starts])
  const band = useMemo(() => bands(starts, ahead, target === null ? null : target - base), [starts, ahead, target, base])
  /** The day by which half of the runs that pass have done so. */
  const half = useMemo(() => {
    const d = starts.filter((s) => s.end === 'pass').map((s) => s.days).sort((a, b) => a - b)
    return d.length ? Math.ceil((d[(d.length - 1) >> 1] + d[d.length >> 1]) / 2) : null
  }, [starts])
  // Single runs to step through with the arrow keys: nine, from the worst end to the best.
  const examples = useMemo(() => {
    const sorted = [...starts].sort((a, b) => a.path.at(-1)! - b.path.at(-1)! || a.days - b.days)
    return sorted.length ? [...new Set(Array.from({ length: 9 }, (_, i) => sorted[Math.round((i / 8) * (sorted.length - 1))]))] : []
  }, [starts])
  const [lo, hi] = useMemo(() => {
    const v = [floor, ...(target === null ? [] : [target]), ...log.map((x) => x.balance), ...band.flatMap((q) => [base + q.low, base + q.high])], a = Math.min(...v), z = Math.max(...v), pad = (z - a) * 0.08 || 1
    return [a - pad, z + pad]
  }, [log, floor, target, band, base])
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null)
  const [[w, h], setSize] = useState([0, 0])
  /** What is pointed at: a day ahead or an entry, and a single run. x: where the note goes. */
  const [on, setOn] = useState<{ d?: number; i?: number; s?: Start; example?: number; x: number; y: number } | null>(null)
  const span = Math.max(1, now + ahead), X = (d: number) => L + (d / span) * (w - L - R), Y = (v: number) => T + ((hi - v) / (hi - lo)) * (h - T - B)
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setSize([Math.round(e.contentRect.width), Math.round(e.contentRect.height)]))
    o.observe(box.current!)
    return () => o.disconnect()
  }, [])
  useEffect(() => setOn(null), [starts, log])
  useEffect(() => {
    if (!w || !h) return
    const c = cv.current!, k = devicePixelRatio, g = c.getContext('2d')!
    c.width = w * k
    c.height = h * k
    g.scale(k, k)
    const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim()
    g.font = `12px ${css('--font-sans')}`
    const across = (v: number, color: string) => { g.strokeStyle = css(color); g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(w - R, Y(v)); g.stroke() }
    const path = (points: [number, number][]) => points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
    const marks = [floor, ...(target === null ? [] : [target])]
    g.textAlign = 'right'
    for (const v of niceAxis([lo, hi], h > 260 ? 6 : 4).ticks) {
      if (v < lo || v > hi || marks.some((m) => Math.abs(Y(m) - Y(v)) < 16)) continue
      across(v, '--color-neutral-800')
      g.fillStyle = css('--color-neutral-400')
      g.fillText($(v), L - 8, Y(v) + 4)
    }
    g.save()
    g.beginPath()
    g.rect(L, T - 6, w - L - R, h - T - B + 6)
    g.clip()
    if (band.length > 1) {
      g.fillStyle = css('--color-neutral-500')
      g.globalAlpha = 0.25
      g.beginPath()
      path([...band.map((q, d): [number, number] => [X(now + d), Y(base + q.high)]), ...band.map((q, d): [number, number] => [X(now + d), Y(base + q.low)]).reverse()])
      g.fill()
      g.globalAlpha = 1
      g.strokeStyle = css('--color-neutral-300')
      g.setLineDash([5, 4])
      g.lineWidth = 1.5
      g.beginPath()
      path(band.map((q, d) => [X(now + d), Y(base + q.mid)]))
      g.stroke()
      g.setLineDash([])
    }
    if (on?.s) {
      g.strokeStyle = css('--color-neutral-100')
      g.lineWidth = 1
      g.beginPath()
      path(on.s.path.slice(0, ahead + 1).map((v, d) => [X(now + d), Y(base + v)]))
      g.stroke()
    }
    g.restore()
    g.lineWidth = 1
    for (const [v, color, name] of [[target, '--up', 'target'], [floor, '--down', 'floor now']] as const) {
      if (v === null) continue
      across(v, color)
      g.fillStyle = css('--color-neutral-200')
      g.textAlign = 'right'
      g.fillText($(v), L - 8, Y(v) + 4)
      g.textAlign = 'left'
      g.fillText(name, w - R + 8, Y(v) + 4)
    }
    const upright = (x: number, color: string, dash: number[]) => { g.setLineDash(dash); g.strokeStyle = css(color); g.beginPath(); g.moveTo(x, T); g.lineTo(x, h - B); g.stroke(); g.setLineDash([]) }
    if (ahead) upright(X(now), '--color-neutral-600', [3, 3])
    if (half !== null && half <= ahead) {
      const text = props.rounds ? `half of this round's passes by day ${half}` : `half of passes by day ${half}`, wide = g.measureText(text).width
      upright(X(now + half), '--color-neutral-400', [])
      g.fillStyle = css('--color-neutral-200')
      g.textAlign = 'left'
      g.fillText(text, Math.max(L, Math.min(X(now + half) - wide / 2, w - wide - 4)), 12)
    }
    if (on && on.i === undefined && on.d !== undefined) upright(X(now + on.d), '--color-neutral-500', [2, 3])
    g.strokeStyle = g.fillStyle = css('--color-neutral-100')
    g.lineWidth = 2
    g.beginPath()
    path(log.map((x, i) => [X(past[i]), Y(x.balance)]))
    g.stroke()
    log.forEach((x, i) => { if (log.length < 40 || i === log.length - 1) { g.beginPath(); g.arc(X(past[i]), Y(x.balance), i === log.length - 1 ? 3.5 : 2.5, 0, 7); g.fill() } })
    g.fillStyle = css('--color-neutral-400')
    g.textAlign = 'left'
    const latest = log.at(-1)
    if (latest?.d) {
      const label = day(latest.d), x = Math.max(L, Math.min(X(now) - g.measureText(label).width / 2, w - R - g.measureText(label).width))
      g.fillText(label, x, h - 6)
      const first = log[0].d ? day(log[0].d) : 'round start'
      if (log.length > 1 && x - L > g.measureText(first).width + 14) g.fillText(first, L, h - 6)
      const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500].find((s) => ahead / s <= Math.max(3, (w - X(now)) / 90)) ?? 1000
      g.textAlign = 'center'
      for (let d = step; d <= ahead; d += step) if (X(now + d) - 24 > x + g.measureText(label).width + 8) g.fillText(`day ${d}`, Math.min(X(now + d), w - 24), h - 6)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [log, starts, floor, target, base, w, h, theme, on])
  const find = (e: React.MouseEvent): typeof on => {
    const r = cv.current!.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, d = ((x - L) / (w - L - R)) * span
    if (d <= now + 0.5 || !band.length) {
      const i = past.reduce((best, p, j) => (Math.abs(p - d) < Math.abs(past[best] - d) ? j : best), 0)
      return Math.abs(X(past[i]) - x) < 24 ? { i, x, y } : null
    }
    const at = Math.min(band.length - 1, Math.round(d - now))
    let best: Start | undefined, gap = 8
    for (const s of starts) {
      const v = s.path[at]
      if (v === undefined) continue
      const q = Math.abs(Y(base + v) - y)
      if (q < gap) [best, gap] = [s, q]
    }
    return { d: at, s: best, x, y }
  }
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') return setOn(null)
    const across = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, up = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0
    if ((!across && !up) || !band.length) return
    e.preventDefault()
    const d = Math.max(0, Math.min(band.length - 1, (on?.d ?? 0) + across * (e.shiftKey ? 5 : 1)))
    const example = up ? Math.max(0, Math.min(examples.length - 1, (on?.example ?? (up > 0 ? -1 : examples.length)) + up)) : on?.example
    setOn({ d, example, s: example === undefined ? undefined : examples[example], x: X(now + d), y: h / 2 })
  }
  const point = on?.i === undefined ? undefined : log[on.i], q = on?.i === undefined && on?.d !== undefined ? band[on.d] : undefined, run = on?.s
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={box} className="relative min-h-0 flex-1">
        <canvas ref={cv} tabIndex={0} role="img" aria-label="Your balance, then where the runs from today stood. Arrow keys: left and right move by a day, up and down show single runs."
          className="absolute inset-0 h-full w-full rounded-sm" onMouseMove={(e) => setOn(find(e))} onMouseLeave={() => setOn(null)} onKeyDown={key}
          onFocus={(e) => band.length && e.target.matches(':focus-visible') && setOn({ d: 0, x: X(now), y: h / 2 })} onBlur={() => setOn(null)} />
        <div aria-live="polite">
          {on && (point || q) && (
            <div className="pointer-events-none absolute z-10 rounded-md border border-neutral-700 bg-neutral-900 px-2.5 py-1.5 text-xs whitespace-nowrap text-neutral-100" style={{ top: Math.max(0, Math.min(on.y - 60, h - 110)), ...(on.x > w / 2 ? { right: w - on.x + 12 } : { left: on.x + 12 }) }}>
              {point && <>{point.d ? day(point.d) : 'Round start'}<br />Balance {$(point.balance)}{point.floor !== null && <><br />Floor {$(point.floor)}</>}</>}
              {q && <>After {on.d} trading {on.d === 1 ? 'day' : 'days'}<br />Middle {$(base + q.mid)}<br />8 of 10 between {$(base + q.low)} and {$(base + q.high)}</>}
              {run && <><br /><span className="text-neutral-300">One run, {run.d0 && `as from ${day(run.d0)}`}: {run.end === 'pass' ? props.good.toLowerCase() : run.end === 'fail' ? 'failed' : 'still open'} after {run.days} {run.days === 1 ? 'day' : 'days'} at {$(base + run.path.at(-1)!)}</span></>}
            </div>
          )}
        </div>
      </div>
      {band.length > 1 && <p className="pt-1 text-xs text-neutral-400">Shaded: 8 of 10 runs. Dashed: the middle one. A run that ended stays where it ended (passed ones at the target).</p>}
    </div>
  )
}
