// Noise and late entries: slightly different prices, later fills, more slippage.
import { useMemo } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis } from 'recharts'
import { pc } from '../../app'
import { niceAxis, valueAxis } from '../../components/chart'
import { ChartTitle, Key, Panel, Stat } from '../../components/ui'
import type { Num, Robust } from '../../robust'
import { count, DotKey, LineKey, median, OwnKey, real, Scatter, tickText, two, type Dot } from '../../robust-charts'
import { RobustPage, VerdictLine } from '../../robust-parts'
import { AXIS_TICK, COLORS, TOOLTIP_STYLE } from '../../theme'

export default function Noise() {
  return <RobustPage need="noise">{(d) => <Page d={d} />}</RobustPage>
}

const share = (v: number) => `${Math.round(v * 100)}%`

function Page({ d }: { d: Robust }) {
  const s = d.noise!, own = d.own?.pf ?? null
  const drawn = useMemo(() => s.pf.flatMap((y, i) => (y == null ? [] : [{ i, x: s.level[i], y, kind: (y > 1 ? 'good' : 'bad') as Dot['kind'] }])), [s])
  // The middle run of every tenth of the noise scale.
  const middle = useMemo(() => Array.from({ length: 10 }, (_, k) => median(drawn.filter((p) => Math.min(9, Math.floor(p.x * 10)) === k).map((p) => p.y))).flatMap((y, k) => (y === null ? [] : [{ x: (k + 0.5) / 10, y }])), [drawn])
  const upTo = s.level.filter((v) => v <= 0.5).length, lost = s.pf.length - drawn.length
  return (
    <>
      <VerdictLine data={d} check="noise">
        {pc(s.money)} of the runs with up to half a bar of noise made money{s.kept == null ? '.' : `, and the middle one kept ${pc(s.kept)} of the edge.`}
      </VerdictLine>

      <Panel title={`${count(s.done)} runs on slightly different prices`} subtitle="Every price is nudged up or down at random. The noise is measured against a usual one-minute bar: 50% means half a bar.">
        <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
          <Stat label="Made money" value={pc(s.money)} sub={`of ${count(upTo)} runs up to 50% noise`} />
          <Stat label="Middle profit factor" value={two(s.middle)} sub={own == null ? 'up to 50% noise' : `up to 50% noise, yours ${two(own)}`} />
          <Stat label="Edge kept" value={s.kept == null ? '–' : pc(s.kept)} sub={s.kept == null ? 'your version has no edge above 1.00 to keep' : 'middle run, holds at 50% or more'} />
          <Stat label="Runs that lost money" value={count(drawn.filter((p) => p.kind === 'bad').length)} sub="over the whole noise scale" />
        </div>
        <ChartTitle legend={<>
          <DotKey kind="good">Made money</DotKey>
          <DotKey kind="bad">Lost money</DotKey>
          <Key color="var(--color-neutral-50)">Middle run</Key>
          <OwnKey>Your version, real prices</OwnKey>
        </>}>{''}</ChartTitle>
        <Scatter dots={drawn} xMax={1} xFormat={share} xLabel="Noise, as a share of a usual one-minute bar" height={360} own={own} limit={{ x: 0.5, label: 'Verdict counts up to here' }} line={middle}
          tip={(k) => (
            <>
              <div className="font-medium">Profit factor {two(drawn[k].y)}</div>
              <div className="text-neutral-400">Noise {(drawn[k].x * 100).toFixed(1)}% of a bar</div>
            </>
          )} />
        <p className="mt-2 text-xs text-neutral-500">The edge is what the profit factor has above 1.00. Keeping 50% of it means the middle run is halfway between break-even and your version.{lost > 0 && ` ${count(lost)} runs have no profit factor (no losing trade) and are not drawn.`}</p>
      </Panel>

      {d.late ? <Late d={d} /> : (
        <div className="surface rounded-md border border-neutral-800 px-5 py-4 text-neutral-400">Late entries and slippage are still waiting in the background run.</div>
      )}
    </>
  )
}

