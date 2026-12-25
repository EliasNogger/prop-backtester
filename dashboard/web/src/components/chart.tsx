// What the graphs share. These are functions that give Recharts its own elements, because it only looks at its direct children.
import { ReferenceArea, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts'
import { day } from '../app'
import { fmtMoney, fmtNum, fmtPct } from '../format'
import { AXIS_TICK, COLORS, TOOLTIP_STYLE } from '../theme'

export const asNumber = (v: unknown) => (typeof v === 'number' ? v : null)
export const moneyTip = (v: unknown) => fmtMoney(asNumber(v)), pctTip = (v: unknown) => fmtPct(asNumber(v), 2), numTip = (v: unknown) => fmtNum(asNumber(v))

/** "2020-03-02" -> "Mar 2020". */
export const monthName = (d: string) => new Date(d + 'T12:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
/** The rows where a new month, quarter, half or year begins, at most `most` of them, and how to write them. */
export function dateTicks(dates: readonly string[], most = 8): { at: number[]; format: (d: string) => string } {
  const month = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1
  for (const step of [1, 2, 3, 6, 12, 24, 36, 60]) {
    const at = dates.flatMap((d, i) => (i ? Math.floor(month(d) / step) !== Math.floor(month(dates[i - 1]) / step) : month(d) % step === 0 && d.slice(8) < '06') ? [i] : [])
    if (at.length <= most && (at.length || step === 60)) return { at, format: step < 12 ? monthName : (d) => d.slice(0, 4) }
  }
  return { at: [], format: monthName }
}
/** The x axis of a chart over dates. With its rows, the labels sit where months, quarters or years begin. */
export function dateAxis(rows?: readonly { date: string }[]) {
  const t = rows && dateTicks(rows.map((r) => r.date))
  return <XAxis dataKey="date" ticks={t?.at.length ? t.at.map((i) => rows![i].date) : undefined} tick={AXIS_TICK} tickFormatter={t?.format ?? monthName} interval={t ? 'equidistantPreserveStart' : undefined} minTickGap={t ? 12 : 56} stroke={COLORS.axis} tickLine={false} tickMargin={6} />
}
/** Round ticks around the values, and a domain that holds them all. */
export function niceAxis(values: readonly (number | null | undefined)[], target = 5): { domain: [number, number]; ticks: number[] } {
  let lo = Infinity, hi = -Infinity
  for (const v of values) if (typeof v === 'number' && Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v) }
  if (lo > hi) return { domain: [0, 1], ticks: [0, 1] }
  if (lo === hi) { lo -= Math.abs(lo) * 0.05 || 1; hi += Math.abs(hi) * 0.05 || 1 }
  const raw = (hi - lo) / target, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw * 0.999)!
  // A little beyond the last tick is fine: one more tick for it would leave the graph half empty.
  const a = Math.floor(lo / step + 0.3), z = Math.ceil(hi / step - 0.3)
  const ticks = Array.from({ length: z - a + 1 }, (_, i) => Number(((a + i) * step).toPrecision(12)) || 0)
  return { domain: [Math.min(lo, ticks[0]), Math.max(hi, ticks[ticks.length - 1])], ticks }
}
/** Dollars on an axis: $950, $12.5k, $1.2M. */
export const shortMoney = (v: number) => {
  const a = Math.abs(v), s = v < 0 ? '−$' : '$'
  return a >= 1e6 ? `${s}${Number((a / 1e6).toFixed(2))}M` : a >= 1e4 ? `${s}${Number((a / 1e3).toFixed(1))}k` : `${s}${Number(a.toFixed(0)).toLocaleString('en-US')}`
}


/** The axis on the left, equally wide everywhere so that graphs above each other line up. */
export function valueAxis(write: (v: number) => string, { domain = ['auto', 'auto'], ticks, width = 58, log = false }: { domain?: [number | 'auto', number | 'auto']; ticks?: number[]; width?: number; log?: boolean } = {}) {
  return <YAxis domain={domain} ticks={ticks} width={width} scale={log ? 'log' : 'auto'} allowDataOverflow={log} tickFormatter={write} tick={AXIS_TICK} tickMargin={6} tickLine={false} axisLine={false} />
}
export function tooltip(write: (v: unknown) => string, title?: (at: unknown) => string) {
  const usual = (at: unknown) => (/^\d{4}-\d\d-\d\d$/.test(`${at}`) ? day(`${at}`) : `${at ?? ''}`)
  return <Tooltip formatter={write} labelFormatter={title ?? usual} cursor={{ stroke: COLORS.axis }} isAnimationActive={false} {...TOOLTIP_STYLE} />
}
export const zeroLine = () => <ReferenceLine y={0} strokeDasharray="2 3" stroke={COLORS.exitBand} />
/** Shades the last 30% of the days. */
export function oosMarks(rows: readonly { date: string }[], first: number, named: boolean) {
  const from = rows[first]?.date
  return from === undefined ? null : [
    <ReferenceArea key="area" x1={from} x2={rows.at(-1)!.date} fill={COLORS.oos} fillOpacity={0.07} stroke="none" />,
    <ReferenceLine key="line" x={from} stroke={COLORS.split} strokeDasharray="4 3" label={named ? { fill: COLORS.tick, fontSize: 12, position: 'insideTopLeft', value: `last 30%, from ${day(from)}` } : undefined} />,
  ]
}
