// Every size and risk amount side by side. Pass chances are filled in one size at a time, in short slices.
import { useEffect, useMemo, useState } from 'react'
import { CartesianGrid, ComposedChart, Line, ReferenceLine, XAxis } from 'recharts'
import { pc, sizeName, tone, useApp, wholeDays, type Settings } from '../app'
import { calc } from '../calc'
import { niceAxis, shortMoney, tooltip, valueAxis } from '../components/chart'
import { RulesLine, useTerms } from '../components/prop-parts'
import { sizesFor } from '../components/Sidebar'
import { HeaderActions, Key, Panel, Segmented, Toggle } from '../components/ui'
import { coinFlip, everyStart, loadDays, summary } from '../prop'
import { hasMoney, logRange, yearMoney } from '../prop-money'
import { mapLimits, ownLimits } from '../own-limit'
import { cash } from '../prop-terms'
import { AXIS_TICK, CHART_MARGIN, COLORS } from '../theme'
import { niceTicks } from '../transform'

type Num = number | null
type Pass = { n: number; pass: Num; fail: Num; open: Num; flip: Num; days: Num; taken: number; from: Num; to: Num }
type Cell = { pass?: Pass; money?: { mid: Num; lost: Num }; range?: [number, number] | null }
type Part = keyof Cell
const kept = new Map<string, Cell>()
/** Lets the page draw and answer. Timers are slowed down in a hidden tab, messages are not. */
const rest = () => new Promise<void>((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok() }; c.port2.postMessage(0) })
const num = (v: number): Num => (Number.isFinite(v) ? v : null)
/** Black or white, whichever reads better on the colour `v` mixed `f` of the way into the panel's grey. One of the two always has a contrast of 4.5 or more. */
function ink(v: string, f: number) {
  const css = getComputedStyle(document.documentElement), rgb = (n: string) => [1, 3, 5].map((i) => parseInt(css.getPropertyValue(n).trim().slice(i, i + 2), 16) / 255)
  const under = rgb('--color-neutral-900'), [r, g, b] = rgb(v).map((c, i) => c * f + under[i] * (1 - f)).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000' : '#fff'
}

/** Fills in the wanted parts, the first of the list first. The results stay for the next visit. */
function useCells(jobs: [Settings, Part][], key: string) {
  const { plan } = useApp(), [, draw] = useState(0), id = (s: Settings) => JSON.stringify([s.s, s.plan, s.per, s.slip, s.stop, s.keep, s.deal, s.news, s.cut, s.sz])
  const of = (s: Settings, part: Part) => id(s) + (part === 'money' ? s.pay + s.fee : '')
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    const fill = async () => {
      let last = performance.now()
      for (const [s, part] of jobs) {
        const k = of(s, part), cell = kept.get(k) ?? {}
        if (cell[part] !== undefined) continue
        if (part === 'range') cell.range = await logRange(s, () => live)
        else if (part === 'money') cell.money = await yearMoney(s)
        else {
          const [taken, from, to] = await calc<[number, Num, Num]>(s, '(()=>{const T=TR.filter(t=>inPer(t.d,s.per)),q=T.map(t=>qty(t,s.sz,+s.slip,PLAN.mnq)).filter(Boolean).sort((a,b)=>a-b);return[q.length/T.length,q[Math.floor(q.length*.25)],q[Math.floor(q.length*.75)]]})()')
          const days = await loadDays(s)
          if (days.length < 5) cell.pass = { n: days.length, pass: null, fail: null, open: null, flip: null, days: null, taken, from, to }
          else {
            const a = summary(everyStart(days, plan))
            await rest()
            cell.pass = { n: a.n, pass: a.pass, fail: a.fail, open: a.open, flip: num(summary(coinFlip(days, plan)).pass), days: num(a.days), taken, from, to }
          }
        }
        if (!live) return
        kept.set(k, cell)
        if (performance.now() - last > 150) { draw((n) => n + 1); last = performance.now() }
        await rest()
      }
      draw((n) => n + 1)
    }
    setError('')
    fill().catch((e: Error) => live && setError(e.message))
    return () => { live = false }
    // The key says which jobs these are.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  const get = <P extends Part>(s: Settings, part: P): Cell[P] => kept.get(of(s, part))?.[part]
  return { get, left: jobs.filter(([s, p]) => get(s, p) === undefined).length, error }
}