function Late({ d }: { d: Robust }) {
  const l = d.late!, own = d.own?.pf ?? null
  const x = l.pf[l.minutes.indexOf(2)] ?? null, y = l.cost[l.ticks.indexOf(2)] ?? null
  return (
    <>
      <VerdictLine data={d} check="late">
        Entering 2 minutes late gives a profit factor of {two(x)}, 2 ticks of slippage a side {two(y)}{own == null ? '.' : `. Yours is ${two(own)}.`}
      </VerdictLine>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Small title="Entering late" subtitle="Every entry comes this many minutes after the signal." at={l.minutes} pf={l.pf} own={own} mark={0} markName="On time, yours" label="Minutes late" unit={(v) => `${v} ${v === 1 ? 'minute' : 'minutes'} late`} />
        <Small title="Paying more" subtitle="Slippage on every fill, in and out. The usual figure is 1 tick." at={l.ticks} pf={l.cost} own={own} mark={1} markName="1 tick, the standard" label="Slippage, ticks a side" unit={(v) => `${v} ${v === 1 ? 'tick' : 'ticks'} a side`} />
      </div>
    </>
  )
}

function Small(p: { title: string; subtitle: string; at: number[]; pf: Num[]; own: Num; mark: number; markName: string; label: string; unit: (v: number) => string }) {
  const rows = p.at.map((x, i) => ({ x, y: p.pf[i] }))
  const half = p.own != null && p.own > 1 ? 1 + (p.own - 1) / 2 : null
  const axis = niceAxis([1, half, ...real(p.pf)], 4)
  return (
    <Panel title={p.title} subtitle={p.subtitle}>
      <ChartTitle legend={<>
        <Key color="var(--color-neutral-50)">Profit factor</Key>
        <Key color={COLORS.benchmark} dashed>Break-even</Key>
        {half !== null && <LineKey color="var(--color-neutral-300)" dash="1 4">Half the edge, {two(half)}</LineKey>}
        <Key color="var(--color-neutral-500)" glyph="│">{p.markName}</Key>
      </>}>{''}</ChartTitle>
      <ResponsiveContainer width="100%" height={250}>
        <LineChart data={rows} margin={{ top: 8, right: 20, bottom: 18, left: 0 }}>
          <CartesianGrid vertical={false} stroke={COLORS.grid} />
          <XAxis dataKey="x" type="number" domain={[p.at[0], p.at[p.at.length - 1]]} ticks={p.at} interval={0} tick={AXIS_TICK} stroke={COLORS.axis} tickLine={false} label={{ value: p.label, position: 'bottom', offset: 2, fill: COLORS.tick, fontSize: 12 }} />
          {valueAxis(tickText(axis.ticks), { domain: axis.domain, ticks: axis.ticks, width: 44 })}
          <ReferenceLine y={1} stroke={COLORS.benchmark} strokeDasharray="5 4" />
          {half !== null && <ReferenceLine y={half} stroke="var(--color-neutral-300)" strokeDasharray="1 4" />}
          <ReferenceLine x={p.mark} stroke="var(--color-neutral-500)" />
          <Tooltip {...TOOLTIP_STYLE} isAnimationActive={false} cursor={{ stroke: COLORS.axis }} formatter={(v: unknown) => [typeof v === 'number' ? two(v) : '– (no losing trade)', 'Profit factor']} labelFormatter={(v: unknown) => p.unit(Number(v))} />
          <Line dataKey="y" stroke="var(--color-neutral-50)" strokeWidth={2} dot={{ r: 3, fill: 'var(--color-neutral-50)', stroke: 'none' }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
      {p.pf.some((v) => v == null) && <p className="mt-2 text-xs text-neutral-500">A gap: no losing trade there, so there is no profit factor.</p>}
    </Panel>
  )
}
