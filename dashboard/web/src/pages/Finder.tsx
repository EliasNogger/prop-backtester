// Every prop plan for the chosen strategy, with the size and payout choice that did best in one stretch of years, judged on another one.
import { useMemo, useState, type ReactNode } from 'react'
import { cutFor, cutText, hasIdle, pc, planFor, sizeName, tone, useApp, wholeDays, type Period, type Plan, type Settings, type StrategyInfo } from '../app'
import { blocked, cash, priceText } from '../all-data'
import { CELL, HEAD, LINK, Pick, TABLE } from '../all-parts'
import { RobustNote } from '../robust-parts'
import { HeaderActions, Muted, Panel, Segmented, Stat } from '../components/ui'
import { useSearch } from '../finder'
import { judgedLimit } from '../own-limit'
import { best, rowKey, type Flip, type Goal, type Part, type Row } from '../finder-core'
import { rulesOf } from '../prop'

type Item = { plan: Plan; row: Row; a: Part; b: Part; flip: Flip | null; flipA: Flip | null; low: number }
const apart = (x: Period, y: Period) => x.from! > y.to! || x.to! < y.from!
/** Stretches of at least two years with their own dates. Judged on: the one not used for picking. Picked on: the last one before it. */
export function stretches(periods: Period[], unseen: string | null) {
  const list = periods.filter((p) => !p.all && p.from && p.to && Date.parse(p.to) - Date.parse(p.from) > 700 * 864e5)
  const solid = list.filter((p) => !p.combo), judge = solid.find((p) => p.id === unseen) ?? [...solid].sort((a, b) => (a.from! < b.from! ? 1 : -1))[0]
  const pick = judge && [...solid].filter((p) => apart(p, judge)).sort((a, b) => (a.to! < b.to! ? 1 : -1))[0]
  return { list, pick, judge }
}
let last = { goal: 'money' as Goal, firm: '', size: '', only: false, sort: 'low', up: false, more: false, cut: 'set' as 'set' | 'both' }
let years: Record<string, [string, string]> = {}