type Shade = 'pass' | 'above' | 'money'
type Row = { sz: string; name: string; group: string; at: number; p?: Pass; money?: Cell['money']; range?: Cell['range'] }

function HeatMap(props: { groups: { name: string; sizes: string[] }[]; limits: string[]; shade: Shade; value: (sz: string, stop: string) => Num | undefined; days: (sz: string, stop: string) => Num | undefined }) {
  const { set, plan, info, change } = useApp(), $ = cash(plan), { shade, value } = props
  const [at, point] = useState<[string, string] | null>(null)
  const all = props.groups.flatMap((g) => g.sizes.flatMap((z) => props.limits.map((l) => value(z, l)))).filter((v): v is number => v != null)
  const top = Math.max(...all, 0), low = Math.min(...all, shade === 'pass' ? top : 0), show = (v: Num | undefined) => (v === undefined ? '…' : v === null ? '—' : shade === 'money' ? $(v) : shade === 'above' ? `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v * 100))}` : pc(v))
  // Pass chances run from dark to light grey. Better or worse than nothing (money, coin flip) runs from the middle to green or red.
  const colour = (v: Num | undefined) => {
    if (v == null) return { background: 'transparent' }
    const f = shade === 'pass' ? 0.08 + 0.8 * ((v - low) / (top - low || 1)) : 0.1 + 0.6 * (Math.abs(v) / (Math.max(top, -low) || 1))
    const c = shade === 'pass' ? '--color-neutral-100' : v < 0 ? '--down' : '--up', part = Math.round(f * 100)
    return { background: `color-mix(in srgb, var(${c}) ${part}%, var(--color-neutral-900))`, color: ink(c, part / 100) }
  }
  const least = Math.min(...all), most = Math.max(...all), key = !all.length ? [] : least === most ? [least] : [0, 0.25, 0.5, 0.75, 1].map((q) => least + (most - least) * q)
  const limit = (l: string) => (l === '0' ? 'no limit' : $(Number(l))), [z, l] = at ?? [set.sz, set.stop]
  return (
    <div onMouseLeave={() => point(null)}>
      <p className="mb-3 text-sm text-neutral-400" aria-live="off"><span className="text-neutral-100">{sizeName(z, info.inst.micro, info.inst.code)}, {l === '0' ? 'no daily limit' : `${$(Number(l))} daily limit`}: {show(value(z, l))}</span> {shade === 'pass' ? 'pass' : shade === 'above' ? 'points above the coin flip' : 'in a median 12 months'}{props.days(z, l) != null && <>, median <span className="text-neutral-100">{wholeDays(props.days(z, l))}</span> trading {wholeDays(props.days(z, l)) === '1' ? 'day' : 'days'} to pass</>}{!at && ', in use now'}</p>
      {key.length > 0 && <p className="mb-3 flex items-center gap-2 text-xs text-neutral-400">Lowest {show(least)}
        <span className="flex gap-px" aria-hidden="true">{key.map((v, i) => <span key={i} className="h-3 w-6" style={{ background: colour(v).background }} />)}</span>
        Highest {show(most)}</p>}
      <div className="flex flex-wrap gap-x-8 gap-y-4">
        {props.groups.map((g) => (
          <div key={g.name} className="@container min-w-0" style={{ flex: `${g.sizes.length} 1 ${g.sizes.length > 20 ? '100%' : `${g.sizes.length * 44 + 72}px`}` }}>
            <div className="grid gap-px text-xs" style={{ gridTemplateColumns: `4rem repeat(${g.sizes.length}, minmax(0, 1fr))` }}>
              {props.limits.map((l) => [
                <span key={l} className="self-center pr-2 text-right whitespace-nowrap text-neutral-400">{limit(l)}</span>,
                ...g.sizes.map((z) => {
                  const v = value(z, l), chosen = z === set.sz && l === set.stop
                  return (
                    <button key={z + l} type="button" aria-label={`${sizeName(z, info.inst.micro, info.inst.code)}, ${limit(l)}: ${show(v)}`} aria-pressed={chosen} onMouseEnter={() => point([z, l])} onFocus={() => point([z, l])} onClick={() => change({ sz: z, stop: l })}
                      className={'h-8 overflow-hidden font-medium ' + (v == null ? 'border border-neutral-800 text-neutral-500' : '') + (chosen ? ' relative z-10 outline-2 outline-offset-1 outline-neutral-50' : '')} style={colour(v)}>
                      {g.sizes.length > 20 ? <span className="hidden text-[11px] @min-[1250px]:inline">{shade === 'money' ? '' : show(v).replace('%', '')}</span> : show(v)}
                    </button>
                  )
                }),
              ])}
              <span />
              {g.sizes.map((z, i) => <span key={z} className="overflow-visible pt-1 text-center whitespace-nowrap text-neutral-400">{g.sizes.length > 20 && i && (i + 1) % 5 ? '' : g.name === 'Risk per trade' ? `$${Number(z.slice(1)).toLocaleString('en-US')}` : z.replace('N', '')}</span>)}
            </div>
            <p className="mt-0.5 pl-16 text-xs text-neutral-400">{g.name}</p>
          </div>
        ))}
      </div>
    </div>
  )
}

