// Several prop accounts at once: do they fail together, what cash is needed, and do later starts or other strategies change that.
import { useState } from 'react'
import { useAccountDays } from '../account-days'
import { Bar, BarChart, CartesianGrid, Tooltip, XAxis } from 'recharts'
import { useAccounts, type Together } from '../accounts'
import { quantile, type Group } from '../accounts-core'
import type { Ask } from '../accounts.worker'
import { blocked, cash, correlation, nearest, useCompare, type Compare } from '../all-data'
import { CELL, HEAD, SELECT, StrategyOptions, BUTTON, LINK, TABLE } from '../all-parts'
import { useGet } from '../api'
import { day, pc, sizeName, tone, useApp, wholeDays, type Plan } from '../app'
import { valueAxis } from '../components/chart'
import { sizesFor } from '../components/Sidebar'
import { AsyncNotice, ErrorBox, Key, Loading, Muted, Panel, Segmented } from '../components/ui'
import type { Board } from '../robust'
import { AXIS_TICK, CHART_MARGIN, COLORS, TOOLTIP_STYLE } from '../theme'

type Pick = { s: string; sz?: string }
/** own: the strategies of accounts 2 and up, once one was changed by hand. */
type Saved = { n: number; gap: number; own: Pick[] | null }
const STORE = 'sim-accounts'
const read = (): Saved => {
  let v: Partial<Saved> = {}
  try { v = JSON.parse(localStorage.getItem(STORE) ?? '{}') ?? {} } catch { /* a broken entry counts as none */ }
  return { n: v.n && v.n >= 2 && v.n <= 10 ? v.n : 5, gap: [7, 14, 30].includes(v.gap!) ? v.gap! : 14, own: Array.isArray(v.own) ? v.own : null }
}

type Opposite = { ids: string[]; days: number[][] }
/** The page's strategy, then each time the usable one whose closest match among those already picked is the least alike. against: days in opposite trades at the same time; the fewest come first, because most firms forbid them. */
function suggest(c: Compare, w: keyof Compare['cor'], usable: (id: string) => boolean, against: (a: string, b: string) => number, first: string, kept: Pick[], count: number): Pick[] {
  const at = (id: string) => c.rows.findIndex((r) => r.id === id), out: Pick[] = [], picked = [first]
  const pool = c.rows.map((r, i) => ({ id: r.id, i, ok: !!r.q[w] && usable(r.id) })).filter((r) => r.ok)
  for (let k = 0; k < count; k++) {
    let p = kept[k]
    if (!p) {
      const closest = (i: number) => Math.max(-101, ...picked.map((id) => (at(id) < 0 ? -101 : correlation(c, w, i, at(id)))))
      const clash = (id: string) => picked.reduce((n, p) => n + against(id, p), 0), free = pool.filter((r) => !picked.includes(r.id)), least = Math.min(...free.map((r) => clash(r.id)))
      const left = free.filter((r) => clash(r.id) === least)
      p = { s: left.length ? left.reduce((a, b) => (closest(b.i) < closest(a.i) ? b : a)).id : first }
    }
    out.push(p)
    picked.push(p.s)
  }
  return out
}

/** The most accounts the firms allow (plans/accounts.json). */
type Limit = { evaluations: number | null; funded: number | null }
type Firm = Limit & { by_plan: Record<string, Limit>; copy: boolean; hedge: string; notes: string[]; sources: string[]; first_hand: boolean }
const firmKey = (p: Plan) => (p.firm === 'Vest Instant' ? 'Vest' : p.firm)
/** The firm's list writes some plan names out in full. */
const short = (n: string) => n.replace(/^Lucid/, '').replace(/ \(.*?\)/, '').replace(' without daily loss limit', ', no daily limit').replace(' without daily limit', ', no daily limit').replace(' with daily loss limit', ', daily limit').replace(' without funded consistency rule', ', no payout consistency')
function limitOf(f: Firm, p: Plan): Limit & { own: boolean } {
  const want = p.inst ? 'Instant' : p.plan, hit = want ? Object.entries(f.by_plan).find(([k]) => short(k) === want) : undefined
  return hit ? { ...hit[1], own: true } : { evaluations: f.evaluations, funded: f.funded, own: false }
}

