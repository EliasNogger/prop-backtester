// Other settings: the strategy with its numbers moved a little. Nothing is ranked: picking the best version would be fitting the past.
import { useMemo, useState } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis } from 'recharts'
import { pc } from '../../app'
import { niceAxis, valueAxis } from '../../components/chart'
import { INPUT } from '../../components/fields'
import { ChartTitle, Key, Panel, Stat } from '../../components/ui'
import { setting, type Num, type Robust } from '../../robust'
import { ceiling, count, DotKey, FEW, Histogram, LineKey, OwnKey, real, Scatter, tickText, Tip, two, within, type Dot, type Mark } from '../../robust-charts'
import { RobustPage, VerdictLine } from '../../robust-parts'
import { Ways } from '../../ways'
import { AXIS_TICK, COLORS, TOOLTIP_STYLE } from '../../theme'

export default function OtherSettings() {
  return <RobustPage need="settings">{(d) => <Page d={d} />}</RobustPage>
}

const ALONE = 'a stretch with no trades or no losing trade'
const worstText = (v: number) => (v > 0 ? two(v) : `– (${ALONE})`)

function Page({ d }: { d: Robust }) {
  const s = d.settings!, params = d.params ?? [], own = d.own?.pf ?? null
  const [limit, setLimit] = useState(25)
  const verdict = useMemo(() => within(s, 0.25), [s])
  const now = useMemo(() => within(s, limit / 100), [s, limit])
  const drawn = useMemo(() => s.pf.flatMap((y, i) => (y == null ? [] : [{ i, x: s.reach[i], y, kind: (s.n[i] < FEW ? 'few' : s.worst[i] > 1 ? 'good' : 'bad') as Dot['kind'] }])), [s])
  const values = useMemo(() => real(now.at.map((i) => s.pf[i])), [s, now])
  const range = useMemo(() => { const all = real(s.pf), cap = ceiling(all); return [...all.filter((v) => v <= cap), 1, ...(own == null ? [] : [own])] }, [s, own])
  const marks: Mark[] = [{ v: 1, label: 'Break-even 1.00', dash: '5 4' }, ...(own == null ? [] : [{ v: own, label: `Your version ${two(own)}`, strong: true }])]
  const few = drawn.some((p) => p.kind === 'few'), lost = s.pf.length - drawn.length
  return (
    <>
      <VerdictLine data={d} check="settings">
        {verdict.share === null ? `No version had ${FEW} trades or more, so there is nothing to count.` : `${pc(verdict.share)} of the ${count(verdict.at.length)} versions within 25% made money in all three stretches of years.`}
      </VerdictLine>

      <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title={`All ${count(s.pf.length)} versions`} subtitle={`Each mark is one version. The further right, the further its settings could move from yours. Stretches: ${d.thirds.join(', ')}.`}>
          <ChartTitle legend={<>
            <DotKey kind="good">Made money in all three stretches</DotKey>
            <DotKey kind="bad">Did not</DotKey>
            {few && <DotKey kind="few">Under {FEW} trades, not counted</DotKey>}
            <OwnKey>Your version</OwnKey>
          </>}>{''}</ChartTitle>
          <Scatter dots={drawn} xMax={0.5} xFormat={(v) => pc(v)} xLabel="Settings moved by up to" height={440} own={own} limit={{ x: limit / 100, label: `Limit ${limit}%` }}
            tip={(k) => {
              const i = drawn[k].i
              return (
                <>
                  <div className="font-medium">Profit factor {two(s.pf[i])}</div>
                  <div>Worst stretch {worstText(s.worst[i])}</div>
                  <div>{count(s.n[i])} trades</div>
                  <div className="mt-1 border-t border-neutral-700 pt-1">
                    {params.map((p, j) => <div key={p.key} className="flex justify-between gap-3"><span className="min-w-0 truncate text-neutral-400">{p.label}</span><span className="whitespace-nowrap">{setting(p, s.values[i][j])}</span></div>)}
                  </div>
                </>
              )
            }} />
          {lost > 0 && <p className="mt-2 text-xs text-neutral-500">{count(lost)} versions are not drawn: with no losing trade there is no profit factor.</p>}
          <p className="mt-2 text-xs text-neutral-500">The versions are never ranked: picking the best one here would be fitting the past.</p>
        </Panel>

        <Panel title="How far the settings move">
          <label className="block">
            <span className="flex items-baseline justify-between text-sm"><span className="text-neutral-400">Settings moved by up to</span><span className="font-semibold text-neutral-50">{limit}%</span></span>
            <input type="range" min={5} max={50} step={5} value={limit} onChange={(e) => setLimit(Number(e.target.value))} className="mt-1 w-full accent-neutral-300" />
          </label>
          <p className="text-xs text-neutral-500">The verdict uses 25%.</p>
          <div className="mt-4 mb-5 grid grid-cols-2 gap-x-4 gap-y-3">
            <Stat label="Made money in all three stretches" value={pc(now.share)} sub="what the verdict counts" />
            <Stat label="Made money over all years together" value={pc(now.money)} sub="one bad stretch can hide in this" />
            <Stat label="Middle profit factor" value={two(now.middle)} sub={own == null ? undefined : `yours ${two(own)}`} />
            <Stat label="Versions" value={count(now.at.length)} sub={`${FEW} trades or more`} />
          </div>
          <Histogram values={values} range={range} marks={marks} xLabel="Profit factor, all years" noun="Versions" height={280} />
        </Panel>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <OneAtATime d={d} />
        <TwoTogether d={d} />
      </div>
      <Ways thirds={d.thirds} />
    </>
  )
}