function Curves({ rows, risk, money }: { rows: Row[]; risk: boolean; money: boolean }) {
  const { set, plan, info, change } = useApp(), $ = cash(plan), last = rows[rows.length - 1].at
  const data = rows.map((r) => ({ at: r.at, sz: r.sz, pass: r.p?.pass ?? null, flip: r.p?.flip ?? null, days: r.p?.days == null ? null : Math.ceil(r.p.days), mid: r.money?.mid ?? null })), here = rows.find((r) => r.sz === set.sz)?.at
  const x = () => <XAxis dataKey="at" type="number" domain={[data[0].at, last]} ticks={[data[0].at, ...niceTicks(0, last, 5).filter((t) => t > data[0].at)]} tick={AXIS_TICK} stroke={COLORS.axis} tickLine={false} tickMargin={6} minTickGap={16} tickFormatter={(v: number) => (risk ? shortMoney(v) : String(v))} />
  const label = (v: unknown) => (risk ? `$${Number(v).toLocaleString('en-US')} risk` : `${String(v)} ${info.inst.micro || info.inst.code}`)
  const pick = (e: { activeLabel?: string | number }) => { const r = rows.find((q) => q.at === Number(e.activeLabel)); if (r) change({ sz: r.sz }) }
  const common = { responsive: true, width: '100%', height: 230, data, margin: { ...CHART_MARGIN, right: 20 }, onClick: pick, style: { cursor: 'pointer' }, syncId: 'sizes' } as const
  const line = { dot: rows.length < 15 ? { r: 2.5, strokeWidth: 0, fill: COLORS.strategy } : false, isAnimationActive: false } as const
  const mark = here !== undefined && <ReferenceLine x={here} stroke={COLORS.benchmark} strokeDasharray="3 3" />
  return (
    <div className={'grid gap-6 ' + (money ? 'xl:grid-cols-3' : 'xl:grid-cols-2')}>
      <div>
        <p className="mb-2 flex flex-wrap gap-4 text-xs text-neutral-400"><Key color={COLORS.strategy}>pass chance</Key><Key color={COLORS.tick} dashed>coin flip</Key></p>
        <ComposedChart {...common}>
          <CartesianGrid stroke={COLORS.grid} vertical={false} />{x()}
          {valueAxis((v) => `${Math.round(v * 100)}%`, niceAxis([0, ...data.flatMap((d) => [d.pass, d.flip])]))}{tooltip((v) => pc(v as number), label)}{mark}
          <Line dataKey="flip" name="Coin flip" stroke={COLORS.tick} strokeWidth={1.25} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
          <Line dataKey="pass" name="Pass chance" stroke={COLORS.strategy} strokeWidth={1.75} {...line} />
        </ComposedChart>
      </div>
      <div>
        <p className="mb-2 text-xs text-neutral-400"><Key color={COLORS.strategy}>median trading days to pass</Key></p>
        <ComposedChart {...common}>
          <CartesianGrid stroke={COLORS.grid} vertical={false} />{x()}
          {valueAxis((v) => String(v), niceAxis([0, ...data.map((d) => d.days)]))}{tooltip((v) => `${String(v)} trading days`, label)}{mark}
          <Line dataKey="days" name="Median to pass" stroke={COLORS.strategy} strokeWidth={1.75} {...line} />
        </ComposedChart>
      </div>
      {money && <div>
        <p className="mb-2 text-xs text-neutral-400"><Key color={COLORS.strategy}>median 12 months, after fees</Key></p>
        <ComposedChart {...common}>
          <CartesianGrid stroke={COLORS.grid} vertical={false} />{x()}
          {valueAxis(shortMoney, niceAxis([0, ...data.map((d) => d.mid)]))}{tooltip((v) => $(v as number), label)}{mark}
          <ReferenceLine y={0} stroke={COLORS.axis} />
          <Line dataKey="mid" name="Median 12 months" stroke={COLORS.strategy} strokeWidth={1.75} {...line} />
        </ComposedChart>
      </div>}
    </div>
  )
}

