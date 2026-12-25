// One evaluation: started on every real day, or in random histories built from those days.
import { useMemo, useState } from 'react'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, XAxis } from 'recharts'
import { cutFor, cutText, pc, useApp, wholeDays, type Plan } from '../app'
import { tooltip, valueAxis } from '../components/chart'
import { PathsChart } from '../components/PathsChart'
import { FACTS, Rows, RulesLine, useTerms, WhenBars } from '../components/prop-parts'
import { AsyncNotice, HeaderActions, Key, Muted, Panel, Segmented, Stat } from '../components/ui'
import { useEvaluations } from '../hooks'
import HoldsUp from '../components/HoldsUp'
import { median, type Day, type Start } from '../prop'
import { RangeLine } from './PassRange'
import { StressLine } from './StressTest'
import { useLogRange } from '../prop-money'
import { useRandom } from '../prop-run'
import { cash, slowed, type Terms } from '../prop-terms'
import type { FanRow } from '../prop-worker'
import { AXIS_TICK, CHART_MARGIN, COLORS } from '../theme'
import { niceTicks } from '../transform'

const whole = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '—' : Math.round(v).toLocaleString('en-US'))
const days1 = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '—' : String(Math.round(v * 10) / 10))

/** What the failed accounts had in common, read from their real days. */
function whyFailed(starts: Start[], days: Day[], plan: Plan, t: Terms) {
  const eps = plan.cap * 1e-10, out = starts.flatMap((s, i) => {
    if (s.end !== 'fail' || s.why === 'idle') return []
    const before = s.path.at(-2)!, floor = s.floor.at(-2)!, peak = Math.max(...s.path.slice(0, -1))
    let b = before, open = false
    if (t.byDay) for (const [p, m] of days[i + s.days - 1].t) {
      const hit = (v: number) => v <= floor + eps
      if (hit(b + m)) { open = !hit(b + p); break }
      b += p
    }
    return [{ days: s.days, peak, open, lost: before - s.path.at(-1)! }]
  })
  return { n: out.length, share: (f: (x: (typeof out)[number]) => boolean) => out.filter(f).length / out.length, days: median(out.map((x) => x.days)), peak: median(out.map((x) => x.peak)), lost: median(out.map((x) => x.lost)) }
}
function Why({ starts, days }: { starts: Start[]; days: Day[] }) {
  const { plan } = useApp(), $ = cash(plan), t = useTerms(), w = useMemo(() => whyFailed(starts, days, plan, t), [starts, days, plan, t])
  const idle = starts.filter((s) => s.why === 'idle').length
  if (!w.n) return <Panel title="Why accounts failed"><Muted>{idle ? `${whole(idle)} closed for not trading long enough, none lost its money.` : 'None failed.'}</Muted></Panel>
  const g = t.rounds[0].goal, reached: [string, number][] = [
    ['Never ahead at the end of a day', w.share((x) => x.peak <= 0)],
    [`Ahead, by less than ${$(g / 2)}`, w.share((x) => x.peak > 0 && x.peak < g / 2)],
    [`Ahead by ${$(g / 2)} or more`, w.share((x) => x.peak >= g / 2 && x.peak < g)],
    ...(t.rounds[0].share ? [['Reached the target, but one day was too big a part of it', w.share((x) => x.peak >= g)] as [string, number]] : []),
  ]
  return (
    <Panel title="Why accounts failed" subtitle={`${[['floor', 'hit the loss floor'], ['daily', 'hit the daily limit'], ['time', 'ran out of time'], ['idle', 'closed for not trading']].map(([k, x]) => [starts.filter((s) => s.why === k).length, x] as const).filter(([n]) => n).map(([n, x]) => `${whole(n)} ${x}`).join(', ')}. ${idle ? 'One small trade in time would have kept those open. Below, only the others' : 'How far they had got before that'}:`}>
      <ul className="mb-3 space-y-2 text-sm">
        {reached.map(([k, v]) => (
          <li key={k}>
            <div className="flex justify-between gap-3"><span className="text-neutral-300">{k}</span><span className="text-neutral-100">{pc(v)}</span></div>
            <div className="mt-1 h-1 bg-neutral-800"><div className="h-full bg-neutral-400" style={{ width: `${v * 100}%` }} /></div>
          </li>
        ))}
      </ul>
      <Rows rows={[
        ['Median days until it failed', wholeDays(w.days)],
        ['Median loss on the last day', $(w.lost)],
        [`Last day alone lost ${$(t.loss / 2)} or more`, pc(w.share((x) => x.lost >= t.loss / 2))],
        t.byDay && ['An open loss hit the floor, but the trade closed above it', pc(w.share((x) => x.open))],
      ]} />
    </Panel>
  )
}

