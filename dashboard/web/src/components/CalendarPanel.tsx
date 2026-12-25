// Every month and year of the account as a table of coloured cells.
import { memo, useMemo } from 'react'
import { useApp } from '../app'
import { fmtSignedPct } from '../format'
import { calendarGrid, divergingColor, type BenchmarkLabels } from '../transform'
import type { CalendarReturns } from '../types'
import { Panel } from './ui'

const NAMES = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
const STRIPES = 'repeating-linear-gradient(135deg, color-mix(in srgb, var(--color-neutral-950) 45%, transparent) 0 2px, transparent 2px 6px)'
const part = (partial: boolean) => (partial ? STRIPES : undefined)

export const CalendarPanel = memo(function CalendarPanel({ calendar, benchmark, showBenchmark }: { calendar: CalendarReturns; benchmark: BenchmarkLabels; showBenchmark: boolean }) {
  const { years, bound } = useMemo(() => calendarGrid(calendar), [calendar]), dark = useApp().theme === 'dark'
  // White numbers cannot be read on the strongest green of the dark theme, so its colours stop earlier.
  const most = dark ? bound / 0.65 : bound, colour = (v: number) => divergingColor(v, most)
  const total = (what: string, v: number, partial: boolean, ink: string) => <td title={`${what}: ${fmtSignedPct(v, 2)}${partial ? ', part of the year' : ''}`} className={`rounded-sm pl-2 text-right font-medium ${ink}`} style={{ backgroundImage: part(partial) }}>{fmtSignedPct(v)}</td>
  return (
    <Panel title="Month by month">
      <div className="@container">
        <table className="w-full table-fixed border-separate border-spacing-0.5 text-center text-xs @max-3xl:text-[11px] @max-3xl:tracking-tight">
          <colgroup><col className="w-10" />{NAMES.map((m) => <col key={m} />)}<col className="w-16" />{showBenchmark && <col className="w-16" />}</colgroup>
          <thead className="text-neutral-400"><tr><td />{NAMES.map((m) => <th key={m} className="font-normal">{m}</th>)}<th className="text-right font-normal">Year</th>{showBenchmark && <th className="text-right font-normal">{benchmark.short}</th>}</tr></thead>
          <tbody>
            {years.map((y) => (
              <tr key={y.year} className="h-8">
                <th className="text-left font-normal text-neutral-400">{y.year}</th>
                {y.months.map((m, i) => m === null ? <td key={i} /> : (
                  <td key={i} className="rounded-sm text-neutral-50" title={`${NAMES[i]} ${y.year}: ${fmtSignedPct(m.value, 2)}${m.partial ? ', part of the month' : ''}`} style={{ backgroundColor: colour(m.value), backgroundImage: part(m.partial) }}>
                    {fmtSignedPct(m.value).replace('%', '')}<span className="@max-3xl:hidden">%</span>
                  </td>
                ))}
                {total(`${y.year}`, y.strategy, y.partial, y.strategy < 0 ? 'text-red-300' : 'text-emerald-300')}
                {showBenchmark && total(`${y.year}, ${benchmark.phrase}`, y.benchmark, y.partial, 'text-neutral-400')}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 flex flex-wrap items-center gap-2 text-xs text-neutral-400">
          {fmtSignedPct(-bound)}<span className="h-2 w-40 rounded-sm" style={{ background: `linear-gradient(90deg, ${[-1, -0.5, 0, 0.5, 1].map((k) => colour(k * bound))})` }} />{fmtSignedPct(bound)}
          <span className="ml-3 h-3 w-5 rounded-sm bg-neutral-700" style={{ backgroundImage: STRIPES }} />only part of it is in this period
        </p>
      </div>
    </Panel>
  )
})