const LOOKS = [{ stroke: 'var(--color-neutral-50)', w: 2.5 }, { stroke: 'var(--color-neutral-500)', w: 1.5, dash: '6 4' }, { stroke: 'var(--color-neutral-500)', w: 1.5, dash: '2 3' }, { stroke: 'var(--color-neutral-600)', w: 1.5 }]

function OneAtATime({ d }: { d: Robust }) {
  const [key, setKey] = useState('')
  const sweep = d.sweep ?? [], params = d.params ?? []
  const w = sweep.find((x) => x.key === key) ?? sweep[0], p = params.find((x) => x.key === w?.key)
  if (!w || !p) return <Panel title="One setting at a time"><p className="text-neutral-400">This strategy has no settings to move.</p></Panel>
  const names = ['All years', ...d.thirds]
  const rows = w.x.map((x, i) => ({ x, n: w.n[i], v0: w.pf[i], v1: w.pf3[i][0], v2: w.pf3[i][1], v3: w.pf3[i][2] }))
  const axis = niceAxis([1, ...rows.flatMap((r) => [r.v0, r.v1, r.v2, r.v3])])
  const missing = rows.some((r) => [r.v0, r.v1, r.v2, r.v3].some((v) => v == null))
  return (
    <Panel title="One setting at a time" subtitle="The other settings stay as yours. A flat line is good: the result does not hang on the exact number.">
      <select aria-label="Setting" className={INPUT + ' mb-3 !w-full max-w-md'} value={w.key} onChange={(e) => setKey(e.target.value)}>
        {sweep.map((x) => <option key={x.key} value={x.key}>{params.find((q) => q.key === x.key)?.label ?? x.key}</option>)}
      </select>
      <ChartTitle legend={<>
        {names.map((n, i) => <LineKey key={n} color={LOOKS[i].stroke} width={LOOKS[i].w} dash={LOOKS[i].dash}>{n}</LineKey>)}
        <LineKey color={COLORS.benchmark} dash="8 2">Break-even</LineKey>
        <Key color="var(--color-neutral-200)" glyph="│">Yours, {setting(p, p.value)}</Key>
      </>}>Profit factor</ChartTitle>
      <ResponsiveContainer width="100%" height={300}>
        <LineChart data={rows} margin={{ top: 8, right: 20, bottom: 18, left: 0 }}>
          <CartesianGrid vertical={false} stroke={COLORS.grid} />
          <XAxis dataKey="x" type="number" domain={[w.x[0], w.x[w.x.length - 1]]} tick={AXIS_TICK} stroke={COLORS.axis} tickLine={false} tickFormatter={(v: number) => setting({ unit: p.unit === 'min of day' || p.unit === 'x' || p.unit === '%' ? p.unit : '' }, v)}
            label={{ value: p.unit && !['min of day', 'x', '%'].includes(p.unit) ? `Value, ${p.unit}` : 'Value', position: 'bottom', offset: 2, fill: COLORS.tick, fontSize: 12 }} />
          {valueAxis(tickText(axis.ticks), { domain: axis.domain, ticks: axis.ticks, width: 44 })}
          <ReferenceLine y={1} stroke={COLORS.benchmark} strokeDasharray="8 2" />
          <ReferenceLine x={p.value} stroke="var(--color-neutral-200)" />
          <Tooltip isAnimationActive={false} cursor={{ stroke: COLORS.axis }} content={({ active, payload }) => {
            const r = active ? (payload?.[0]?.payload as (typeof rows)[number] | undefined) : undefined
            return r ? (
              <div style={TOOLTIP_STYLE.contentStyle} className="text-neutral-100">
                <div className="text-neutral-400">{setting(p, r.x)}{r.x === p.value ? ', yours' : ''}</div>
                {names.map((n, i) => <div key={n} className="flex justify-between gap-4"><span>{n}</span><span>{two([r.v0, r.v1, r.v2, r.v3][i])}</span></div>)}
                <div className="flex justify-between gap-4 text-neutral-400"><span>Trades</span><span>{count(r.n)}</span></div>
              </div>
            ) : null
          }} />
          {LOOKS.map((l, i) => <Line key={i} dataKey={`v${i}`} name={names[i]} stroke={l.stroke} strokeWidth={l.w} strokeDasharray={l.dash} dot={i ? false : { r: 2.5, fill: l.stroke, stroke: 'none' }} isAnimationActive={false} />).reverse()}
        </LineChart>
      </ResponsiveContainer>
      {missing && <p className="mt-2 text-xs text-neutral-500">A gap or “–”: {ALONE}, so there is no profit factor.</p>}
    </Panel>
  )
}