const COLUMNS: { id: string; name: string; of: (r: Row) => Num | undefined }[] = [
  { id: 'taken', name: 'Trades taken', of: (r) => r.p?.taken },
  { id: 'pass', name: 'Pass', of: (r) => r.p?.pass },
  { id: 'range', name: '95% range', of: (r) => r.range?.[0] },
  { id: 'flip', name: 'Coin flip', of: (r) => r.p?.flip },
  { id: 'fail', name: 'Failed', of: (r) => r.p?.fail },
  { id: 'open', name: 'Still open', of: (r) => r.p?.open },
  { id: 'days', name: 'Median days to pass', of: (r) => r.p?.days },
  { id: 'mid', name: 'Median 12 months', of: (r) => r.money?.mid },
  { id: 'lost', name: 'Losing years', of: (r) => r.money?.lost },
]
function Table({ rows, hide }: { rows: Row[]; hide: string[] }) {
  const { set, plan, info, change } = useApp(), t = useTerms(), $ = cash(plan), [by, sort] = useState<string | null>(null), columns = COLUMNS.filter((c) => !hide.includes(c.id))
  const sorted = useMemo(() => {
    const c = COLUMNS.find((q) => q.id === by), v = (r: Row) => c!.of(r) ?? null
    const up = by === 'fail' || by === 'days' || by === 'lost' || by === 'open'
    return c ? [...rows].sort((a, b) => (v(a) === null ? 1 : v(b) === null ? -1 : up ? v(a)! - v(b)! : v(b)! - v(a)!)) : rows
  }, [rows, by])
  const cell = (r: Row, id: string) => {
    const p = r.p, wait = <span className="text-neutral-500">…</span>
    if (id === 'range') return r.range === undefined ? wait : r.range ? `${Math.round(r.range[0] * 100)} to ${Math.round(r.range[1] * 100)}%` : '—'
    if (id === 'mid') return r.money ? <span className={tone(r.money.mid)}>{$(r.money.mid)}</span> : wait
    if (id === 'lost') return r.money ? pc(r.money.lost) : wait
    if (!p) return wait
    if (id === 'taken') return <>{pc(p.taken)}{r.sz[0] === 'R' && p.from !== null && <span className="ml-2 text-xs text-neutral-400">{p.from === p.to ? p.from : `${p.from} to ${p.to}`} {info.inst.micro}</span>}</>
    if (id === 'days') return wholeDays(p.days)
    return <span className={id === 'pass' ? 'font-medium text-neutral-50' : id === 'fail' ? 'text-red-300' : ''}>{pc(p[id as 'pass' | 'fail' | 'flip' | 'open'])}</span>
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[38rem] text-sm text-neutral-200 [&_td]:py-1 [&_td]:pl-2 xl:[&_td]:pl-4 [&_td]:text-right [&_td]:whitespace-nowrap [&_td:first-child]:pl-2 [&_td:first-child]:text-left [&_th]:pb-1.5 [&_th]:pl-2 xl:[&_th]:pl-4 [&_th]:text-right [&_th]:align-bottom [&_th]:text-xs [&_th]:font-normal [&_th]:text-neutral-400 [&_th:first-child]:pl-2 [&_th:first-child]:text-left">
        <thead><tr>
          <th><button type="button" className={by ? 'hover:text-neutral-50' : 'text-neutral-100'} onClick={() => sort(null)}>Size</button></th>
          {columns.map((c) => <th key={c.id} aria-sort={by === c.id ? 'other' : undefined}><button type="button" title="Sort, best first" className={by === c.id ? 'text-neutral-50 underline underline-offset-4' : 'hover:text-neutral-50'} onClick={() => sort(c.id)}>{c.id === 'pass' ? t.Good : c.name}</button></th>)}
        </tr></thead>
        <tbody>
          {sorted.map((r, i) => {
            const chosen = r.sz === set.sz, head = !by && (!i || sorted[i - 1].group !== r.group)
            return [
              head && <tr key={r.group}><td colSpan={columns.length + 1} className={'text-xs text-neutral-400 ' + (i ? '!pt-4' : '')}>{r.group}</td></tr>,
              <tr key={r.sz} onClick={() => change({ sz: r.sz })} className={'cursor-pointer border-t border-neutral-800 ' + (chosen ? 'bg-neutral-800 font-semibold' : 'hover:bg-neutral-800/60')}>
                <td><button type="button" aria-pressed={chosen} className="text-neutral-50">{r.name}</button></td>
                {columns.map((c) => <td key={c.id}>{cell(r, c.id)}</td>)}
              </tr>,
            ]
          })}
        </tbody>
      </table>
    </div>
  )
}