export default function Finder() {
  const { catalog, info, set, change, go, plan: now } = useApp(), [view, setView] = useState(last), put = (x: Partial<typeof last>) => setView((v) => (last = { ...v, ...x }))
  const S = useMemo(() => stretches(info.periods, info.unseen), [info]), [own, setOwn] = useState(years)
  const find = (id?: string) => S.list.find((p) => p.id === id), judge = find(own[info.id]?.[1]) ?? S.judge, first = find(own[info.id]?.[0]) ?? S.pick, pick = first && judge && apart(first, judge) ? first : undefined
  const choose = (a: string, b: string) => {
    const A = find(a)!, B = find(b)!, fix = apart(A, B) ? [a, b] : null
    // The two stretches may not share days. When they would, the other one moves.
    const other = (keep: Period) => S.list.filter((p) => apart(p, keep)).sort((x, y) => (x.to! < y.to! ? 1 : -1))[0]?.id
    const next = fix ?? (a !== pick?.id ? [a, other(A)] : [other(B), b])
    if (next[0] && next[1]) setOwn((years = { ...years, [info.id]: next as [string, string] }))
  }
  const plans = useMemo(() => catalog.firms.filter((p) => p.priced !== false && !blocked(info, p).length), [catalog, info]), out = catalog.firms.length - plans.length, held = catalog.firms.filter((p) => blocked(info, p).length).length
  const job = pick && judge ? { s: set.s, per: [pick.id, judge.id], slip: set.slip, keep: set.keep, deal: set.deal, news: set.news, cut: view.cut === 'both' && info.facts.hasMfe ? 'both' as const : set.cut } : null
  const found = useSearch(plans, !!info.inst.micro, job)
  const items = useMemo(() => plans.flatMap((plan): Item[] => {
    const r = found?.done.get(plan.id), row = r && best(r.rows, view.goal), [a, b] = row?.parts ?? []
    if (!r || !row || !a || !b) return []
    const [flipA, flip] = r.flips[rowKey(row)] ?? []
    return [{ plan, row, a, b, flip: flip ?? null, flipA: flipA ?? null, low: Math.min(a.mid, b.mid) }]
  }), [plans, found, view.goal])
  if (!pick || !judge) return <div className="p-5"><Muted>{info.name} has no two separate stretches of at least two years. The finder needs one to pick a size and another to check it, so it can't be used here.</Muted></div>

  const good = (x: Item) => x.a.mid > 0 && x.b.mid > 0, both = items.filter(good), luck = items.filter((x) => (x.flipA?.mid ?? 0) > 0 && (x.flip?.mid ?? 0) > 0).length
  const sizeOf = (p: Plan) => p.size ?? `$${p.cap.toLocaleString('en-US')}`, firms = [...new Set(plans.map((p) => p.firm))]
  const sizes = [...new Set(plans.filter((p) => !view.firm || p.firm === view.firm).map(sizeOf))].sort((x, y) => value(x) - value(y)), size = sizes.includes(view.size) ? view.size : '', firm = firms.includes(view.firm) ? view.firm : ''
  // narrow: not a column under 1280 px. The size moves under the plan's name, and the weaker year is the lower of the two beside it.
  const cols: { id: string; name: string; tip: string; sort: (x: Item) => number | string; cell: (x: Item) => ReactNode; left?: boolean; narrow?: boolean }[] = [
    { id: 'plan', name: 'Plan', tip: 'Click a line to use the plan with this size', left: true, sort: (x) => x.plan.name, cell: (x) => <Name x={x} set={set} info={info} /> },
    { id: 'size', narrow: true, name: 'Size', tip: `The size that did best in ${pick.name}`, left: true, sort: (x) => value(x.row.sz), cell: (x) => <span className="whitespace-nowrap">{sizeName(x.row.sz, info.inst.micro, info.inst.code)}</span> },
    { id: 'pass', name: 'Pass', tip: `Evaluations passed in ${judge.name}. For accounts funded at once: price earned back`, sort: (x) => x.b.pass, cell: (x) => pc(x.b.pass) },
    { id: 'days', name: 'Days to\u00a0pass', tip: `Median trading days until it passed in ${judge.name}, counting days with a trade`, sort: (x) => x.b.days ?? 1e9, cell: (x) => (x.b.days == null ? '—' : wholeDays(x.b.days)) },
    { id: 'spent', name: 'Fees a year', tip: `Average paid to the firm, and accounts bought, in 12 months in ${judge.name}`, sort: (x) => x.b.spent, cell: (x) => <>{cash(x.b.spent)}<span className="block text-neutral-400">{bought(x.b)}</span></> },
    { id: 'a', name: 'Picked on', tip: `Usual 12 months after fees in ${pick.name}`, sort: (x) => x.a.mid, cell: (x) => <Money v={x.a.mid} /> },
    { id: 'b', name: 'Judged on', tip: `Usual 12 months after fees in ${judge.name}`, sort: (x) => x.b.mid, cell: (x) => <Money v={x.b.mid} /> },
    { id: 'low', narrow: true, name: 'Weaker one', tip: 'The lower of the two usual years', sort: (x) => x.low, cell: (x) => <Money v={x.low} /> },
    { id: 'lo', name: 'Bad year', tip: `1 in 10 stretches of 12 months in ${judge.name} was worse`, sort: (x) => x.b.lo, cell: (x) => <Money v={x.b.lo} /> },
    { id: 'lost', name: 'Losing years', tip: `Stretches of 12 months in ${judge.name} that lost money`, sort: (x) => x.b.lost, cell: (x) => pc(x.b.lost) },
    { id: 'flip', name: 'Coin flip', tip: `Usual 12 months in ${judge.name} when the average trade earns nothing`, sort: (x) => x.flip?.mid ?? -1e12, cell: (x) => (x.flip ? <Money v={x.flip.mid} /> : '—') },
  ]
  const by = cols.find((c) => c.id === view.sort)!.sort, shown = items.filter((x) => (!firm || x.plan.firm === firm) && (!size || sizeOf(x.plan) === size) && (!view.only || good(x)))
    .sort((x, y) => { const p = by(x), q = by(y); return (p < q ? -1 : p > q ? 1 : 0) * (view.up ? 1 : -1) })
  const top = both.filter((x) => x.a.buys <= 12 && x.b.buys <= 12).sort((x, y) => y.low - x.low)[0], use = (x: Item) => { change({ acc: 'prop', plan: x.plan.id, sz: x.row.sz, pay: x.row.pay, fee: x.row.fee, stop: judgedLimit(x.plan, x.row.pay, x.row.fee), per: judge.id, ...(job?.cut === 'both' ? { cut: x.row.cut ? '1' : '0' } : {}) }); go('payouts') }
  const n = found ? found.done.size + found.failed.length : 0
  return (
    <div className="space-y-4 p-5">
      <HeaderActions><Segmented label="Goal" value={view.goal} onChange={(goal) => put({ goal })} options={[{ value: 'money', label: 'Most money', title: 'The size with the best usual year' }, { value: 'safe', label: 'Safest', title: 'The size with the fewest losing years' }]} /></HeaderActions>
      <Panel title={!found?.finished ? `Working through ${plans.length} plans, ${n} done` : both.length ? `${both.length} of ${items.length} plans made money in both stretches of years` : 'No plan made money in both stretches of years'}
        subtitle={<>For each plan the size and payout choice that did best in {pick.name} is taken, then judged on {judge.name}, which had no say in it.{found?.finished && !both.length && ' On this evidence, the best choice for this strategy is not to buy an account.'}</>}>
        {!found?.finished && <div className="mb-4 h-1 bg-neutral-800" role="progressbar" aria-label="Plans done" aria-valuemin={0} aria-valuemax={plans.length} aria-valuenow={n}><div className="h-full bg-neutral-300 transition-[width]" style={{ width: `${(n / plans.length) * 100}%` }} /></div>}
        <div className="mb-4"><RobustNote /></div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 xl:grid-cols-4">
          <Stat label="Best that held up" value={top ? cash(top.low) : 'none'} title="Among plans that need at most one new account a month" sub={top ? `${top.plan.name}, weaker usual year` : 'with at most one new account a month'} className={top ? 'text-emerald-300' : ''} />
          <Stat label={`Made money, ${short(pick)}`} value={items.length ? pc(items.filter((x) => x.a.mid > 0).length / items.length) : '—'} sub="of plans, where the size was picked" />
          <Stat label={`Still did, ${short(judge)}`} value={items.length ? pc(items.filter((x) => x.b.mid > 0).length / items.length) : '—'} sub="of plans, the honest number" />
          <Stat label="Coin flip" value={`${luck} of ${items.length}`} sub="plans above zero in both by luck" title="The same sizes with the average profit taken out of every trade" />
        </div>
      </Panel>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
        <Pick label="Picked on" value={pick.id} options={S.list.map((p) => [p.id, p.name] as const)} onChange={(v) => choose(v, judge.id)} />
        <Pick label="Judged on" value={judge.id} options={S.list.map((p) => [p.id, p.name] as const)} onChange={(v) => choose(pick.id, v)} />
        <Pick label="Firm" value={firm} options={[['', 'all'], ...firms.map((f) => [f, f] as const)]} onChange={(v) => put({ firm: v })} />
        <Pick label="Account" value={size} options={[['', 'all sizes'], ...sizes.map((f) => [f, f] as const)]} onChange={(v) => put({ size: v })} />
        {info.facts.hasMfe && <Pick label="Cut winners" value={view.cut} options={[['set', 'as set'], ['both', 'try both']] as const} onChange={(v) => put({ cut: v as 'set' | 'both' })} />}
        <label className="flex items-center gap-2 text-neutral-300"><input type="checkbox" className="accent-neutral-300" checked={view.only} onChange={(e) => put({ only: e.target.checked })} />Only plans that held up</label>
      </div>
      <div className="surface max-h-[calc(100vh-8.5rem)] overflow-auto rounded-md border border-neutral-800">
        <table className={TABLE + ' max-xl:[&_td]:px-1 max-xl:[&_th]:px-1 [&_td:first-child]:pl-2 [&_th:first-child]:pl-2 [&_td:last-child]:pr-2 [&_th:last-child]:pr-2'} aria-label="Plans">
          <thead><tr>{cols.map((c) => (
            <th key={c.id} scope="col" title={c.tip} aria-sort={view.sort === c.id ? (view.up ? 'ascending' : 'descending') : undefined} className={HEAD + (c.left ? 'text-left' : 'text-right') + (c.narrow ? ' max-xl:hidden' : '')}>
              <button type="button" className={'hover:text-neutral-50 ' + (c.left ? 'text-left' : 'text-right') + (view.sort === c.id ? ' text-neutral-50' : '')} onClick={() => put({ sort: c.id, up: view.sort === c.id ? !view.up : c.id === 'plan' || c.id === 'spent' || c.id === 'lost' || c.id === 'days' })}>{c.name}</button>
            </th>
          ))}</tr></thead>
          <tbody>
            {shown.slice(0, view.more ? undefined : 25).map((x) => (
              <tr key={x.plan.id} tabIndex={0} aria-current={x.plan.id === now.id || undefined} onClick={() => use(x)} onKeyDown={(e) => e.key === 'Enter' && use(x)} className={'cursor-pointer ' + (x.plan.id === now.id ? 'bg-neutral-800' : 'hover:bg-neutral-800/60')}>
                {cols.map((c) => <td key={c.id} className={CELL + (c.left ? 'text-left' : 'text-right whitespace-nowrap') + (c.narrow ? ' max-xl:hidden' : '')}>{c.cell(x)}</td>)}
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={cols.length} className="px-3 py-4 text-sm text-neutral-400">{found?.finished ? 'No plan fits this choice.' : 'The first plans appear in a few seconds.'}</td></tr>}
          </tbody>
        </table>
      </div>
      {view.sort === 'low' && <p className="text-xs text-neutral-400 xl:hidden">Sorted by the lower of Picked on and Judged on.</p>}
      {shown.length > 25 && <button type="button" className={LINK + ' text-xs'} onClick={() => put({ more: !view.more })}>{view.more ? 'Show the first 25' : `Show all ${shown.length}`}</button>}
      <ul className="max-w-[80ch] list-disc space-y-1 pl-4 text-xs text-neutral-400">
        <li>Plans are not equal in number of chances: of {items.length || plans.length} plans, a few look good by luck alone. Trust a plan more when its neighbours in size and type do well too.</li>
        <li>Fixed contract sizes only, the same once funded. No own daily limit, except where the firm's ends the account (FTMO Pro): there one below it is used, named under the plan. Sizes that use up more than 12 accounts a year are only taken when every size of that plan does, and such a plan is never named best. Slippage{hasIdle(now) || now.kept ? ', Quiet weeks' : ''} and Prices follow the sidebar. Cut winners does too, unless "try both" is chosen: then each plan keeps the better one.</li>
        <li>{set.deal === '1' ? 'Sale prices of December 24, 2026 are used for Lucid and Take Profit Trader; the other firms stand at list price, so these two look better than they may be.' : 'Every plan stands at its list price. Firms often have sales.'}</li>
        <li>{set.news === '1' ? 'The rules around big news are followed, on every plan that has them. ' : 'Rules around big news are ignored, so firms that have them look better than they are. '}Not counted: the funding Vest charges between longs and shorts.</li>
        {out > 0 && <li>{held > 0 && `${held} plans are left out because the strategy breaks their hours. `}{out - held > 0 && `${out - held} plans have no known price.`}</li>}
        {found?.failed.length ? <li className="text-red-300">{found.failed.length} plans could not be worked out, the first: {catalog.firms.find((p) => p.id === found.failed[0][0])?.name}, {found.failed[0][1]}</li> : null}
      </ul>
    </div>
  )
}
const value = (s: string) => { const v = Number(s.replace(/[^0-9.]/g, '')); return s[0] === 'N' ? 10 * v : s.endsWith('K') ? 1000 * v : v }
const bought = (p: Part) => { const n = p.buys < 19.95 ? p.buys.toFixed(1).replace('.0', '') : String(Math.round(p.buys)); return `${n} ${n === '1' ? 'account' : 'accounts'}` }
const short = (p: Period) => p.name.split(',')[0]
const Money = ({ v }: { v: number }) => <span className={tone(v)}>{cash(v)}</span>
function Name({ x, set, info }: { x: Item; set: Settings; info: StrategyInfo }) {
  const p = planFor(x.plan, set), r = rulesOf(p, x.row.pay, x.row.fee), two = new Set(Object.keys(p.rules ?? (p.inst ? {} : { ss: 0, sc: 0 })).map((k) => k[1])).size > 1
  const limit = Number(judgedLimit(x.plan, x.row.pay, x.row.fee))
  const price = r ? priceText(r) : p.inst ? `${cash(p.fee)} once` : x.row.fee === 's' ? '$49 a month, $149 activation' : '$95 a month'
  return <span className="block min-w-40 xl:min-w-52"><span className="block text-sm text-neutral-100">{p.name}</span><span className="text-neutral-400"><span className="xl:hidden">{sizeName(x.row.sz, info.inst.micro, info.inst.code)}, </span>{price}{two && `, ${x.row.pay === 'c' ? 'consistency' : 'standard'} payouts`}{p.lev && !p.inst && `, counts on ${p.lev}x leverage`}{limit > 0 && `, own daily limit ${cash(limit)}`}{x.row.cut && `, winners cut at ${cutText(cutFor(p, info).levels)}`}</span></span>
}
