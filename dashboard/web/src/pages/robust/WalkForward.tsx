// Every year the settings are picked again from the years before. And how likely it is that picking the best version is only luck.
import { useApp, usd, tone } from '../../app'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, XAxis, YAxis } from 'recharts'
import { CELL, HEAD, TABLE } from '../../all-parts'
import { dateAxis, moneyTip, niceAxis, shortMoney, tooltip, valueAxis, zeroLine } from '../../components/chart'
import { ChartTitle, Key, Panel, Stat } from '../../components/ui'
import type { Robust } from '../../robust'
import { RobustPage, VerdictLine } from '../../robust-parts'
import { NONE, num2 } from '../../robust-tables'
import { AXIS_TICK, COLORS } from '../../theme'

const LINES = [
  { key: 'own', name: 'Its own fixed settings', color: COLORS.fixed, dash: undefined, width: 1.5 },
  { key: 'walk', name: 'Walk-forward', color: COLORS.strategy, dash: undefined, width: 2 },
  { key: 'average', name: 'Average of all versions', color: COLORS.score, dash: '5 4', width: 1.25 },
] as const
const share = (v: number) => `${Math.round(100 * v)}%`

export default function WalkForward() {
  // Market changes is there for every strategy, so a missing walk-forward can be explained here.
  return <RobustPage need="regime">{(d) => <Body d={d} />}</RobustPage>
}

