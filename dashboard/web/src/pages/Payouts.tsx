// What is left after fees: any 12 months, one funded account, and this period in order. All money comes from prop-money.ts.
import { useEvaluations } from '../hooks'
import { rulesOf } from '../prop'
import { useMemo, useState } from 'react'
import { Bar, CartesianGrid, BarChart, Cell, ComposedChart, Line, ReferenceLine, Tooltip, XAxis } from 'recharts'
import { day, pc, sizeName, tone, useApp, type Settings } from '../app'
import { dateAxis, monthName, niceAxis, shortMoney, tooltip, valueAxis } from '../components/chart'
import { Pick, Rows, useFunded, useTerms } from '../components/prop-parts'
import { Smart } from '../components/prop-smart'
import { sizesFor } from '../components/Sidebar'
import { AsyncNotice, HeaderActions, Key, Muted, Panel, Segmented, Stat, Toggle } from '../components/ui'
import { useMoney, useMoneyTerms, type Money } from '../prop-money'
import { WhereMoney } from '../payout-parts'
import { useRandom } from '../prop-run'
import { cash } from '../prop-terms'
import { AXIS_TICK, CHART_MARGIN, COLORS, TOOLTIP_STYLE } from '../theme'
import { histogramRows, type HistRow } from '../transform'

const whole = (v: number | null) => (v === null ? '—' : Math.round(v).toLocaleString('en-US'))

/** How often a 12-month stretch ended where. The bins meet at zero, so losing and winning never share a bar. */
function Spread({ m }: { m: Money }) {
  const { plan } = useApp(), $ = cash(plan)
  const { rows, ticks, domain } = useMemo(() => {
    const { ticks } = niceAxis([...m.net, 0], 24), step = ticks[1] - ticks[0], counts = ticks.slice(1).map(() => 0)
    for (const v of m.net) counts[Math.min(counts.length - 1, Math.floor((v - ticks[0]) / step + 1e-9))]++
    const wide = niceAxis([ticks[0], ticks[ticks.length - 1]], 5).ticks
    return { rows: histogramRows(counts, ticks), ticks: wide.filter((t) => t >= ticks[0] && t <= ticks[ticks.length - 1]), domain: [ticks[0], ticks[ticks.length - 1]] as [number, number] }
  }, [m])
  return (
    <BarChart responsive width="100%" height={180} data={rows} margin={{ ...CHART_MARGIN, left: 16, right: 16 }} barCategoryGap={1}>
      <XAxis dataKey="mid" type="number" domain={domain} ticks={ticks} tick={AXIS_TICK} stroke={COLORS.axis} tickLine={false} tickMargin={6} tickFormatter={shortMoney} />
      <Tooltip {...TOOLTIP_STYLE} isAnimationActive={false} cursor={{ fill: COLORS.tick, fillOpacity: 0.15 }} labelFormatter={(_, p) => { const r = p?.[0]?.payload as HistRow | undefined; return r ? `${$(r.lo)} to ${$(r.hi)}` : '' }} formatter={(_v, _n, item) => [pc((item.payload as HistRow).share, 1), 'of all stretches']} />
      <Bar dataKey="count" isAnimationActive={false}>{rows.map((r) => <Cell key={r.mid} fill={r.hi <= 0 ? 'var(--down)' : 'var(--up)'} fillOpacity={0.8} />)}</Bar>
      {m.mid !== null && <ReferenceLine x={m.mid} stroke={COLORS.strategy} strokeWidth={1.5} label={{ value: 'median', position: m.mid < (domain[0] + domain[1]) / 2 ? 'insideTopLeft' : 'insideTopRight', fill: 'var(--color-neutral-200)', fontSize: 12 }} />}
    </BarChart>
  )
}
function Months({ m, spent }: { m: Money; spent: boolean }) {
  const { plan } = useApp(), $ = cash(plan)
  const rows = useMemo(() => {
    const out: { date: string; pay: number; cost: number; net: number; spent: number }[] = [], at = new Map<string, (typeof out)[number]>()
    for (let y = Number(m.first.slice(0, 4)), k = Number(m.first.slice(5, 7)); ; k === 12 ? (y++, (k = 1)) : k++) {
      const date = `${y}-${String(k).padStart(2, '0')}`
      if (date > m.end.slice(0, 7)) break
      const r = { date: `${date}-01`, pay: 0, cost: 0, net: 0, spent: 0 }
      out.push(r)
      at.set(date, r)
    }
    for (const [d, v] of m.ev) { const r = at.get(d.slice(0, 7)); if (r) r[v > 0 ? 'pay' : 'cost'] += v }
    let net = 0, sum = 0
    for (const r of out) { r.net = net += r.pay + r.cost; r.spent = sum -= r.cost }
    return out
  }, [m])
  return (
    <ComposedChart responsive width="100%" height={320} data={rows} margin={CHART_MARGIN} stackOffset="sign" barCategoryGap={rows.length > 60 ? 1 : '25%'}>
      <CartesianGrid stroke={COLORS.grid} vertical={false} />
      {dateAxis(rows)}
      {valueAxis(shortMoney, niceAxis([0, ...rows.flatMap((r) => [r.pay, r.cost, r.net, spent ? r.spent : 0])], 6))}
      {tooltip((v) => $(v as number), (d) => monthName(String(d)))}
      <ReferenceLine y={0} stroke={COLORS.axis} />
      <Bar dataKey="pay" name="Paid out" stackId="m" fill="var(--up)" isAnimationActive={false} />
      <Bar dataKey="cost" name="Spent" stackId="m" fill="var(--down)" isAnimationActive={false} />
      {spent && <Line dataKey="spent" name="Spent so far" stroke={COLORS.benchmark} strokeWidth={1.5} strokeDasharray="4 3" dot={false} isAnimationActive={false} />}
      <Line dataKey="net" name="Net so far" stroke={COLORS.strategy} strokeWidth={2} dot={false} isAnimationActive={false} />
    </ComposedChart>
  )
}
/** LuxAlgo's own funded stage next to the numbers above. */
function Second({ m, differs }: { m: Money; differs: string }) {
  const { set, plan, info } = useApp(), $ = cash(plan)
  const state = useRandom(), d = state.status === 'done' ? state.data.sim : null, f = d?.funded
  const rows: [string, string, string][] = f ? [
    ['Gets a first payout', pc(m.p1), pc(f.payoutProbability)],
    ['Median days until then', whole(m.days), f.daysToFirstPayout ? whole(f.daysToFirstPayout.p50) : '—'],
    ['Average paid out, one account', $(m.paid), f.payoutTotalGivenFunded ? $(f.payoutTotalGivenFunded.mean) : '—'],
  ] : []
  return (
    <Panel title="Second opinion" subtitle={`LuxAlgo's simulator, days in random order at ${sizeName(set.sz, info.inst.micro, info.inst.code)}. ${differs}, and it follows each account for ${d ? f?.horizonTradingDays : 252} trading days. The money above stays the one to use.`}>
      {!f ? <AsyncNotice state={state} what="2,000 random accounts" errorTitle="The second opinion could not be run" /> : (
        <table className={'w-full text-sm transition-opacity [&_td]:py-1.5 [&_td]:text-right [&_td:first-child]:text-left [&_td:first-child]:text-neutral-400 [&_th]:pb-1 [&_th]:text-right [&_th]:text-xs [&_th]:font-normal [&_th]:text-neutral-400 ' + (state.busy ? 'opacity-50' : '')}>
          <thead><tr><th /><th>this page</th><th>LuxAlgo</th></tr></thead>
          <tbody>{rows.map(([k, a, b]) => <tr key={k} className="border-t border-neutral-800"><td>{k}</td><td>{a}</td><td>{b}</td></tr>)}</tbody>
        </table>
      )}
    </Panel>
  )
}

