// Filter tester: what one rule on the market, the day or the trade does to the chosen strategy, next to its neighbouring values and no filter at all.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis } from 'recharts'
import { pc, usd, useApp, wholeDays } from '../app'
import { calcSet } from '../calc'
import { asNumber, niceAxis, valueAxis } from '../components/chart'
import { INPUT } from '../components/fields'
import { AsyncNotice, Panel, Segmented } from '../components/ui'
import { basePeriods, clock, entryTags, judge, NUMBERS, overall, ruleName, span, statsIn, thresholds, valued, verdict, WEEKDAYS, inPeriod, type Features, type Filter, type NumberId, type Prop, type PropSet, type SetId, type Stats, type Trade, type Valued } from '../filter-core'
import type { Ask } from '../filter-worker'
import { none, pf, sizeNote, TABLE, TD, TH, useData } from '../filter-parts'
import { AXIS_TICK, COLORS, TOOLTIP_STYLE } from '../theme'

type Id = NumberId | SetId
type Choice = { id: Id; num: Partial<Record<NumberId, { dir: 'above' | 'below'; at: number }>>; keep: Record<SetId, number[]> }
// Kept while the pages are switched.
let last: Choice = { id: 'adx', num: {}, keep: { weekday: [1, 2, 3, 4, 5], side: [1], pd: [1], on: [1] } }
const isSet = (id: Id): id is SetId => id in MEMBERS
const MEMBERS: Record<SetId, [number, string][]> = { weekday: WEEKDAYS.map((d, i) => [i + 1, d]), side: [[1, 'Long'], [-1, 'Short']], pd: [[1, 'Above'], [0, 'Inside'], [-1, 'Below']], on: [[1, 'Above'], [0, 'Inside'], [-1, 'Below']] }
const SETS: Record<SetId, { name: string; each: string }> = { weekday: { name: 'Weekday', each: 'each weekday alone' }, side: { name: 'Long or short', each: 'each side alone' }, pd: { name: "Previous day's range", each: "above, inside and below the previous day's range" }, on: { name: 'Overnight range', each: 'above, inside and below the overnight range' } }
const filterOf = (c: Choice): Filter => (isSet(c.id) ? { id: c.id, keep: c.keep[c.id] } : { id: c.id, dir: c.num[c.id]?.dir ?? 'above', at: c.num[c.id]?.at ?? NUMBERS[c.id].at })
const round = (v: number) => Number(v.toFixed(4))
type Rule = { name: string; label: string; filter: Filter | null; chosen?: boolean }

/** Graph lines of the periods: told apart by shade and dashes. */
const LOOKS = [{ stroke: 'var(--color-neutral-100)', w: 2 }, { stroke: 'var(--color-neutral-500)', w: 2 }, { stroke: 'var(--color-neutral-200)', w: 1.5, dash: '6 4' }, { stroke: 'var(--color-neutral-400)', w: 1.5, dash: '2 3' }, { stroke: 'var(--color-neutral-600)', w: 2, dash: '9 3 2 3' }]
const BARS = [100, 600, 400, 500, 700].map((n) => `var(--color-neutral-${n})`)
const short = (name: string) => name.split(',')[0]

