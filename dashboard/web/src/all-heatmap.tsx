// How strategies move together, as a CSS grid. One row and column per strategy, in greys.
import { memo, useState } from 'react'
import { correlation, strength, type Compare, type Win } from './all-data'

/** Lighter is closer. Opposite pairs get an outline instead, so no colour is needed. */
const shade = (v: number) => (v >= 0 ? { background: `color-mix(in srgb, var(--color-neutral-100) ${Math.round(4 + v * 0.96)}%, var(--color-neutral-900))` } : { boxShadow: `inset 0 0 0 1px color-mix(in srgb, var(--color-neutral-100) ${Math.round(20 + Math.min(80, -v * 2))}%, var(--color-neutral-900))` })

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-400">
      {[0, 20, 40, 70, 90, 100].map((v) => <span key={v} className="inline-flex items-center gap-1"><span className="size-3 border border-neutral-700" style={shade(v)} />{v}%</span>)}
      <span className="inline-flex items-center gap-1"><span className="size-3" style={shade(-30)} />opposite</span>
    </div>
  )
}
const Grid = memo(function Grid(props: { data: Compare; w: Win; order: number[] }) {
  const { data, w, order } = props
  return order.map((i) => order.map((j) => <span key={`${i}-${j}`} data-i={i} data-j={j} style={shade(correlation(data, w, i, j))} />))
})

export function CorrelationMap(props: { data: Compare; w: Win; order: number[]; selected: number; onPick: (id: string) => void }) {
  const { data, w, order, selected } = props
  const [at, setAt] = useState<[number, number] | null>(null)
  const n = order.length, row = 13, mark = order.indexOf(selected), name = (i: number) => data.rows[i].name
  const v = at && correlation(data, w, at[0], at[1])
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="min-h-4 text-neutral-200">{at ? <>{name(at[0])} <span className="text-neutral-500">and</span> {name(at[1])}: <span className="tabular-nums">{v}%, {strength(v!)}</span></> : <span className="text-neutral-400">Point at a square to read it. Click one to make that row the main strategy.</span>}</p>
        <Legend />
      </div>
      <div className="flex gap-2">
        <div className="w-40 shrink-0 xl:w-52">
          {order.map((i) => (
            <div key={i} title={name(i)} style={{ height: row, lineHeight: `${row}px` }} className={'truncate text-right text-[11px] ' + (i === selected || i === at?.[0] ? 'font-semibold text-neutral-50' : 'text-neutral-400')}>{name(i)}</div>
          ))}
        </div>
        <div className="relative min-w-0 flex-1" style={{ maxWidth: n * 17 }}>
          <div
            role="img" aria-label="How closely every two strategies move together. The list on the right has the same numbers for the main strategy."
            className="grid cursor-pointer gap-px" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, gridAutoRows: row - 1 }}
            onMouseMove={(e) => { const d = (e.target as HTMLElement).dataset; if (d.i) setAt([Number(d.i), Number(d.j)]) }}
            onMouseLeave={() => setAt(null)}
            onClick={(e) => { const d = (e.target as HTMLElement).dataset; if (d.i) props.onPick(data.rows[Number(d.i)].id) }}
          >
            <Grid data={data} w={w} order={order} />
          </div>
          {mark >= 0 && <div className="pointer-events-none absolute inset-x-[-2px] border border-neutral-50" style={{ top: mark * row - 2, height: row + 3 }} />}
        </div>
      </div>
    </div>
  )
}