function TwoTogether({ d }: { d: Robust }) {
  const [hover, setHover] = useState<{ r: number; c: number; x: number; y: number; width: number } | null>(null)
  const map = d.map, a = d.params?.find((p) => p.key === map?.a), b = d.params?.find((p) => p.key === map?.b)
  if (!map || !a || !b) return <Panel title="Two settings together"><p className="text-neutral-400">This needs at least two settings.</p></Panel>
  const best = Math.max(1, ...map.pf.flatMap((row, r) => real(row.filter((_, c) => map.n[r][c] >= FEW))))
  const shade = (v: Num) => (v == null || v <= 1 ? undefined : `color-mix(in srgb, var(--color-neutral-100) ${Math.round(3 + 27 * ((v - 1) / (best - 1)))}%, transparent)`)
  const short = (p: typeof a, v: number) => setting({ unit: p.unit === 'min of day' || p.unit === 'x' || p.unit === '%' ? p.unit : '' }, v)
  const same = (v: number, u: number) => Math.abs(v - u) < 1e-9
  const show = (r: number, c: number) => (e: { currentTarget: HTMLElement }) => {
    const box = e.currentTarget.closest('[data-grid]') as HTMLElement, cell = e.currentTarget.getBoundingClientRect(), at = box.getBoundingClientRect()
    setHover({ r, c, x: cell.left - at.left + cell.width / 2, y: cell.bottom - at.top + 4, width: at.width })
  }
  return (
    <Panel title="Two settings together" subtitle="Profit factor for each pair of values, the others as yours. A broad plateau is good, a lonely peak is a warning.">
      <p className="mb-2 text-xs text-neutral-400">Across: <span className="text-neutral-200">{a.label}</span>. Down: <span className="text-neutral-200">{b.label}</span>.</p>
      <div data-grid className="relative" onMouseLeave={() => setHover(null)}>
        <table className="w-full table-fixed border-separate border-spacing-0.5 text-center text-xs tabular-nums">
          <thead>
            <tr><th className="w-12" aria-label={b.label} />{map.x.map((v) => <th key={v} className={'pb-1 font-medium break-words ' + (same(v, a.value) ? 'text-neutral-50' : 'text-neutral-400')}>{short(a, v)}</th>)}</tr>
          </thead>
          <tbody>
            {map.y.map((u, r) => (
              <tr key={u}>
                <th className={'pr-1 text-right font-medium ' + (same(u, b.value) ? 'text-neutral-50' : 'text-neutral-400')}>{short(b, u)}</th>
                {map.x.map((v, c) => {
                  const q = map.pf[r][c], mine = same(v, a.value) && same(u, b.value), thin = map.n[r][c] < FEW
                  return (
                    <td key={v} tabIndex={0} onMouseEnter={show(r, c)} onFocus={show(r, c)} onBlur={() => setHover(null)} aria-label={`${short(a, v)} and ${short(b, u)}: profit factor ${two(q)}${mine ? ', yours' : ''}`}
                      className={'h-8 rounded-sm ' + (mine ? 'font-semibold outline-2 -outline-offset-2 outline-neutral-50 outline-solid ' : '') + (thin ? 'text-neutral-500' : q != null && q < 1 ? 'text-red-300' : 'text-neutral-100')} style={{ background: thin ? undefined : shade(q) }}>{two(q)}</td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {hover && (
          <Tip x={hover.x} width={hover.width} top={hover.y}>
            <div className="text-neutral-400">{a.label}: {setting(a, map.x[hover.c])}<br />{b.label}: {setting(b, map.y[hover.r])}</div>
            <div>Profit factor {two(map.pf[hover.r][hover.c])}</div>
            <div>Worst stretch {worstText(map.worst[hover.r][hover.c])}</div>
            <div>{count(map.n[hover.r][hover.c])} trades</div>
          </Tip>
        )}
      </div>
      <p className="mt-2 text-xs text-neutral-500">The stronger the grey, the further above break-even. Red number: lost money. Outlined: your version. These are the two settings that move the result most.{map.n.some((row) => row.some((v) => v < FEW)) && ` Faint: under ${FEW} trades, too few to say anything.`}</p>
    </Panel>
  )
}