function Limits({ n, data, names }: { n: number; data: Together | null; names: (id: string) => string }) {
  const { plan } = useApp(), firms = useGet<{ firms: Record<string, Firm> }>('/api/accounts')
  const f = firms.status === 'done' ? firms.data.firms[firmKey(plan)] : null, name = firmKey(plan)
  if (!f) return <Panel title="Firm limits">{firms.status === 'done' ? <Muted>No account limits were looked up for {name}.</Muted> : <AsyncNotice state={firms} what="the firm limits" errorTitle="The firm limits could not be loaded" />}</Panel>
  const l = limitOf(f, plan), instant = !!(plan.inst || plan.instant)
  const most = (v: number | null) => (v === null ? 'no limit found' : String(v))
  const over = [!instant && l.evaluations !== null && n > l.evaluations && `${l.evaluations} evaluations`, l.funded !== null && n > l.funded && `${l.funded} funded accounts`].filter(Boolean)
  const seen = new Set<string>(), clash = (data?.pairs ?? []).filter((p) => { const k = [p.a, p.b].sort().join('|'); if (!p.days || seen.has(k)) return false; seen.add(k); return true }).sort((a, b) => b.days - a.days)
  const line = (p: Together['pairs'][number]) => <li key={p.a + p.b}>On {p.days.toLocaleString('en-US')} {p.days === 1 ? 'day' : 'days'} ({pc(p.share)}) {names(p.a)} and {names(p.b)} were in opposite trades at the same time.</li>
  return (
    <Panel title="Firm limits" subtitle={`${name}, ${l.own ? 'for this plan' : 'for the firm as a whole'}${f.first_hand ? '' : '. Second hand: not read on the firm’s own page'}.`}>
      <div className="space-y-3 text-sm">
        <p>Most at once: {!instant && <><span className="text-neutral-100">{most(l.evaluations)}</span>{l.evaluations === null ? ' for evaluations' : ' evaluations'}, </>}<span className="text-neutral-100">{most(l.funded)}</span>{l.funded === null ? ' for funded accounts' : ' funded accounts'}.{(l.funded === null || (!instant && l.evaluations === null)) && <span className="text-neutral-400"> Where no number was found, see the notes below.</span>}</p>
        {over.length > 0 && <p className="text-red-300">{n} accounts is more than the {over.join(' and ')} allowed here. The figures on this page do not apply that limit.</p>}
        {f.hedge === 'forbidden' ? (
          clash.length > 0 ? <div className="space-y-1">
            <p className="text-red-300">{name} forbids opposite positions across your accounts. These picks did that, a rule breach to avoid:</p>
            <ul className="text-neutral-200">{clash.slice(0, 5).map(line)}</ul>
            {clash.length > 5 && <details><summary className="text-neutral-400">{clash.length - 5} more pairs</summary><ul className="text-neutral-200">{clash.slice(5).map(line)}</ul></details>}
            <p className="text-neutral-400">The money figures do not leave those days out.</p>
          </div> : data && <p className="text-neutral-400">{name} forbids opposite positions across your accounts. {data.bad.length ? 'Not all picks could be checked.' : 'These picks were never in opposite trades at the same time.'}</p>
        ) : <p className="text-neutral-400">Opposite positions across own accounts: {f.hedge === 'allowed' ? 'allowed, with limits (see the notes)' : f.hedge}.</p>}
        <details>
          <summary className="text-neutral-300">The firm’s rules on several accounts</summary>
          <ul className="mt-2 max-w-[90ch] list-disc space-y-1 pl-4 text-neutral-400">{f.notes.map((t) => <li key={t}>{t}</li>)}</ul>
          <p className="mt-2 flex flex-wrap gap-x-4 text-xs text-neutral-400">{f.sources.map((u, i) => <a key={u} className={LINK} href={u} target="_blank" rel="noreferrer">Source {i + 1}</a>)}</p>
        </details>
      </div>
    </Panel>
  )
}