/** The same settings with winners cut and without, for plans with a consistency rule. */
function CutLine({ levels }: { levels: number[] }) {
  const on = useEvaluations({ cut: '1' }), off = useEvaluations({ cut: '0' })
  if (on.status !== 'done' || off.status !== 'done') return <p className="mt-3 text-sm text-neutral-400">{on.status === 'error' || off.status === 'error' ? 'Cutting winners could not be compared.' : 'Comparing with winners cut…'}</p>
  const say = ({ sum: s }: typeof on.data) => <span className="text-neutral-100">{pc(s.pass, 1)}{Number.isFinite(s.days) && ` in ${wholeDays(s.days)} ${wholeDays(s.days) === '1' ? 'day' : 'days'}`}</span>
  return <p className={'mt-3 text-sm text-neutral-400 ' + (on.busy || off.busy ? 'opacity-50' : '')}>Cutting winners at {cutText(levels)}: {say(on.data)}, against {say(off.data)} without.</p>
}

function Real() {
  const { plan, info, go } = useApp(), t = useTerms(), round = t.rounds[0], cut = cutFor(plan, info)
  const state = useEvaluations(), d = state.status === 'done' ? state.data : null
  const count = useMemo(() => {
    const by = { pass: [] as number[], fail: [] as number[] }
    for (const s of d?.starts ?? []) if (s.end !== 'open') by[s.end][s.days] = (by[s.end][s.days] ?? 0) + 1
    return by
  }, [d]), slow = useMemo(() => (d && t.rounds.length === 1 ? slowed(d.starts, round) : null), [d, t, round])
  if (!d) return <AsyncNotice state={state} what="every evaluation" errorTitle="The evaluations could not be run" />
  const s = d.sum, good = t.good, idle = d.starts.filter((x) => x.why === 'idle').length
  return (
    <div className={'space-y-4 transition-opacity ' + (state.busy ? 'opacity-50' : '')}>
      <Panel title={t.chance} subtitle={`One account started on each of ${whole(s.n)} real trading days, traded on what came next. Neighbouring starts share most of their trades.`}>
        <div className={FACTS}>
          <Stat label={t.Good} value={pc(s.pass)} sub={`${whole(s.pass * s.n)} accounts`} className="text-emerald-300" />
          <Stat label="Failed" value={pc(s.fail)} sub={`${whole(s.fail * s.n)} accounts${idle ? `, ${whole(idle)} for not trading` : ''}`} className="text-red-300" />
          <Stat label="Still open" value={pc(s.open)} sub="when the period ends" />
          <Stat label="Coin flip" value={pc(d.flip.pass)} sub={`this is ${Math.abs(Math.round((s.pass - d.flip.pass) * 100))} ${Math.abs(Math.round((s.pass - d.flip.pass) * 100)) === 1 ? 'point' : 'points'} ${s.pass >= d.flip.pass ? 'better' : 'worse'}`} />
          <Stat label="Median trading days" value={wholeDays(s.days)} sub={Number.isFinite(s.days) ? 'days with a trade' : `none ${good}`} />
          <Stat label="Median calendar days" value={wholeDays(s.calendar)} sub={!Number.isFinite(s.calendar) ? `none ${good}` : s.calendar < 14 ? 'weekends counted' : `about ${days1(s.calendar / 7)} weeks`} />
          {slow !== null && <Stat label="Slowed by consistency" value={pc(slow)} sub="target reached, had to go on" />}
        </div>
        {!cut.why && <CutLine levels={cut.levels} />}
        <RangeLine />
        <StressLine />
      </Panel>
      <HoldsUp />
      <Panel title="Every account" subtitle="Balance by trading day, from the start. Click a line to open it on the chart." actions={<span className="flex flex-wrap gap-4 text-xs text-neutral-400"><Key color="var(--up)">{good}</Key><Key color="var(--down)">failed</Key><Key color={COLORS.tick}>still open</Key></span>}>
        <PathsChart starts={d.starts} goal={round.goal} loss={t.loss} height="clamp(300px, 46vh, 520px)" onPick={(x) => { sessionStorage.setItem('sim-start', x.d0); go('chart') }} />
      </Panel>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title={t.instant ? 'When they covered the price or failed' : 'When they passed and failed'} subtitle="Accounts per trading day. Point at a bar for the exact chance.">
          {count.pass.length || count.fail.length ? <WhenBars pass={count.pass} fail={count.fail} n={s.n} good={good} /> : <Muted>All are still open.</Muted>}
        </Panel>
        <Why starts={d.starts} days={d.days} />
      </div>
    </div>
  )
}