export default function Sizes() {
  const { set, plan, info } = useApp(), t = useTerms(), $ = cash(plan), paid = hasMoney(plan)
  const [every, setEvery] = useState(false)
  const [shade, setShade] = useState<Shade>('pass'), [ranges, setRanges] = useState(false), [kind, setKind] = useState<'size' | 'risk'>(set.sz[0] === 'R' ? 'risk' : 'size')
  const S = sizesFor(info, plan), micro = info.inst.micro, name = (z: string) => sizeName(z, micro, info.inst.code)
  const groups = [{ name: micro ? `${micro} contracts` : '', sizes: S.micros }, { name: `${info.inst.code} contracts`, sizes: S.full }, { name: 'Risk per trade', sizes: S.risk }].filter((g) => g.sizes.length)
  const own = ownLimits(plan, info), limits = mapLimits(own, set.stop)
  const with_ = (sz: string, stop = set.stop): Settings => ({ ...set, stop, sz })
  // The chosen size first, then this daily limit, then the other limits.
  const all = groups.flatMap((g) => g.sizes), order = [set.sz, ...all.filter((z) => z !== set.sz)], others = limits.filter((l) => l !== set.stop)
  const jobs: [Settings, Part][] = [
    ...order.map((z): [Settings, Part] => [with_(z), 'pass']),
    ...(paid ? order.map((z): [Settings, Part] => [with_(z), 'money']) : []),
    ...(ranges && paid ? order.map((z): [Settings, Part] => [with_(z), 'range']) : []),
    ...others.flatMap((l) => order.map((z): [Settings, Part] => [with_(z, l), shade === 'money' ? 'money' : 'pass'])),
  ]
  const { get, left, error } = useCells(jobs, JSON.stringify([{ ...set, sz: '', risk: '' }, shade === 'money', ranges]))
  const rows: Row[] = groups.flatMap((g) => g.sizes.map((z) => ({ sz: z, name: name(z), group: g.name, at: Number(z.replace(/^[NR]/, '')), p: get(with_(z), 'pass'), money: get(with_(z), 'money'), range: get(with_(z), 'range') })))
  const value = (z: string, l: string) => {
    if (shade === 'money') return get(with_(z, l), 'money')?.mid
    const p = get(with_(z, l), 'pass')
    return p && (shade === 'pass' || p.pass === null ? p.pass : p.pass - (p.flip ?? 0))
  }
  // Risk amounts that leave out most trades rest on few of them, so they are not named as best.
  const fair = rows.filter((r) => r.p && r.p.taken >= 0.5), best = (f: (r: Row) => Num | undefined) => fair.reduce<Row | null>((a, r) => (f(r) != null && (!a || f(r)! > f(a)!) ? r : a), null)
  const done = rows.every((r) => r.p && (!paid || r.money)), byPass = best((r) => r.p?.pass), byMoney = best((r) => r.money?.mid)
  const curve = kind === 'risk' && S.risk.length ? rows.filter((r) => r.sz[0] === 'R') : rows.filter((r) => (S.micros.length ? r.sz[0] !== 'N' && r.sz[0] !== 'R' : r.sz[0] === 'N'))
  // The graphs leave out the long tail of sizes that hardly pass, unless all are asked for.
  const half = Math.max(0, ...curve.map((r) => r.p?.pass ?? 0)) / 2, known = curve.every((r) => r.p) && half > 0
  const upTo = every || !known ? curve.length : Math.min(curve.length, Math.max(10, curve.reduce((n, r, i) => ((r.p!.pass ?? 0) >= half ? i + 1 : n), 0), curve.findIndex((r) => r.sz === set.sz) + 1))
  const shown = curve.slice(0, upTo), outside = byMoney && curve.slice(upTo).some((r) => r.sz === byMoney.sz)
  const days = (v: Num) => `median ${wholeDays(v)} ${wholeDays(v) === '1' ? 'day' : 'days'}`
  return (
    <div className="space-y-4 p-4">
      <HeaderActions>{left > 0 && !error && <span role="status" className="text-xs text-neutral-400">{left} left to work out</span>}</HeaderActions>
      <RulesLine />
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <Panel title="Pass chance, days and money by size" subtitle={!done ? 'Working through every size…' : byPass && <>Highest chance: <b className="font-medium text-neutral-100">{byPass.name}, {pc(byPass.p!.pass)}</b>{byPass.p!.days !== null && `, ${days(byPass.p!.days)}`}.{byMoney && <> Most in 12 months: <b className="font-medium text-neutral-100">{byMoney.name}, {$(byMoney.money!.mid)}</b>{byMoney.p!.days !== null && `, ${days(byMoney.p!.days)}`}.</>} Click a point to choose a size.</>}>
        <div className="mb-3 flex flex-wrap items-center justify-end gap-3">
          {curve.length > 10 && <Toggle pressed={every} onChange={setEvery} title="Every size the plan allows, also the ones that hardly pass">All sizes</Toggle>}
          {S.risk.length > 0 && <Segmented label="Kind of size" value={kind} options={[{ value: 'size', label: 'Contracts' }, { value: 'risk', label: 'Risk per trade' }]} onChange={setKind} />}
        </div>
        <Curves rows={shown} risk={curve[0].sz[0] === 'R'} money={paid} />
        <p className="mt-3 max-w-[100ch] text-xs text-neutral-400">
          {upTo < curve.length ? `Shown: ${shown[0].name} to ${shown[upTo - 1].name}, of sizes up to ${curve[curve.length - 1].name}. Beyond that the pass chance stays under half of its best.${outside ? ' The size that earns the most is outside this part.' : ''} ` : 'Shown: every size. '}
          {done && byPass && byMoney && byMoney.sz !== byPass.sz && 'The highest chance and the most money are not the same size. '}One best size can be luck; look for a flat, high stretch.
        </p>
      </Panel>
      <Panel title="Size against your own daily loss limit" subtitle={limits.length > 1 ? 'Click a square to use that size and limit.' : 'Trades are held overnight, so a daily limit cannot be tested on this plan.'}
        actions={<Segmented label="Colour by" value={shade} options={[{ value: 'pass', label: t.chance }, { value: 'above', label: 'Above coin flip' }, ...(paid ? [{ value: 'money' as const, label: '12 months' }] : [])]} onChange={setShade} />}>
        <HeatMap groups={groups} limits={limits} shade={shade} value={value} days={(z, l) => get(with_(z, l), 'pass')?.days} />
        {own.length > 8 && <p className="mt-3 text-xs text-neutral-400">The sidebar has every daily limit in between.</p>}
      </Panel>
      <Panel title="Every size" subtitle={`${set.stop === '0' ? 'No daily limit' : `${$(Number(set.stop))} daily limit`}. Click a size to use it, a heading to sort.${paid ? ` 12 months: median after fees${t.instant ? '' : ', the same size once funded'}.` : ''}`} actions={paid && <Toggle pressed={ranges} onChange={setRanges} title="Rebuilds the log 400 times for every size">95% ranges</Toggle>}>
        <Table rows={rows} hide={[...(ranges ? [] : ['range']), ...(paid ? [] : ['mid', 'lost'])]} />
      </Panel>
    </div>
  )
}
