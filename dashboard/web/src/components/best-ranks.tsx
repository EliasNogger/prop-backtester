// Older against later years: the best of the pick years on the left, where each ended among all of them in the judge years on the right.
import { useEffect, useRef, useState } from 'react'
import { pc, usd } from '../app'
import type { Figures, Goal, Split } from '../best-core'
import { NAMES, spread, wording, type Ranked } from './best-math'

export type RankRow = Ranked & { name: string; settings: string; pick: Figures; judge: Figures }
const ROW = 34, TOP = 26, RIGHT = 150

/** A long name on two lines, cut with an ellipsis when even two are not enough. */
function lines(name: string, max: number): string[] {
  if (name.length <= max) return [name]
  const space = name.lastIndexOf(' ', max), at = space > max / 2 ? space : max, rest = name.slice(at).trim()
  return [name.slice(0, at).trim(), rest.length > max ? rest.slice(0, max - 1).trim() + '…' : rest]
}

export function Ranks({ rows, k, n, goal, split, instant, chosen, onPick }: { rows: RankRow[]; k: number; n: number; goal: Goal; split: Split; instant: boolean; chosen: string | null; onPick: (s: string) => void }) {
  const names = NAMES[split]
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(0), [at, setAt] = useState<string | null>(null)
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)))
    o.observe(box.current!)
    return () => o.disconnect()
  }, [])
  const figure = (f: Figures) => (goal === 'money' ? usd(f.mid) : goal === 'safe' ? `${pc(f.lost)} lose` : pc(f.pass))
  const name = Math.min(400, Math.round(w * 0.42)), left = name + 70, right = w - RIGHT, rows_ = rows.length, h = TOP + ROW * rows_ + 6
  const mid = (i: number) => TOP + ROW * i + ROW / 2
  // Rank 1 stands level with the first line on the left, the last rank with the last line.
  const y = (rank: number) => mid(0) + ((rank - 1) / Math.max(1, n - 1)) * (mid(rows_ - 1) - mid(0))
  const byAfter = [...rows].sort((a, b) => a.after - b.after), labels = spread(byAfter.map((r) => y(r.after)), 17, TOP + 8, h - 8)
  const labelY = new Map(byAfter.map((r, i) => [r.s, labels[i]])), edge = (y(k) + y(k + 1)) / 2
  const shown = rows.find((r) => r.s === at)
  return (
    <div ref={box} className="relative w-full">
      {w > 0 && (
        <svg width={w} height={h} className="block text-xs tabular-nums" role="group" aria-label={`The ${k} best of ${names.pick} and where each ended in ${names.judge}`}>
          <text x={name} y="12" textAnchor="end" fill="var(--color-neutral-400)">{names.pick}, best first</text>
          <text x={w} y="12" textAnchor="end" fill="var(--color-neutral-400)">{names.judge}, place of {n}</text>
          {Array.from({ length: n }, (_, i) => <line key={i} x1={right - 3} x2={right + 3} y1={y(i + 1)} y2={y(i + 1)} stroke="var(--color-neutral-700)" />)}
          <line x1={right - 40} x2={right + 10} y1={edge} y2={edge} stroke="var(--color-neutral-600)" strokeDasharray="3 3" />
          {[...rows].sort((a, b) => Number(a.after <= k) - Number(b.after <= k)).map((r) => {
            const i = r.before - 1, stays = r.after <= k, on = r.s === chosen || r.s === at, ly = labelY.get(r.s)!
            const strong = stays || on ? 'var(--color-neutral-100)' : 'var(--color-neutral-400)', stroke = stays || on ? 'var(--color-neutral-200)' : 'var(--color-neutral-700)'
            const text = lines(r.name, Math.max(10, Math.floor((name - 26) / 6.4)))
            return (
              <g key={r.s} role="button" tabIndex={0} className="cursor-pointer outline-none" aria-pressed={r.s === chosen}
                aria-label={`${r.name}: place ${r.before} in ${names.pick} with ${figure(r.pick)}, place ${r.after} of ${n} in ${names.judge} with ${figure(r.judge)}. Open it above`}
                onMouseEnter={() => setAt(r.s)} onMouseLeave={() => setAt(null)} onFocus={() => setAt(r.s)} onBlur={() => setAt(null)}
                onClick={() => onPick(r.s)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(r.s) } }}>
                <rect x="0" y={mid(i) - ROW / 2} width={left} height={ROW} rx="4" fill={on ? 'var(--color-neutral-800)' : 'transparent'} stroke={r.s === at ? 'var(--color-neutral-400)' : r.s === chosen ? 'var(--color-neutral-600)' : 'none'} />
                <text x="8" y={mid(i) + 4} fill="var(--color-neutral-400)">{r.before}</text>
                {text.map((t, j) => <text key={j} x={name} y={mid(i) + 4 + (j - (text.length - 1) / 2) * 13} textAnchor="end" fill={strong} fontWeight={stays ? 600 : 400}>{t}</text>)}
                <text x={left - 10} y={mid(i) + 4} textAnchor="end" fill={strong}>{figure(r.pick)}</text>
                <path d={`M${left + 4} ${mid(i)} C ${(left + right) / 2} ${mid(i)}, ${(left + right) / 2} ${y(r.after)}, ${right} ${y(r.after)}`} fill="none" stroke={stroke} strokeWidth={stays || on ? 2 : 1} />
                <circle cx={left + 4} cy={mid(i)} r="3" fill={stroke} />
                <circle cx={right} cy={y(r.after)} r="3.5" fill={strong} />
                <path d={`M${right + 4} ${y(r.after)} L ${right + 14} ${ly}`} fill="none" stroke={stroke} />
                <rect x={right + 14} y={ly - 9} width={RIGHT - 14} height="17" fill="transparent" />
                <text x={right + 18} y={ly + 4} fill={strong} fontWeight={stays ? 600 : 400}>{r.after}<tspan dx="10">{figure(r.judge)}</tspan></text>
              </g>
            )
          })}
        </svg>
      )}
      {shown && (
        <div className="pointer-events-none absolute z-10 w-72 rounded-md border border-neutral-700 bg-neutral-900 px-2.5 py-1.5 text-xs text-neutral-100" style={{ left: Math.min(left + 24, w - 290), top: Math.min(mid(shown.before - 1) + 12, h - 110) }}>
          <p className="font-semibold">{shown.name}</p>
          <p className="text-neutral-400">{shown.settings}</p>
          {([[names.pick, shown.pick, shown.before], [names.judge, shown.judge, shown.after]] as const).map(([years, f, place]) => <p key={years}>{years}: place {place}, {usd(f.mid)} a year, {pc(f.pass)} {wording(instant).column.toLowerCase()}, {pc(f.lost)} losing years</p>)}
        </div>
      )}
    </div>
  )
}