function Body({ d }: { d: Robust }) {
  const { info } = useApp(), w = d.walk
  if (!w) return (
    <div className="surface rounded-md border border-neutral-800 px-5 py-4 text-neutral-300">
      {d.logonly ? `${info.name} is only known by its trade log. Walk-forward has to run its rules again, so the rules must be added to the robustness engine first.`
        : `No walk-forward for ${info.name}: it needs at least five years in which settings could be picked from the three years before.`}
    </div>
  )
  const rows = w.months.map((m, i) => ({ date: `${m}-01`, own: w.own[i], walk: w.walk[i], average: w.average[i] }))
  const y = niceAxis([0, ...w.own, ...w.walk, ...w.average])
  const last = w.walk.length - 1, first = w.years[0].year, end = w.years[w.years.length - 1].year
  const months = (year: number) => w.months.filter((m) => m.startsWith(`${year}-`)).length
  const made = (k: 'own' | 'walk' | 'average') => w.years.filter((x) => x[k] > 0).length
  return (
    <>
      <VerdictLine data={d} check="walk">From {first} to {end}, walk-forward made {usd(w.walk[last])} and the fixed settings {usd(w.own[last])}, on 1 MNQ.</VerdictLine>
      <div className="grid items-start gap-4 2xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel title="Money added up over the years" subtitle="Each year the version that did best in the three years before is used. 1 MNQ, after costs.">
          <ChartTitle legend={LINES.map((l) => <Key key={l.key} color={l.color} dashed={!!l.dash}>{l.name}</Key>)}>Dollars, added up, by month</ChartTitle>
          <div className="h-96">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 8 }}>
                <CartesianGrid stroke={COLORS.grid} vertical={false} />
                {dateAxis(rows)}
                {valueAxis(shortMoney, { domain: y.domain, ticks: y.ticks })}
                {tooltip(moneyTip, (v) => new Date(`${v}T12:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }))}
                {zeroLine()}
                {LINES.map((l) => <Line key={l.key} dataKey={l.key} name={l.name} stroke={l.color} strokeWidth={l.width} strokeDasharray={l.dash} dot={false} isAnimationActive={false} />)}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Year by year" subtitle="Pick beat: share of all versions that did worse that year than the version picked for it.">
          <ChartTitle legend={<><Key color={COLORS.fixed} glyph="■">Fixed settings</Key><Key color={COLORS.strategy} glyph="■">Walk-forward</Key></>}>Result of each year</ChartTitle>
          <div className="mb-4 h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={w.years} margin={{ top: 8, right: 16, bottom: 0, left: 8 }} barGap={2} barCategoryGap="24%">
                <CartesianGrid stroke={COLORS.grid} vertical={false} />
                <XAxis dataKey="year" tick={AXIS_TICK} stroke={COLORS.axis} tickLine={false} tickMargin={6} />
                {valueAxis(shortMoney, niceAxis([0, ...w.years.flatMap((x) => [x.own, x.walk])], 4))}
                {tooltip(moneyTip, (v) => String(v))}
                {zeroLine()}
                <Bar dataKey="own" name="Fixed settings" fill={COLORS.fixed} maxBarSize={22} isAnimationActive={false} />
                <Bar dataKey="walk" name="Walk-forward" fill={COLORS.strategy} maxBarSize={22} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <table className={TABLE} aria-label="Result of each year">
            <thead><tr>
              <th className={HEAD + '!pl-0 text-left'}>Year</th><th className={HEAD + 'text-right'}>Fixed settings</th><th className={HEAD + 'text-right'}>Walk-forward</th>
              <th className={HEAD + 'text-right'}>Average version</th><th className={HEAD + '!pr-0 text-right'} title="Share of all versions that did worse that year than the version walk-forward picked">Pick beat</th>
            </tr></thead>
            <tbody>
              {w.years.map((x) => (
                <tr key={x.year} className="hover:bg-neutral-800/60">
                  <td className={CELL + '!pl-0'}>{x.year}{months(x.year) < 12 && <span className="text-neutral-500"> ({months(x.year)} months)</span>}</td>
                  {([x.own, x.walk, x.average] as const).map((v, i) => <td key={i} className={CELL + 'text-right ' + tone(v)}>{usd(v)}</td>)}
                  <td className={CELL + '!pr-0 text-right'}>{share(x.place)}</td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td className={CELL + '!pl-0'}>All years</td>
                {([w.own[last], w.walk[last], w.average[last]] as const).map((v, i) => <td key={i} className={CELL + 'text-right ' + tone(v)}>{usd(v)}</td>)}
                <td className={CELL + '!pr-0 text-right'}>{NONE}</td>
              </tr>
              <tr className="text-neutral-400">
                <td className={CELL + '!pl-0'}>Years that made money</td>
                {(['own', 'walk', 'average'] as const).map((k) => <td key={k} className={CELL + 'text-right'}>{made(k)} of {w.years.length}</td>)}
                <td className={CELL + '!pr-0'} />
              </tr>
            </tbody>
          </table>
        </Panel>
      </div>
      <Luck pick={d.pick} />
    </>
  )
}

function Luck({ pick }: { pick: Robust['pick'] }) {
  const title = 'Chance that picking the best version is only luck'
  if (!pick) return <Panel title={title}><p className="text-neutral-400">{NONE} Not worked out: it needs at least 100 versions that trade in enough months.</p></Panel>
  const total = pick.hist.reduce((a, b) => a + b, 0), wide = 100 / pick.hist.length
  const bars = pick.hist.map((n, i) => ({ at: (i + 0.5) * wide, part: (100 * n) / total }))
  const y = niceAxis([0, ...bars.map((b) => b.part)], 4)
  return (
    <Panel title={title} subtitle={`History is cut into 16 pieces and split into two halves in every possible way. The best version of one half is then judged in the other half. ${pick.versions.toLocaleString('en-US')} versions. Method: probability of backtest overfitting (CSCV), Bailey and Lopez de Prado.`}>
      <div className="grid items-start gap-x-8 gap-y-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Stat label="Below the middle in the other half" value={share(pick.worse)} sub="of all splits. Picking blind would give about 50%." />
            <Stat label="Lost money in the other half" value={share(pick.loses)} sub="of all splits" />
          </div>
          <p className="max-w-[70ch] text-neutral-300">A high first number means the versions are nearly alike, or their ranking does not carry over to other years. Searching for the best settings then brings nothing. By itself it does not say the strategy is bad.</p>
          <div>
            <p className="mb-1 text-xs text-neutral-400">Return against its swings over a year (Sharpe ratio), middle of all splits</p>
            <div className="grid grid-cols-3 gap-4">
              <Stat label="Best version, half it was picked from" value={num2(pick.before)} />
              <Stat label="Same version, other half" value={num2(pick.after)} />
              <Stat label="Usual version, other half" value={num2(pick.usual)} />
            </div>
          </div>
          <p className="text-xs text-neutral-400">In the middle split, the picked version beat {share(pick.place)} of all versions in the other half.</p>
        </div>
        <div className="min-w-0">
          <ChartTitle legend={<><Key color={COLORS.hist} glyph="■">Splits</Key><Key color={COLORS.exit} dashed>Middle, 50%</Key></>}>Where the best version landed in the other half</ChartTitle>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bars} margin={{ top: 8, right: 16, bottom: 18, left: 8 }} barCategoryGap={1}>
                <CartesianGrid stroke={COLORS.grid} vertical={false} />
                <XAxis dataKey="at" type="number" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v) => `${v}%`} tick={AXIS_TICK} stroke={COLORS.axis} tickLine={false} tickMargin={6} label={{ value: 'Share of versions it beat (100% is the top)', position: 'insideBottom', offset: -14, fill: COLORS.tick, fontSize: 12 }} />
                <YAxis width={58} domain={y.domain} ticks={y.ticks} tickFormatter={(v: number) => `${v}%`} tick={AXIS_TICK} axisLine={false} tickLine={false} label={{ value: 'Share of all splits', angle: -90, position: 'insideLeft', fill: COLORS.tick, fontSize: 12, style: { textAnchor: 'middle' } }} />
                {tooltip((v) => `${Number(v).toFixed(1)}% of splits`, (v) => `Beat ${Number(v) - wide / 2}% to ${Number(v) + wide / 2}% of versions`)}
                <Bar dataKey="part" name="Splits" fill={COLORS.hist} isAnimationActive={false} />
                <ReferenceLine x={50} stroke={COLORS.exit} strokeDasharray="4 3" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </Panel>
  )
}