const band90 = (r: FanRow) => [r.p5, r.p95], band50 = (r: FanRow) => [r.p25, r.p75], PATHS = Array.from({ length: 20 }, (_, j) => (r: FanRow) => r.paths[j])
/** The range of random evaluations, with the target and the starting floor. */
function Fan({ rows }: { rows: FanRow[] }) {
  const { plan } = useApp(), t = useTerms(), goal = t.rounds[0].goal, $ = cash(plan), last = rows[rows.length - 1].t
  const lo = Math.min(-t.loss * 1.08, ...rows.map((r) => r.p5)), hi = Math.max(goal * 1.08, ...rows.map((r) => r.p95))
  return (
    <ComposedChart responsive width="100%" height={360} data={rows} margin={CHART_MARGIN}>
      <CartesianGrid stroke={COLORS.grid} vertical={false} />
      <XAxis dataKey="t" type="number" domain={[0, last]} ticks={niceTicks(0, last).filter((t) => t && Number.isInteger(t))} tick={AXIS_TICK} stroke={COLORS.axis} tickLine={false} tickFormatter={(t: number) => `day ${t}`} />
      {valueAxis((v) => $(v), { domain: [lo, hi], ticks: niceTicks(lo, hi, 6) })}
      {tooltip((v) => (Array.isArray(v) ? `${$(v[0])} to ${$(v[1])}` : $(v as number)), (t) => `day ${String(t)}`)}
      <Area dataKey={band90} name="9 in 10" stroke="none" fill={COLORS.fan} fillOpacity={0.1} dot={false} activeDot={false} isAnimationActive={false} />
      <Area dataKey={band50} name="Middle half" stroke="none" fill={COLORS.fan} fillOpacity={0.18} dot={false} activeDot={false} isAnimationActive={false} />
      {PATHS.map((key, j) => <Line key={j} dataKey={key} stroke={COLORS.path} strokeOpacity={0.35} strokeWidth={0.75} dot={false} activeDot={false} tooltipType="none" isAnimationActive={false} />)}
      <Line dataKey="p50" name="Median" stroke={COLORS.fan} strokeWidth={2} dot={false} isAnimationActive={false} />
      <ReferenceLine y={goal} stroke="var(--up)" />
      <ReferenceLine y={-t.loss} stroke="var(--down)" />
    </ComposedChart>
  )
}
/** The simulator's assumption flags in plain words. An unknown one is shown as the simulator wrote it. */
const FLAGS: Record<string, string> = {
  'trades-resolve-same-day': 'A trade counts in full on the day it was opened, also when it was held longer.',
  'post-target-min-days-risk-free': 'If the target is reached before the minimum number of days, the days left are counted without a trade.',
  'consistency-stop-rule': 'When one day is too big a part of the profit, trading goes on until it no longer is. No trade is skipped to help with that.',
  'attempts-iid': 'Every new attempt starts fresh and trades the same way. Losing does not change the trader.',
  'monthly-billing-approximation': 'A month is counted as 21 days with a trade. A strategy that trades less often pays more months than shown.',
  'funded-withdrawal-model': 'Once funded, the most the rules allow is taken out as soon as they allow it.',
  'funded-consistency-window-approximated': 'Consistency once funded is checked per payout, not over the whole account.',
  'abandoned-attempts-are-failures': 'An attempt that is still open after 1,500 days counts as failed.',
}
function Random() {
  const { plan, set, info } = useApp(), t = useTerms(), $ = cash(plan), cut = cutFor(plan, info)
  const state = useRandom(), range = useLogRange(), real = useEvaluations(), d = state.status === 'done' ? state.data : null
  if (!d) return <AsyncNotice state={state} what="2,000 random histories" errorTitle="The simulation could not be run" />
  const { perAttempt: a, journey: j, drawdown, assumptions, meta } = d.sim, f = j.daysToFunded, c = j.costGivenFunded, dd = (v: number) => $((v / 100) * plan.cap), none = !f
  const goal = t.instant ? 'Accounts needed' : 'Attempts needed', p = a.passProbabilityCi
  return (
    <div className={'space-y-4 transition-opacity ' + (state.busy ? 'opacity-50' : '')}>
      <Panel title={`${t.chance}, in random order`} subtitle={`${whole(meta.paths)} made-up histories from the same trading days, drawn in runs of about 10 days so good and bad stretches stay together. They keep buying until one works, at most ${j.attemptCap} times.`}>
        <div className={FACTS}>
          <Stat label={t.Good} value={pc(a.passProbability)} className="text-emerald-300" sub={real.status === 'done' && !real.busy ? `real history ${pc(real.data.sum.pass)}${real.data.sum.open >= 0.05 ? `, ${pc(real.data.sum.open)} still open` : ''}` : undefined} />
          {!(range.status === 'done' && !range.data) && <Stat label="95% range" value={range.status === 'done' && !range.busy && range.data ? `${Math.round(range.data[0] * 100)} to ${Math.round(range.data[1] * 100)}%` : range.status === 'error' ? '—' : '…'} sub="if the log had met other days" />}
          <Stat label="Coin flip" value={real.status === 'done' ? pc(real.data.flip.pass) : '…'} sub="same trades, no average profit" />
          <Stat label="Median trading days" value={wholeDays(d.days)} sub={d.p90 === null ? 'none passed' : `9 in 10 within ${wholeDays(d.p90)}`} />
          <Stat label={goal} value={none ? '—' : j.attempts.mean.toFixed(1)} sub={none ? 'never in these runs' : `9 in 10 within ${whole(j.attempts.p90)}`} />
          <Stat label={t.instant ? 'Paid until then' : 'Cost until passed'} value={c ? $(c.p50) : '—'} sub={c ? `9 in 10 under ${$(c.p90)}` : `${$(j.cost.p50)} spent without it`} />
          <Stat label="Trading days in all" value={wholeDays(f?.p50)} sub={f ? `9 in 10 within ${wholeDays(f.p90)}` : undefined} />
        </div>
      </Panel>
      <Panel title="Where the balance goes" subtitle={`${t.rounds.length > 1 ? 'First round of the first' : 'First'} attempt of every history. An account that is over keeps its last balance.`} actions={<span className="flex flex-wrap gap-3 text-xs text-neutral-400"><Key color={COLORS.fan}>median</Key><Key color={COLORS.fan} glyph="▒">middle half, 9 in 10</Key><Key color="var(--up)">target</Key><Key color="var(--down)">{t.fixedFloor ? 'floor' : 'floor at the start'}</Key></span>}>
        <Fan rows={d.fan} />
      </Panel>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title={t.instant ? 'When they covered the price or failed' : 'When they passed and failed'} subtitle="First attempts per trading day. Point at a bar for the exact chance."><WhenBars pass={d.pass} fail={d.fail} n={meta.paths} good={t.good} /></Panel>
        <Panel title="Drops and waiting" subtitle="Deepest fall from a high, over all attempts of a history, and the longest wait for a new high in one attempt.">
          <table className="mb-1 w-full text-sm [&_td]:py-1.5 [&_td]:text-right [&_td:first-child]:text-left [&_th]:pb-1 [&_th]:text-right [&_th]:font-normal">
            <thead className="text-neutral-400"><tr><th /><th>median</th><th>1 in 4</th><th>1 in 20</th></tr></thead>
            <tbody className="text-neutral-100 [&_td:first-child]:text-neutral-400 [&_tr]:border-t [&_tr]:border-neutral-800">
              <tr><td>Deepest drop</td>{[drawdown.maxDrawdownPct.p50, drawdown.maxDrawdownPct.p75, drawdown.maxDrawdownPct.p95].map((v, i) => <td key={i}>{dd(v)}</td>)}</tr>
              <tr><td>Days without a new high</td>{[a.stagnationDays.p50, a.stagnationDays.p75, a.stagnationDays.p95].map((v, i) => <td key={i}>{whole(v)}</td>)}</tr>
            </tbody>
          </table>
          <Rows rows={[...(t.rounds.length > 1 ? a.steps.map((x): [string, string] => [`Round ${x.index + 1} passed, once reached`, pc(x.passProbability)]) : []), ['Average days when it works', whole(a.avgDaysWhenPassed)], ['Average days when it fails', whole(a.avgDaysWhenFailed)], ['Error of the pass chance from drawing at random', `${pc(p.low, 1)} to ${pc(p.high, 1)}`]]} />
        </Panel>
      </div>
      <Panel title="What this simulation simplifies">
        <ul className="grid gap-x-8 gap-y-1.5 text-sm text-neutral-300 xl:grid-cols-2">
          {assumptions.flags.filter((x) => !x.id.startsWith('funded-')).map((x) => <li key={x.id}>{x.id === 'consistency-stop-rule' && set.cut === '1' && !cut.why ? `Winners are cut at ${cutText(cut.levels)} a day, so no day breaks the consistency rule.` : (FLAGS[x.id] ?? x.detail)}</li>)}
          {range.status === 'done' && range.data && <li>The 95% range covers luck. It does not cover a market that changes.</li>}
        </ul>
      </Panel>
    </div>
  )
}

export default function Evaluation() {
  const [view, setView] = useState<'real' | 'random'>(() => (localStorage.getItem('sim-evaluation') === 'random' ? 'random' : 'real'))
  return (
    <div className="space-y-4 p-4">
      <HeaderActions><Segmented label="History" value={view} options={[{ value: 'real', label: 'Real history' }, { value: 'random', label: 'Monte Carlo' }]} onChange={(v) => { localStorage.setItem('sim-evaluation', v); setView(v) }} /></HeaderActions>
      <RulesLine />
      {view === 'real' ? <Real /> : <Random />}
    </div>
  )
}
