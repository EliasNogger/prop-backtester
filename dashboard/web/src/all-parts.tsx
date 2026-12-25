// Small parts shared by Compare, Stage plan, Forward test, Saved runs and Rules.
import { FIRST } from './last-day'
import type { ReactNode } from 'react'
import { useApp } from './app'
import { useGet } from './api'
import { WINS, type Compare, type Win } from './all-data'
import { INPUT } from './components/fields'
import { Segmented } from './components/ui'

export const TABLE = 'w-full border-separate border-spacing-0 text-xs tabular-nums'
export const HEAD = 'sticky top-0 z-10 border-b border-neutral-700 bg-neutral-900 px-2 py-1.5 align-bottom font-normal text-neutral-400 '
export const CELL = 'border-b border-neutral-800 px-2 py-1 '
export const SELECT = INPUT.replace('w-full', 'max-w-full').replace('py-1', 'py-0.5').replace('text-sm', 'text-xs')
export const LINK = 'underline decoration-neutral-600 underline-offset-4 hover:text-neutral-50 hover:decoration-neutral-300'
export const BUTTON = 'rounded-md border border-neutral-600 px-2 py-0.5 text-xs whitespace-nowrap text-neutral-200 hover:border-neutral-400 hover:text-neutral-50 disabled:opacity-40'

export function Pick<T extends string>(props: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; hidden?: boolean }) {
  return (
    <label className="inline-flex max-w-full items-center gap-2 whitespace-nowrap text-neutral-400">
      {!props.hidden && props.label}
      <select aria-label={props.label} className={SELECT} value={props.value} onChange={(e) => props.onChange(e.target.value as T)}>
        {props.options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  )
}
const SHORT: Record<Win, string> = { r: '2024–26', e: '2020–23', n: '2023–26', m: '2020–22', o: `${FIRST.slice(0, 4)}–19`, t: 'All years' }
export const Years = (props: { data: Compare; value: Win; onChange: (w: Win) => void; only?: Win[] }) => (
  <Segmented label="Years" value={props.value} onChange={props.onChange} options={(props.only ?? WINS).map((w) => ({ value: w, label: props.only && w === 't' ? '2020–26' : SHORT[w], title: props.data.win[w][2] }))} />
)

/** From a bad to a good year as a line, with the usual one as a dot, on a shared scale with zero marked. */
export function RangeBar(props: { lo: number; mid: number; hi: number; min: number; max: number; strong?: boolean; label: string }) {
  const all = props.max - props.min || 1, X = (v: number) => `${((v - props.min) / all) * 100}%`
  return (
    <span role="img" aria-label={props.label} title={props.label} className="relative block h-4 w-full min-w-28">
      <span className="absolute inset-y-0 w-px bg-neutral-600" style={{ left: X(0) }} />
      <span className="absolute top-[7px] h-0.5 bg-neutral-500" style={{ left: X(Math.min(props.lo, props.hi)), width: `${(Math.abs(props.hi - props.lo) / all) * 100}%` }} />
      <span className={'absolute top-1 size-2 -translate-x-1/2 rounded-full ' + (props.strong ? 'bg-neutral-50' : 'bg-neutral-400')} style={{ left: X(props.mid) }} />
    </span>
  )
}
/** Every strategy of the menu in its families, inside each the highest profit factor over all years first. */
export function StrategyOptions(props: { mark?: (id: string) => string }) {
  const { catalog } = useApp(), pf = useGet<Record<string, number | null>>('/api/pf'), of = (id: string) => (pf.status === 'done' ? pf.data[id] ?? null : null)
  return catalog.groups.map((g) => (
    <optgroup key={g} label={g}>
      {catalog.strategies.filter((s) => s.group === g).sort((a, b) => (of(b.id) ?? -1) - (of(a.id) ?? -1))
        .map((s) => <option key={s.id} value={s.id}>{s.name}{of(s.id) !== null && `, PF ${of(s.id)!.toFixed(2)}`}{props.mark?.(s.id)}</option>)}
    </optgroup>
  ))
}
export function Facts(props: { rows: (readonly [string, ReactNode])[]; label: string }) {
  return (
    <dl aria-label={props.label} className="text-sm">
      {props.rows.map(([k, v]) => (
        <div key={k} className="grid grid-cols-[9.5rem_minmax(0,1fr)] gap-3 border-b border-neutral-800 py-1.5 last:border-0">
          <dt className="text-neutral-400">{k}</dt>
          <dd className="text-neutral-200">{v}</dd>
        </div>
      ))}
    </dl>
  )
}