export default function Filters() {
  const { info, set, period, plan } = useApp()
  const { state, data, m } = useData(set.s)
  const [choice, setChoice] = useState(last)
  const change = (c: Choice) => setChoice((last = c))
  const trades = useMemo(() => (data ? valued(info, set, data.trades) : null), [data, info, set.sz, set.risk, set.slip]) // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = filterOf(choice), key = JSON.stringify(chosen)

  const rules = useMemo(() => {
    const f: Filter = JSON.parse(key), out: Rule[] = [{ name: 'none', label: 'No filter', filter: null }]
    const add = (filter: Filter, label: string, on = false) => out.push({ name: JSON.stringify(filter), label, filter, chosen: on })
    if ('keep' in f) {
      const members = MEMBERS[f.id]
      if (f.keep.length !== 1 && f.keep.length !== members.length) add(f, ruleName(f), true)
      for (const [v, n] of members) add({ id: f.id, keep: [v] }, `${n} only`, f.keep.length === 1 && f.keep[0] === v)
    } else {
      const step = NUMBERS[f.id].step
      for (const k of [-2, -1, 0, 1, 2]) { const g = { ...f, at: round(f.at + k * step) }; add(g, ruleName(g), k === 0) }
    }
    return out
  }, [key])

  const prop = usePropNumbers(rules, data?.features ?? null, data?.trades ?? null)
  if (!data || !m || !trades) return <div className="p-5"><AsyncNotice state={state} what="the market readings" errorTitle="The market readings could not be loaded" /></div>

  const B = basePeriods(info), columns = B.some((p) => p.id === period.id) ? B : [...B, period]
  const told = verdict(m, chosen, trades, info, period)
  const kept = (f: Filter | null) => (f ? trades.filter((t) => judge(m, f, t) !== 'drop') : trades)
  const rows = [...rules.map((r) => ({ ...r, trades: kept(r.filter) })), { name: 'removed', label: 'Removed by the chosen rule', filter: null, chosen: false, trades: told.removed }]
    .map((r) => ({ ...r, in: statsIn(r.trades, info, period), per: columns.map((p) => statsIn(r.trades, info, p)) }))
  const live = set.acc === 'live', money = !live && plan.priced !== false, back = !!(plan.inst || plan.instant), [a, z] = span(info, period)
  const line = (r: (typeof rows)[number]) => (r.chosen ? 'bg-neutral-800 font-medium text-neutral-50 ' : r.name === 'removed' ? 'text-neutral-400 ' : '')
  const label = 'sticky left-0 !whitespace-normal min-w-36 '
  const stick = (r: (typeof rows)[number]) => (r.chosen ? 'bg-neutral-800 ' : 'bg-neutral-900 ')

  return (
    <div className="mx-auto w-full max-w-[1680px] space-y-4 p-4">
      <section className="surface rounded-md border border-neutral-800 px-5 py-4">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <label className="block">
            <span className="mb-1 block text-xs text-neutral-400">Filter</span>
            <select className={INPUT + ' !w-72'} value={choice.id} onChange={(e) => change({ ...choice, id: e.target.value as Id })}>
              {Object.entries(NUMBERS).map(([id, n]) => <option key={id} value={id}>{n.name}</option>)}
              {Object.entries(SETS).map(([id, x]) => <option key={id} value={id}>{x.name}</option>)}
            </select>
          </label>
          {'keep' in chosen ? (
            <div role="group" aria-label="Trades taken" className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-neutral-400">Take</span>
              {MEMBERS[chosen.id].map(([v, n]) => {
                const on = chosen.keep.includes(v)
                return (
                  <button key={v} type="button" aria-pressed={on} onClick={() => change({ ...choice, keep: { ...choice.keep, [chosen.id]: on ? chosen.keep.filter((x) => x !== v) : [...chosen.keep, v].sort() } })}
                    className={'rounded border px-2.5 py-1 ' + (on ? 'border-neutral-400 bg-neutral-800 text-neutral-50' : 'border-neutral-700 text-neutral-500 line-through hover:text-neutral-100')}>{n}</button>
                )
              })}
            </div>
          ) : (
            <>
              <Segmented label="Direction" value={chosen.dir} options={chosen.id === 'time' ? [{ value: 'above', label: 'From' }, { value: 'below', label: 'Before' }] : [{ value: 'above', label: 'Above' }, { value: 'below', label: 'Below' }]}
                onChange={(dir) => change({ ...choice, num: { ...choice.num, [chosen.id]: { dir, at: chosen.at } } })} />
              <Threshold id={chosen.id} at={chosen.at} onChange={(at) => change({ ...choice, num: { ...choice.num, [chosen.id]: { dir: chosen.dir, at } } })} />
            </>
          )}
        </div>
        <ul className="mt-3 max-w-[100ch] space-y-0.5">
          {told.lines.map((l) => <li key={l.text} className={l.strong ? 'text-neutral-50' : 'text-neutral-400'}>{l.text}</li>)}
        </ul>
      </section>

      <div className="grid items-start gap-4 2xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Panel title="Profit factor, period by period" subtitle="Every stretch of years on its own. Small figure: trades. Grey: under 30, too few.">
          <div className="overflow-x-auto">
            <table className={TABLE}>
              <thead><tr><th className={TH + ' sticky left-0 bg-neutral-900'}>Rule</th>{columns.map((p) => <th key={p.id} className={TH}>{short(p.name)}{p.id === period.id && <span className="block font-normal text-neutral-500">chosen</span>}</th>)}</tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.name} className={line(r)}>
                    <td className={TD + ' ' + label + stick(r)}>{r.label}</td>
                    {r.per.map((s, i) => <td key={columns[i].id} className={TD}>{s.n < 30 ? <span className="text-neutral-500">{s.pf?.toFixed(2) ?? '—'}</span> : pf(s.pf)}<span className="ml-1.5 text-xs text-neutral-500">{s.n.toLocaleString('en-US')}</span></td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title={`In ${period.name}`} subtitle={`${sizeNote(info, set)}${live ? '' : ` Prop columns: ${plan.name} at the size in the sidebar, one account started on every trading day. Neighbouring days share most of their trades, so the pass chance can jump 10 to 25 points by chance: trust the profit factors above more.`}`}>
          <div className={'overflow-x-auto transition-opacity ' + (prop.busy ? 'opacity-70' : '')}>
            <table className={TABLE}>
              <thead><tr>
                <th className={TH + ' sticky left-0 bg-neutral-900'}>Rule</th><th className={TH}>Trades a year</th><th className={TH}>Average trade</th><th className={TH}>Deepest drop</th><th className={TH} title="Longest stretch of calendar days without a trade">Longest gap</th>
                {!live && <><th className={TH + ' border-l border-l-neutral-700'}>{back ? 'Price back' : 'Pass'}</th><th className={TH} title="Median trading days of the accounts that got there">Days to pass</th>{money && <th className={TH} title="Median of every 12 months, payouts minus all fees">Usual 12 months</th>}</>}
              </tr></thead>
              <tbody>
                {rows.map((r) => {
                  const s: Stats = r.in, p = r.name === 'removed' ? null : prop.got.get(r.name)
                  const wait = r.name === 'removed' ? none : p === undefined ? <span className="text-neutral-500">…</span> : none
                  return (
                    <tr key={r.name} className={line(r)}>
                      <td className={TD + ' ' + label + stick(r)}>{r.label}</td>
                      <td className={TD} title={`${s.n} trades from ${a} to ${z}`}>{s.n ? Math.round(s.tpy) : 0}</td>
                      <td className={TD}>{s.avg === null ? none : <span className={s.avg < 0 ? 'text-red-300' : ''}>{usd(s.avg, true)}</span>}</td>
                      <td className={TD}>{s.n ? usd(s.drop) : none}</td>
                      <td className={TD}>{Math.round(s.gap)} days</td>
                      {!live && <>
                        <td className={TD + ' border-l border-l-neutral-700'}>{p ? pc(p.pass) : wait}</td>
                        <td className={TD}>{p ? (p.days === null ? <span className="text-neutral-500">no passes</span> : wholeDays(p.days)) : wait}</td>
                        {money && <td className={TD}>{p && p.mid !== null ? <span className={p.mid < 0 ? 'text-red-300' : p.mid > 0 ? 'text-emerald-300' : ''}>{usd(p.mid, true)}</span> : wait}</td>}
                      </>}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {prop.error && <p role="alert" className="mt-2 text-red-300">The prop numbers could not be worked out: {prop.error}</p>}
          {!live && prop.busy && !prop.error && <p role="status" className="mt-2 text-xs text-neutral-400">Working out the prop numbers…</p>}
          {!live && [...prop.got.values()].some((p) => p === null) && <p className="mt-2 text-xs text-neutral-400">A dash: fewer than 5 trading days with a trade are left.</p>}
        </Panel>
      </div>

      <Graph trades={trades} chosen={chosen} />
      <p className="max-w-[90ch] text-xs text-neutral-500">
        There is no search for the best value on purpose: trying many values until one looks good mostly finds luck. A value is worth something when its neighbours do about as well, in every period.
        Daily readings come from sessions finished before the day of the trade, the readings at the entry from prices up to that minute; the opening gap counts only for entries from 09:30 New York. Nothing here changes the strategy.
      </p>
    </div>
  )
}

function Threshold({ id, at, onChange }: { id: NumberId; at: number; onChange: (v: number) => void }) {
  const step = NUMBERS[id].step, [text, setText] = useState<string | null>(null)
  const button = 'w-8 rounded border border-neutral-700 py-1 text-neutral-300 hover:border-neutral-500 hover:text-neutral-50'
  return (
    <div>
      <span className="mb-1 block text-xs text-neutral-400">{id === 'time' ? 'Time' : 'Value'}</span>
      <div className="flex items-center gap-1.5">
        <button type="button" aria-label="Lower" className={button} onClick={() => onChange(round(at - step))}>−</button>
        {id === 'time'
          ? <input type="time" aria-label="Time" className={INPUT + ' !w-28 text-center'} value={clock(at)} onChange={(e) => { const [h, mm] = e.target.value.split(':').map(Number); if (Number.isFinite(mm)) onChange(h * 60 + mm - (h >= 18 ? 1440 : 0)) }} />
          : <input type="number" aria-label="Value" step="any" className={INPUT + ' !w-24 text-center'} value={text ?? String(at)} onBlur={() => setText(null)}
              onChange={(e) => { setText(e.target.value); const v = Number(e.target.value); if (e.target.value.trim() && Number.isFinite(v)) onChange(v) }} />}
        <button type="button" aria-label="Higher" className={button} onClick={() => onChange(round(at + step))}>+</button>
      </div>
    </div>
  )
}

/** Profit factor of every period against the threshold, or against each member of a set. */
function Graph({ trades, chosen }: { trades: Valued[]; chosen: Filter }) {
  const { info, set } = useApp(), { m } = useData(set.s), B = basePeriods(info)
  const id = chosen.id, dir = 'dir' in chosen ? chosen.dir : null
  const points = useMemo(() => {
    if (!m) return []
    const at = (f: Filter) => {
      const kept = trades.filter((t) => judge(m, f, t) !== 'drop')
      const per = B.map((p) => statsIn(kept, info, p))
      return { ...Object.fromEntries(per.map((s, i) => [`p${i}`, s.n >= 20 ? s.pf : null])), ...Object.fromEntries(per.map((s, i) => [`n${i}`, s.n])), n: overall(kept, info).n }
    }
    if (isSet(id)) return MEMBERS[id].map(([v, name]) => ({ x: name as string | number, ...at({ id, keep: [v] }) }))
    return thresholds(m, id, trades.filter((t) => B.some((p) => inPeriod(p, t.d)))).map((x) => ({ x: x as string | number, ...at({ id, dir: dir!, at: x }) }))
  }, [m, trades, id, dir, info]) // eslint-disable-line react-hooks/exhaustive-deps
  const numbers = dir !== null, values = points.flatMap((d) => B.map((_, i) => (d as unknown as Record<string, number | null>)[`p${i}`])).filter((v): v is number => v != null)
  const y = niceAxis([numbers ? Math.min(0.9, ...values) : 0, Math.max(1.1, ...values)])
  const write = (v: string | number) => (typeof v !== 'number' ? v : id === 'time' ? clock(v) : String(v).replace('-', '−'))
  const tip = <Tooltip {...TOOLTIP_STYLE} isAnimationActive={false} cursor={numbers ? { stroke: COLORS.axis } : { fill: 'var(--color-neutral-800)', opacity: 0.5 }}
    labelFormatter={(v) => (numbers ? ruleName({ ...(chosen as Extract<Filter, { at: number }>), at: v as number }) : `${v} only`)}
    formatter={(v, name, item) => [`${asNumber(v)?.toFixed(2) ?? '—'} (${(item.payload as Record<string, number>)[`n${String(item.dataKey).slice(1)}`]} trades)`, name]} />
  const grid = <CartesianGrid stroke={COLORS.grid} vertical={false} />, even = <ReferenceLine y={1} stroke={COLORS.tick} strokeDasharray="2 3" />
  const at = 'at' in chosen ? chosen.at : null
  return (
    <Panel title={numbers ? 'Profit factor against the value' : `Profit factor, ${SETS[id as SetId].each}`}
      subtitle={`One ${numbers ? 'line' : 'bar'} per period. A point needs 20 trades. A single spike is luck; a level stretch in every period means more.${at !== null ? ' The upright line marks the value above.' : ''}`}
      actions={<span className="flex flex-wrap gap-x-4 text-xs text-neutral-400">{B.map((p, i) => (
        <span key={p.id} className="inline-flex items-center gap-1.5">
          <svg width="22" height="6" aria-hidden="true"><line x1="0" y1="3" x2="22" y2="3" stroke={numbers ? LOOKS[i % 5].stroke : BARS[i % 5]} strokeWidth={numbers ? LOOKS[i % 5].w : 6} strokeDasharray={numbers ? LOOKS[i % 5].dash : undefined} /></svg>
          {short(p.name)}
        </span>
      ))}</span>}>
      {!values.length ? <p className="text-neutral-400">Too few trades with a known reading to draw this.</p> : (
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            {numbers ? (
              <LineChart data={points} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                {grid}
                <XAxis dataKey="x" type="number" domain={['dataMin', 'dataMax']} tickCount={9} ticks={id === 'time' ? points.map((d) => d.x as number).filter((x) => x % 60 === 0) : undefined} tick={AXIS_TICK} stroke={COLORS.axis} tickLine={false} tickFormatter={(v) => String(write(v))} />
                {valueAxis((v) => v.toFixed(2), { domain: y.domain, ticks: y.ticks, width: 44 })}
                {even}
                {at !== null && <ReferenceLine x={at} stroke={COLORS.split} strokeDasharray="4 3" />}
                {B.map((p, i) => <Line key={p.id} dataKey={`p${i}`} name={short(p.name)} stroke={LOOKS[i % 5].stroke} strokeWidth={LOOKS[i % 5].w} strokeDasharray={LOOKS[i % 5].dash} dot={false} isAnimationActive={false} />)}
                {tip}
              </LineChart>
            ) : (
              <BarChart data={points} margin={{ top: 8, right: 16, bottom: 0, left: 0 }} barGap={2}>
                {grid}
                <XAxis dataKey="x" tick={AXIS_TICK} stroke={COLORS.axis} tickLine={false} />
                {valueAxis((v) => v.toFixed(2), { domain: y.domain, ticks: y.ticks, width: 44 })}
                {B.map((p, i) => <Bar key={p.id} dataKey={`p${i}`} name={short(p.name)} fill={BARS[i % 5]} maxBarSize={28} isAnimationActive={false} />)}
                {even}
                {tip}
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  )
}

/** The prop numbers of every rule in the table, worked out one by one in a worker and kept. */
const done = new Map<string, Prop | null>()
function usePropNumbers(rules: Rule[], features: Features | null, trades: Trade[] | null) {
  const { set, plan, period } = useApp(), live = set.acc === 'live'
  const worker = useRef<Worker | null>(null), [, draw] = useState(0), [error, setError] = useState<[string, string] | null>(null)
  const s = calcSet(set), propSet: PropSet = { per: period.id, sz: s.sz, slip: s.slip, stop: s.stop, rk: s.rk, fz: s.fz, path: s.path, fee: s.fee, when: s.when }
  const base = JSON.stringify([set.s, set.plan, propSet, set.keep, set.deal, set.news, set.cut]), key = base + rules.map((r) => r.name).join()
  useEffect(() => () => { worker.current?.terminate(); worker.current = null }, [])
  useEffect(() => {
    if (live || !features || !trades) return
    const todo = rules.filter((r) => !done.has(`${base}|${r.name}`))
    if (!todo.length) return
    // Typing a value must not start a search for every key.
    const wait = setTimeout(() => {
      const w = (worker.current ??= new Worker(new URL('../filter-worker.ts', import.meta.url), { type: 'module' }))
      w.onmessage = ({ data }: MessageEvent<{ key: string; name?: string; prop?: Prop | null; error?: string }>) => {
        if (data.error) return setError([data.key, data.error])
        done.set(`${JSON.parse(data.key)[0]}|${data.name}`, data.prop!)
        draw((n) => n + 1)
      }
      w.onerror = (e) => { e.preventDefault(); setError([JSON.stringify([base, key]), e.message || 'the calculation stopped']) }
      w.postMessage({ key: JSON.stringify([base, key]), plan, job: { s: set.s, per: [period.id], slip: set.slip, keep: set.keep, deal: set.deal, news: set.news, cut: set.cut }, set: propSet, rules: todo.map((r) => [r.name, r.filter]), features, tags: entryTags(trades) } satisfies Ask)
    }, 250)
    return () => clearTimeout(wait)
  }, [key, live, features]) // eslint-disable-line react-hooks/exhaustive-deps
  const got = new Map(rules.flatMap((r) => (done.has(`${base}|${r.name}`) ? [[r.name, done.get(`${base}|${r.name}`)!] as const] : [])))
  const failed = error && error[0] === JSON.stringify([base, key]) ? error[1] : null
  return { got, busy: !live && got.size < rules.length && !failed, error: failed }
}