type Row = { name: string; g: Group | null; color?: string }
const rowsOf = (d: Together, gap: number, n: number, distinct: boolean): Row[] => [
  { name: 'One account', g: d.one },
  { name: `${n} copies, same day`, g: d.same, color: COLORS.strategy },
  { name: `${n} copies, ${gap} days apart`, g: d.apart, color: 'var(--color-neutral-400)' },
  { name: distinct ? `${n} different strategies` : `${n} strategies as picked`, g: d.other, color: 'var(--color-neutral-600)' },
]

function Table({ rows, paid, n }: { rows: Row[]; paid: boolean; n: number }) {
  const { plan } = useApp(), $ = cash, half = (g: Group) => quantile(g.net, 0.5)
  const cols: [string, string, (g: Group, one: boolean) => string, ((g: Group) => string)?, string?][] = [
    [paid ? 'All paid' : 'All passed', paid ? 'Every account had at least one payout within 12 months of the first start' : 'Every first evaluation passed within 12 months of the first start', (g) => pc(g.pass.at(-1))],
    [paid ? 'None paid' : 'None passed', paid ? 'No account had a payout' : 'No first evaluation passed', (g) => pc(g.pass[0])],
    ['All lost same day', 'Share of 12-month stretches with a day on which every account was lost. For one account: it was lost at least once', (g) => pc(g.together)],
    ['Most lost in a day', 'The usual (median) highest number of accounts lost on one day of a stretch', (g) => String(Number(g.most.toFixed(1))), undefined, 'hidden 2xl:table-cell'],
    ['Usual year', 'Median 12 months after all fees, all accounts together', (g) => $(half(g), true), (g) => tone(half(g))],
    ['Bad year', 'One stretch in ten ended below this', (g) => $(quantile(g.net, 0.1), true), (g) => tone(quantile(g.net, 0.1))],
    ['Losing years', 'Share of 12-month stretches that ended below zero', (g) => pc(g.lost)],
    ['Cash, usual', 'Cash to keep ready: the most paid in before payouts covered it. Enough in half of the cases', (g) => $(quantile(g.cash, 0.5))],
    ['Cash, 19 of 20', 'Cash that was enough in 19 of 20 cases', (g) => $(quantile(g.cash, 0.95))],
    ['Starts', 'Trading days a 12-month stretch was started from. They overlap', (g) => g.n.toLocaleString('en-US'), undefined, 'hidden 2xl:table-cell'],
  ]
  return (
    <div className="overflow-x-auto">
      <table className={TABLE} aria-label={`${n} accounts on ${plan.name}, by arrangement`}>
        <thead><tr><th className={HEAD + 'text-left'}>Arrangement</th>{cols.map((c) => <th key={c[0]} title={c[1]} className={HEAD + 'text-right ' + (c[4] ?? '')}>{c[0]}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.name}>
              <th scope="row" className={CELL + 'text-left font-normal text-neutral-200'}>{r.name}</th>
              {r.g ? cols.map((c) => <td key={c[0]} className={CELL + 'text-right whitespace-nowrap ' + (c[3]?.(r.g!) ?? '') + ' ' + (c[4] ?? '')}>{c[2](r.g!, i === 0)}</td>)
                : <td colSpan={cols.length} className={CELL + 'text-neutral-400'}>not possible with these picks and this period</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Passes({ rows, n, paid }: { rows: Row[]; n: number; paid: boolean }) {
  const shown = rows.filter((r) => r.g && r.color), data = Array.from({ length: n + 1 }, (_, k) => ({ k, ...Object.fromEntries(shown.map((r) => [r.name, r.g!.pass[k]])) }))
  const top = Math.max(0.2, Math.ceil(Math.max(...shown.flatMap((r) => r.g!.pass)) * 5) / 5)
  return (
    <Panel title={paid ? `How many of the ${n} accounts pay out at least once` : `How many of the ${n} first evaluations pass`} subtitle={`Share of all starts, within 12 months of the first one.`} actions={<div className="flex flex-wrap gap-x-4 text-xs text-neutral-400">{shown.map((r) => <Key key={r.name} color={r.color!} glyph="■">{r.name}</Key>)}</div>}>
      <BarChart responsive width="100%" height={240} data={data} margin={CHART_MARGIN} barGap={1} barCategoryGap="22%">
        <CartesianGrid stroke={COLORS.grid} vertical={false} />
        <XAxis dataKey="k" tick={AXIS_TICK} stroke={COLORS.axis} tickLine={false} tickMargin={6} tickFormatter={(k: number) => `${k} of ${n}`} />
        {valueAxis((v) => pc(v), { domain: [0, top], ticks: Array.from({ length: Math.round(top * 5) + 1 }, (_, i) => i / 5), width: 44 })}
        <Tooltip {...TOOLTIP_STYLE} isAnimationActive={false} cursor={{ fill: COLORS.tick, fillOpacity: 0.15 }} labelFormatter={(k) => `${k} of ${n} ${paid ? 'paid out' : 'passed'}`} formatter={(v) => pc(v as number, 1)} />
        {shown.map((r) => <Bar key={r.name} dataKey={r.name} fill={r.color} maxBarSize={28} isAnimationActive={false} />)}
      </BarChart>
    </Panel>
  )
}

/** What the numbers say, without advice. */
function Says({ d, gap, n }: { d: Together; gap: number; n: number }) {
  // A minus sign must not be left alone at the end of a line.
  const $ = (v: number, sign = false) => cash(v, sign).replace('−', '−\u2060')
  const same = d.same
  if (!same) return null
  const half = (g: Group) => quantile(g.net, 0.5)
  const line = (what: string, g: Group) => {
    const a = pc(same.together), b = pc(g.together), by = half(g) - half(same)
    const chance = a === b ? `leaves the chance of losing all ${n} on one day about the same (${b})` : `${g.together < same.together ? 'lowers' : 'raises'} the chance of losing all ${n} on one day from ${a} to ${b}`
    const money = Math.abs(by) < 0.5 ? 'the usual 12 months is the same' : `the usual 12 months is ${$(Math.abs(by))} ${by > 0 ? 'higher' : 'lower'} (${$(half(g), true)} against ${$(half(same), true)})`
    return <p>{what} {chance}, and {money}.</p>
  }
  return (
    <div className="max-w-[95ch] space-y-1 text-sm text-neutral-200">
      {d.apart && line(`Starting ${gap} days apart`, d.apart)}
      {d.other && line('Using different strategies', d.other)}
    </div>
  )
}

export default function Accounts() {
  const { set, plan, info, period, catalog } = useApp()
  const [saved, setSaved] = useState(read)
  const keep = (part: Partial<Saved>) => setSaved((old) => { const next = { ...old, ...part }; localStorage.setItem(STORE, JSON.stringify(next)); return next })
  const compare = useCompare(), board = useGet<Board>('/api/robust')
  const strategy = (id: string) => catalog.strategies.find((s) => s.id === id)
  const names = (id: string) => strategy(id)?.name ?? id
  const fails = new Set(board.status === 'done' ? board.data.board?.rows.filter((r) => Object.values(r.verdicts).includes('fails')).map((r) => r.id) : [])
  const opposite = useGet<Opposite>(`/api/opposite?first=${period.from ?? info.first}&last=${period.to ?? info.last}`)
  const against = (a: string, b: string) => {
    if (opposite.status !== 'done') return 0
    const [i, j] = [a, b].map((id) => opposite.data.ids.indexOf(id))
    return i < 0 || j < 0 || i === j ? 0 : opposite.data.days[Math.max(i, j)][Math.min(i, j)]
  }
  const w = nearest(period), ready = compare.status === 'done' && [board, opposite].every((x) => x.status === 'done' || x.status === 'error')
  // A strategy whose log stops months earlier would cut the comparison of all accounts short.
  const until = [period.to ?? info.last, info.last].sort()[0], recent = (id: string) => Date.parse(strategy(id)!.last) >= Date.parse(until) - 90 * 864e5
  const usable = (id: string) => !!strategy(id) && recent(id) && !blocked(strategy(id), plan).length && !fails.has(id)
  const known = saved.own?.map((p) => (strategy(p?.s) ? p : undefined!)) ?? []
  const others = ready ? suggest(compare.data, w, usable, against, set.s, known, saved.n - 1) : null
  // A size picked earlier only stays where this plan and strategy have it.
  const fits = (p: Pick): Pick => { const S = sizesFor(strategy(p.s)!, plan); return p.sz && [...S.micros, ...S.full, ...S.risk].includes(p.sz) ? p : { s: p.s } }
  const picks = others && [{ s: set.s, sz: set.sz }, ...others.map(fits)]
  const unpriced = !!plan.rules && !plan.priced
  const job = { slip: set.slip, keep: set.keep, deal: set.deal, news: set.news, cut: set.cut, stop: set.stop, pay: set.pay, fee: set.fee, from: period.from ?? info.first, to: period.to ?? info.last }
  const ask: Ask | null = picks && !unpriced ? { plan, job, pick: picks, gap: saved.gap } : null
  const { got, busy, done, total, error } = useAccounts(ask)
  const d = got?.data ?? null, n = got?.ask.pick.length ?? saved.n, gap = got?.ask.gap ?? saved.gap, paid = !!(got && (got.ask.plan.inst || got.ask.plan.instant))
  const change = (k: number, p: Pick) => keep({ own: others!.map((o, i) => (i === k ? p : o)).concat(saved.own?.slice(others!.length) ?? []) })
  const rows = d && got ? rowsOf(d, gap, n, new Set(got.ask.pick.map((p) => p.s)).size === n) : []
  const sizeText = (id: string, z: string) => sizeName(z, strategy(id)!.inst.micro, strategy(id)!.inst.code)
  // Days to pass for every account, with the sizes the figures below were worked out with.
  const sized = got && d && !busy ? got.ask.pick.map((p, i) => ({ s: p.s, sz: d.sizes[i] })) : null
  const passDays = useAccountDays(got && sized?.every((p) => p.sz) ? { plan: got.ask.plan, job: got.ask.job, pick: sized as { s: string; sz: string }[] } : null)
  const daysText = (i: number, s: string) => {
    const x = passDays.out[i]
    if (passDays.error) return 'days not worked out'
    if (got?.ask.pick[i]?.s !== s || x === undefined) return '…'
    if (!x) return 'too few trades'
    return Number.isFinite(x.days) ? `${pc(x.pass)} ${paid ? 'earn back' : 'pass'}, ${wholeDays(x.days)} ${wholeDays(x.days) === '1' ? 'day' : 'days'}` : `none ${paid ? 'earn it back' : 'pass'}`
  }

  return (
    <div className="space-y-4 p-4">
      <Panel title="The accounts">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-neutral-400">
            <label className="flex items-center gap-2">Accounts
              <select className={SELECT} value={saved.n} onChange={(e) => keep({ n: Number(e.target.value) })}>{[2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => <option key={v} value={v}>{v}</option>)}</select>
            </label>
            <span className="flex items-center gap-2">Days between starts
              <Segmented label="Days between starts" value={String(saved.gap)} options={['7', '14', '30'].map((v) => ({ value: v, label: v }))} onChange={(v) => keep({ gap: Number(v) })} />
            </span>
            <button type="button" className={BUTTON} disabled={!saved.own} onClick={() => keep({ own: null })}>Suggest again</button>
          </div>
          {!picks ? <AsyncNotice state={compare.status === 'done' ? { status: 'loading' } : compare} what="the suggested strategies" errorTitle="The strategies could not be compared" /> : (
            <ol className="grid grid-cols-[repeat(auto-fill,minmax(26rem,1fr))] gap-x-6 gap-y-1.5 text-xs">
              {picks.map((p, i) => {
                const S = sizesFor(strategy(p.s)!, plan), used = got && got.ask.pick[i]?.s === p.s ? d?.sizes[i] : null
                return (
                  <li key={i} className="flex min-w-0 items-center gap-2">
                    <span className="w-4 shrink-0 text-right text-neutral-400">{i + 1}</span>
                    {i === 0 ? <span className="min-w-0 flex-1 truncate text-neutral-100" title="The page's strategy and size, chosen in the sidebar">{info.name}, {sizeText(set.s, set.sz)}</span> : <>
                      <select aria-label={`Strategy of account ${i + 1}`} className={SELECT + ' min-w-0 flex-1'} value={p.s} onChange={(e) => change(i - 1, { s: e.target.value })}>
                        <StrategyOptions mark={(id) => (blocked(strategy(id), plan).length ? ', not usable on this plan' : fails.has(id) ? ', fails a check' : '')} />
                      </select>
                      <select aria-label={`Size of account ${i + 1}`} title="Matched: the size with the same usual day as account 1" className={SELECT + ' w-28 shrink-0'} value={p.sz ?? ''} onChange={(e) => change(i - 1, { s: p.s, sz: e.target.value || undefined })}>
                        <option value="">{used && !p.sz ? sizeText(p.s, used) : 'matched'}</option>
                        {[...S.micros, ...S.full, ...S.risk].map((z) => <option key={z} value={z}>{sizeText(p.s, z)}</option>)}
                      </select>
                    </>}
                    <span className="w-36 shrink-0 text-right whitespace-nowrap text-neutral-200" title={`Chance and median trading days to ${paid ? 'earn the price back' : 'pass'} for this account alone, as on the Evaluation page`}>{daysText(i, p.s)}</span>
                  </li>
                )
              })}
            </ol>
          )}
          <p className="max-w-[110ch] text-xs text-neutral-400">
            {saved.own ? 'Picked by hand. Suggested would be' : 'Suggested:'} the page’s strategy, then each time the one whose daily results move least with those already picked ({compare.status === 'done' ? compare.data.win[w][2] : '…'}), leaving out what is not usable on this plan, fails a robustness check, has no recent trades, or takes trades opposite to theirs. Money made is not looked at. Beside each account: its own pass chance and median trading days, over every start day. {set.sz[0] === 'R' ? 'With a risk size on account 1, the others get their usual size for this plan.' : 'Account 1 sets the size the others are matched to.'}
          </p>
        </div>
      </Panel>

      {unpriced ? <Panel title="Price not public"><Muted>{plan.firm} shows its prices only at checkout, so money after fees cannot be worked out for several accounts.</Muted></Panel>
        : error ? <ErrorBox title="Several accounts could not be worked out" detail={error} />
        : !got ? <div className="p-1"><Loading what={`${saved.n} accounts${done ? `, strategy ${done} of ${total}` : ''}`} /></div>
        : !d?.one ? <Panel title="Not enough to go on"><Muted>{!d ? `${info.name} has too little in this period to work out a size.` : `Every figure here is about 12 months after the first start, and ${day(got.ask.job.from)} to ${day(got.ask.job.to)} holds no full 12 months. Choose a longer period.`}</Muted></Panel>
        : (
          <>
            {busy && <Loading what={`the new choice${done ? `, strategy ${done} of ${total}` : ''}`} />}
            <div className={'space-y-4 transition-opacity ' + (busy ? 'opacity-50' : '')}>
              <Panel title="Together over 12 months" subtitle={`All dollars are for all accounts of a row together, after every fee. A lost account is bought again. Starts from ${day(got.ask.job.from)} to ${day(got.ask.job.to)}.`}>
                <div className="space-y-3">
                  <Table rows={rows} paid={paid} n={n} />
                  <Says d={d} gap={gap} n={n} />
                  {d.bad.length > 0 && <p className="text-sm text-neutral-200">Nothing can be worked out for {[...new Set(d.bad)].map(names).join(', ')} here, so the row with different strategies is left out.</p>}
                  {d.bad.length === 0 && !d.other && new Set(got.ask.pick.map((p) => p.s)).size < 2 && <p className="text-sm text-neutral-400">All accounts use the same strategy, so there is no row for different strategies.</p>}
                  <p className="max-w-[110ch] text-xs text-neutral-400">
                    A start is every trading day of the past{d.same ? ` (${d.same.n.toLocaleString('en-US')} here)` : ''}. The 12-month stretches overlap, so these are far fewer independent cases than it seems. Every account runs until 12 months after the first one started, so accounts started later get less time.
                    {d.other ? ' Only starts that all chosen strategies cover are counted, so one account can differ from the Payouts page.' : ''}
                  </p>
                </div>
              </Panel>
              <Passes rows={rows} n={n} paid={paid} />
            </div>
          </>
        )}
      <Limits n={saved.n} data={busy ? null : d} names={names} />
    </div>
  )
}