export default function Payouts() {
  const { set, plan, info, change } = useApp(), $ = cash(plan), S = sizesFor(info, plan), sizes = [...S.micros, ...S.full, ...S.risk]
  const rules = useTerms(), terms = useMoneyTerms(), t = terms.status === 'done' && !terms.busy ? terms.data : null
  const { funded, keep } = useFunded(sizes, t), [spent, setSpent] = useState(false)
  const state = useMoney(funded), m = state.status === 'done' ? state.data : null
  const name = (z: string) => sizeName(z, info.inst.micro, info.inst.code)
  const count = (n: number, one: string, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`
  const buy = rules.instant ? 'Bought' : 'Funded', fixed = !!rulesOf(plan, set.pay, set.fee)?.fixed, tries = useEvaluations()
  return (
    <div className="space-y-4 p-4">
      {t && t.payouts.length > 1 && <HeaderActions><Segmented label="Payout rules" value={set.pay} options={t.payouts.map((p) => ({ value: p.id as Settings['pay'], label: p.name }))} onChange={(pay) => change({ pay })} /></HeaderActions>}
      {t && funded && <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {t.ownFundedSize && <Pick label="Size once funded" value={funded.fz} onChange={(fz) => keep({ fz })}><option value="same">the same, {name(set.sz)}</option>{sizes.map((z) => <option key={z} value={z}>{name(z)}</option>)}</Pick>}
        {t.timing.length > 1 && <Pick label="Take money out" value={funded.when} onChange={(when) => keep({ when })}>{t.timing.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Pick>}
        {t.fees.length > 1 && <Pick label="Fees" value={set.fee} onChange={(v) => change({ fee: v as Settings['fee'] })}>{t.fees.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Pick>}
      </div>}
      <p className="text-sm text-neutral-400"><span className="text-neutral-200">{plan.name}:</span> {[...rules.payout, ...(t?.about ?? [])].join(' · ')}</p>
      {plan.rules && !plan.priced ? <Panel title="Price not public"><Muted>{plan.firm} shows its prices only at checkout, so money after fees cannot be worked out. The pass chances on the Evaluation page do not need the price.</Muted></Panel> : terms.status === 'error' ? <AsyncNotice state={terms} what="the payouts" errorTitle="No payouts for this plan" /> : !m ? <AsyncNotice state={state.status === 'idle' ? { status: 'loading' } : state} what="the payouts" errorTitle="The payouts could not be worked out" /> : (
        <div className={'space-y-4 transition-opacity ' + (state.busy || !funded ? 'opacity-50' : '')}>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Panel title="Any 12 months, after fees" subtitle={m.net.length ? `${count(m.net.length, 'stretch', 'stretches')} of 12 months, one from every trading day from ${day(m.first)}. They overlap, so this is far fewer separate years.` : undefined}>
              {m.net.length ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
                    <Stat label="Median" value={$(m.mid)} className={tone(m.mid)} sub={`coin flip ${$(m.flip)}`} />
                    <Stat label="Average" value={$(m.avg)} className={tone(m.avg)} sub={`middle 80%: ${$(m.lo)} to ${$(m.hi)}`.replaceAll('−', '−\u2060')} />
                    <Stat label="Lost money" value={pc(m.lost)} className={m.lost ? 'text-red-300' : ''} sub="of these stretches" />
                    <Stat label="No payout at all" value={pc(m.none)} sub="of these stretches" />
                  </div>
                  <Spread m={m} />
                </div>
              ) : <Muted>This period is shorter than a year. Choose a longer one to see 12-month results.</Muted>}
            </Panel>
            <Panel title={rules.instant ? 'One account' : fixed ? 'One challenge' : 'One funded account'} subtitle={fixed ? 'Bought on every trading day, until the payout, a loss or the end of the period.' : `${buy} on every trading day, until it is lost or the period ends.`}>
              <div className="mb-3 grid grid-cols-3 gap-4"><Stat label={fixed ? 'Paid out' : 'First payout'} value={pc(m.p1)} sub={`coin flip ${pc(fixed && tries.status === 'done' ? tries.data.flip.pass : m.flip1)}`} />{m.p2 !== null && <Stat label="Second" value={pc(m.p2)} />}{m.p3 !== null && <Stat label="Third" value={pc(m.p3)} />}</div>
              <Rows rows={[
                !fixed && !rules.instant && tries.status === 'done' && ['Median days to pass before it', Number.isFinite(tries.data.sum.days) ? `${count(tries.data.sum.days, 'trading day')}, ${whole(tries.data.sum.calendar)} on the calendar` : 'none passed'],
                [fixed ? 'Median wait for it' : 'Median wait for the first', m.p1 && m.days !== null ? `${count(Math.round(m.days), 'trading day')}, ${whole(m.cal)} on the calendar` : 'none'],
                ['Average paid out', $(m.paid)],
                ['Still open at the end', pc(m.open)],
              ]} />
            </Panel>
          </div>
          {m.net.length > 0 && <WhereMoney funded={funded} />}
          <Panel title="This period in order" subtitle={`One account at a time from ${day(m.first)}. A lost one is replaced the next trading day.`} actions={<div className="flex flex-wrap items-center gap-4 text-xs text-neutral-400"><Key color="var(--up)" glyph="■">paid out</Key><Key color="var(--down)" glyph="■">spent</Key><Key color={COLORS.strategy}>net so far</Key><Toggle pressed={spent} onChange={setSpent}>Total spent</Toggle></div>}>
            <div className="mb-4 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-5">
              <Stat label="Net" value={$(m.all.net)} className={tone(m.all.net)} />
              <Stat label="Paid out" value={$(m.all.paid)} sub={count(m.all.payouts, 'payout')} />
              <Stat label="Spent" value={$(m.all.spent)} sub="on fees" />
              <Stat label={rules.instant ? 'Accounts bought' : 'Evaluations'} value={whole(m.all.bought)} sub={`${whole(m.all.good)} ${rules.instant ? 'with a payout' : 'passed'}`} />
              <Stat label="Most out of pocket" value={$(-m.all.low)} sub="at the worst moment" />
            </div>
            <Months m={m} spent={spent} />
          </Panel>
        </div>
      )}
      {t?.smart && funded && <Smart funded={funded} terms={t} onApply={(p) => { keep(p.funded); change({ sz: p.set.sz, stop: p.set.stop, ...(p.set.cut ? { cut: p.set.cut } : {}), ...(t.payouts.length > 1 ? { pay: p.set.pay } : {}), ...(t.fees.length > 1 ? { fee: p.set.fee } : {}) }) }} />}
      {m && t?.second && <Second m={m} differs={t.second} />}
    </div>
  )
}
