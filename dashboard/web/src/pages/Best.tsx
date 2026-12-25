// One prop plan, every strategy: which did best on it with which settings, picked on older years and judged on later ones.
import { useRef, useState, type ReactNode } from 'react'
import { pc, planFor, sizeName, tone, useApp, wholeDays, type StrategyInfo } from '../app'
import { useGet } from '../api'
import { CELL, HEAD, LINK, TABLE } from '../all-parts'
import { SPLITS, type Ask, type Found, type Goal, type Split } from '../best-core'
import { useBest } from '../best'
import { Card, type Item } from '../components/best-card'
import { judgePeriod, misses, NAMES, neighbours, order, stayed, wording } from '../components/best-math'
import { Marks } from '../components/best-parts'
import { Ranks, type RankRow } from '../components/best-ranks'
import { LAST_TEXT } from '../last-day'
import { words } from '../components/best-words'
import { startAccount } from '../components/my-data'
import { resetFunded } from '../components/prop-parts'
import { sizesOf } from '../finder-core'
import { HeaderActions, Panel, Segmented } from '../components/ui'
import { cash } from '../prop-terms'
import type { Board } from '../robust'

type Row = Item & { info: StrategyInfo; fails: boolean }
type View = { goal: Goal; years: Split; sort: string; up: boolean; more: boolean; /** A strategy the user opened, on this plan. */ own: { plan: string; s: string } | null }
const GOALS: Goal[] = ['pass', 'money', 'safe'], KEY = 'sim-best-goal', YKEY = 'sim-best-years'
const YEAR_OPTIONS = (Object.keys(SPLITS) as Split[]).map((v) => ({ value: v, label: `${NAMES[v].pickShort}, then ${NAMES[v].judgeShort}`, title: `Settings picked on ${NAMES[v].pick}, judged on ${NAMES[v].judge}. Judging ends on ${LAST_TEXT}` }))
const stored = localStorage.getItem(KEY) as Goal
let last: View = { goal: GOALS.includes(stored) ? stored : 'pass', years: localStorage.getItem(YKEY) === '2023' ? '2023' : '2022', sort: 'rank', up: false, more: false, own: null }

export default function Best() {
  const { catalog, set, info: now, change, go } = useApp(), [view, setView] = useState(last), put = (p: Partial<View>) => setView((v) => (last = { ...v, ...p }))
  const card = useRef<HTMLDivElement>(null)
  const raw = catalog.firms.find((p) => p.id === set.plan)!, plan = planFor(raw, set), $ = cash(plan)
  const ask: Ask = { plan: raw, slip: set.slip, keep: set.keep, deal: set.deal, news: set.news, strategies: catalog.strategies, years: SPLITS[view.years] }
  const got = useBest(ask), board = useGet<Board>('/api/robust')
  const instant = !!(plan.inst || plan.instant), w = wording(instant), goal = view.goal, split = view.years, yr = NAMES[split]
  const failing = new Set(board.status === 'done' ? board.data.board?.rows.filter((r) => Object.values(r.verdicts).includes('fails')).map((r) => r.id) : [])
  const items = got.best[goal].flatMap((x): Row[] => {
    const info = catalog.strategies.find((s) => s.id === x.s), fails = failing.has(x.s)
    return info ? [{ x, info, name: info.name, settings: words(x, plan, info), misses: misses(x, fails, instant, split), fails }] : []
  })
  const not = (i: Row) => Number(!!i.misses.length)
  const ranked = [...items].sort((a, b) => not(a) - not(b) || order(a.x, b.x, goal))
  // While the robustness checks are being read, nothing is named best.
  const reading = board.status === 'loading' || board.status === 'idle'
  const top = reading ? undefined : ranked.find((i) => !i.misses.length)
  const own = view.own?.plan === set.plan ? items.find((i) => i.x.s === view.own!.s && i !== top) : undefined
  const shown = own ?? top
  const nearest = [...items].sort((a, b) => a.misses.length - b.misses.length || order(a.x, b.x, goal)).slice(0, 3)

  // The sidebar also has to stand on the judge years, or its figures are of other years.
  const inUse = (i: Row) => { const c = i.x.choice; return set.per === judgePeriod(i.info.periods, split)?.id && set.acc === 'prop' && set.s === i.x.s && set.sz === c.sz && set.stop === c.stop && set.cut === c.cut && set.pay === c.pay && set.fee === c.fee }
  const use = (x: Found) => {
    const info = catalog.strategies.find((s) => s.id === x.s)!, per = judgePeriod(info.periods, split)
    // The strategy first: periods and sizes belong to it.
    change({ acc: 'prop', s: x.s })
    change({ ...x.choice, ...(per ? { per: per.id } : {}) })
    // Best strategy assumes the same size once funded and the usual timing of payouts.
    resetFunded(set.plan)
  }
  const track = (x: Found) => { startAccount({ plan: set.plan, s: x.s, ...x.choice, keep: set.keep }); go('my-accounts') }
  const open = (s: string) => {
    put({ own: { plan: set.plan, s } })
    // After the card has drawn it: bring it into sight and take the keyboard there.
    setTimeout(() => { card.current?.focus({ preventScroll: true }); card.current?.scrollIntoView({ block: 'nearest' }) }, 50)
  }
  const marked = own?.x.s ?? null

  // Under the judge figure, the pick years' one: without it the order of the list could not be followed.
  const before = (text: string) => <span className="block text-neutral-400">{text}</span>
  const money = (v: number) => <span className={tone(v)}>{$(v)}</span>
  const cols: { id: string; name: ReactNode; tip: string; sort: (i: Row) => number | string | null; up?: boolean; cell: (i: Row) => ReactNode; left?: boolean }[] = [
    { id: 'name', name: 'Strategy', tip: 'Choose a line to open it in the card above', left: true, up: true, sort: (i) => i.name, cell: (i) => (
      <span className="block min-w-36 xl:min-w-56">
        <span className="block text-sm text-neutral-100">{i.name}{inUse(i) && <span className="text-neutral-400">, in use</span>}{marked === i.x.s && <span className="text-neutral-400">, your choice</span>}</span>
        <span className="text-neutral-400">{i.settings}</span>
        {i.misses.length > 0 && <span className="block text-neutral-300">No: {i.misses.join('; ')}</span>}
      </span>) },
    { id: 'pass', name: w.column, tip: `${w.chance} in ${yr.judge}`, sort: (i) => i.x.judge.pass, cell: (i) => <>{pc(i.x.judge.pass)}{goal === 'pass' && before(`${yr.pickShort}: ${pc(i.x.pick.pass)}`)}</> },
    { id: 'flip', name: <>Against<br />coin flip</>, tip: `Dot: ${w.flip}. Tick: the same trades with their average taken out. The line runs from 0 to 100%`, sort: (i) => (i.x.flip ? i.x.judge.pass - i.x.flip.pass : null), cell: (i) => (i.x.flip ? <Marks pass={i.x.judge.pass} coin={i.x.flip.pass} /> : '—') },
    { id: 'days', name: 'Days', tip: `Median trading days, ${yr.judge}`, up: true, sort: (i) => i.x.judge.days, cell: (i) => wholeDays(i.x.judge.days) },
    { id: 'pick', name: <>A usual year<br />{yr.pickShort}</>, tip: `Usual 12 months after fees in ${yr.pick}, where the settings were picked`, sort: (i) => i.x.pick.mid, cell: (i) => money(i.x.pick.mid) },
    { id: 'judge', name: <>A usual year<br />{yr.judgeShort}</>, tip: `Usual 12 months after fees in ${yr.judge}`, sort: (i) => i.x.judge.mid, cell: (i) => money(i.x.judge.mid) },
    { id: 'lost', name: <>Losing<br />years</>, tip: `Stretches of 12 months in ${yr.judge} that lost money`, up: true, sort: (i) => i.x.judge.lost, cell: (i) => <>{pc(i.x.judge.lost)}{goal === 'safe' && before(`${yr.pickShort}: ${pc(i.x.pick.lost)}`)}</> },
    { id: 'holds', name: <>Meets<br />the rule</>, tip: 'The rule is written above the table', sort: (i) => -i.misses.length, cell: (i) => (i.misses.length ? <span className="text-red-300">no</span> : <span className="text-emerald-300">yes</span>) },
  ]
  const by = cols.find((c) => c.id === view.sort)?.sort
  const rows = !by ? ranked : [...ranked].sort((a, b) => {
    const x = by(a), y = by(b)
    if (not(a) !== not(b) || x === null || y === null) return not(a) - not(b) || (x === y ? 0 : x === null ? 1 : -1)
    return (x < y ? -1 : x > y ? 1 : 0) * (view.up ? 1 : -1)
  })
  const kept = items.filter((i) => !i.misses.length).length, still = got.finished ? stayed(items.map((i) => i.x), goal) : null
  const rankRows: RankRow[] = still?.rows.map((r) => { const i = items.find((v) => v.x.s === r.s)!; return { ...r, name: i.name, settings: i.settings, pick: i.x.pick, judge: i.x.judge } }) ?? []
  const names = (why: 'hours' | 'few') => got.left.filter((l) => l[1] === why).map(([id]) => catalog.strategies.find((s) => s.id === id)?.name ?? id)
  const hours = names('hours'), few = names('few')
  const tried = got.done - got.left.length - got.failed.length, failed = got.failed.map(([id]) => catalog.strategies.find((s) => s.id === id)?.name ?? id)
  const figure = { pass: w.flip, money: 'usual year after fees', safe: 'share of losing years' }[goal]
  const sidebar = () => { const p = now.periods.find((v) => v.id === set.per), past = p?.to && p.to > SPLITS[split].judge[1]; return `Set in the sidebar${p ? `, period ${p.name}` : ''}.${past ? ` It runs past ${LAST_TEXT}, so its figures differ from these.` : ''}` }
  const status = got.finished ? <>On <span className="text-neutral-100">{plan.name}</span>{items.length > 0 && `: ${kept} of ${items.length} strategies meet the rule`}</>
    : <>Searching every strategy on <span className="text-neutral-100">{plan.name}</span>: {got.done} of {got.total} done</>

  return (
    <div className="space-y-4 p-4">
      <HeaderActions><span className="text-xs text-neutral-400">Years</span><Segmented label="Years" value={split} onChange={(y) => { localStorage.setItem(YKEY, y); put({ years: y }) }} options={YEAR_OPTIONS} /><Segmented label="Goal" value={goal} onChange={(g) => { localStorage.setItem(KEY, g); put({ goal: g }) }} options={[{ value: 'pass', label: w.goal, title: `The highest ${w.flip}` }, { value: 'money', label: 'Most money', title: 'The best usual 12 months after fees' }, { value: 'safe', label: 'Fewest losing years', title: 'The fewest stretches of 12 months that lose money' }]} /></HeaderActions>

      <section aria-label="The answer" className="surface rounded-md border border-neutral-800 px-5 py-4">
        <div role="status" className="text-sm text-neutral-400">{status}</div>
        {!got.finished && <div className="mt-2 h-1 bg-neutral-800" role="progressbar" aria-label="Strategies done" aria-valuemin={0} aria-valuemax={got.total} aria-valuenow={got.done}><div className="h-full bg-neutral-300 transition-[width]" style={{ width: `${(got.done / (got.total || 1)) * 100}%` }} /></div>}
        {failed.length > 0 && <p className="mt-2 text-sm text-neutral-100"><span className="text-red-300">{failed.length} {failed.length === 1 ? 'strategy' : 'strategies'} could not be worked out</span> ({failed.slice(0, 3).join(', ')}{failed.length > 3 && ` and ${failed.length - 3} more`}: {got.failed[0][1]}), so the best one may be missing here. Open this page again to retry.</p>}
        {!shown && (reading && items.length ? <p className="mt-2 text-neutral-300">Reading the robustness checks…</p>
          : got.finished && !items.length ? <p className="mt-2 text-xl text-neutral-50">{got.failed.length ? 'The calculation failed, so there is no answer for this plan.' : 'No strategy could be searched on this plan.'}</p>
          : got.finished ? (
            <>
              <p className="mt-2 max-w-[60ch] text-2xl font-medium text-neutral-50">On this evidence no strategy is worth buying this account for.</p>
              <p className="mt-3 text-sm text-neutral-400">The nearest ones, and what each misses:</p>
              <ul className="mt-1 text-sm">{nearest.map((i) => <li key={i.x.s} className="border-t border-neutral-800 py-1.5 first:border-t-0"><button type="button" className={LINK + ' text-neutral-100'} onClick={() => open(i.x.s)}>{i.name}</button> <span className="text-neutral-400">{i.settings}.</span> <span className="text-neutral-200">Missed: {i.misses.join('; ')}.</span></li>)}</ul>
            </>
          ) : <p className="mt-2 text-neutral-300">{items.length ? 'None meets the rule so far.' : 'The first results appear in a few seconds.'}</p>)}
        {shown && <Card split={split} sizes={neighbours(sizesOf(raw, !!shown.info.inst.micro), shown.x.choice.sz).map((v) => sizeName(v, shown.info.inst.micro, shown.info.inst.code))} item={shown} plan={plan} goal={goal} instant={instant} searching={!got.finished} own={!!own} headRef={card}
          label={own ? 'Your choice' : got.finished ? 'Best on this plan' : 'Best so far'}
          inUse={inUse(shown) ? sidebar() : null} onUse={() => use(shown.x)} onBack={own ? () => put({ own: null }) : undefined} onTrack={() => track(shown.x)} onGo={go} />}
        {board.status === 'error' && <p className="mt-2 text-sm text-neutral-200">The robustness checks could not be read, so they are not counted here.</p>}
      </section>

      <div className="space-y-1 text-xs text-neutral-400">
        <p>Meets the rule: money made in a usual year of both stretches, at most 12 accounts a year, {w.flip} at least 10 points above the coin flip, and no failed robustness check.</p>
        <p className="text-neutral-200">{view.sort === 'rank' ? <>Order: those that meet the rule first, then by the {figure} of the weaker stretch, {yr.pickShort} or {yr.judgeShort}.</> : <>Sorted by one column, those that meet the rule still first. <button type="button" className={LINK} onClick={() => put({ sort: 'rank' })}>Back to the usual order</button></>}</p>
      </div>
      <div className="surface overflow-x-auto rounded-md border border-neutral-800">
        <table className={TABLE + ' max-xl:[&_td]:px-1 max-xl:[&_th]:px-1 [&_td:first-child]:pl-3 [&_th:first-child]:pl-3 [&_td:last-child]:pr-3 [&_th:last-child]:pr-3'} aria-label="Strategies, money after fees">
          <thead><tr>{cols.map((c) => (
            <th key={c.id} scope="col" title={c.tip} aria-sort={view.sort === c.id ? (view.up ? 'ascending' : 'descending') : undefined} className={HEAD + (c.left ? 'text-left' : 'text-right')}>
              <button type="button" className={'whitespace-nowrap hover:text-neutral-50 ' + (c.left ? 'text-left' : 'text-right') + (view.sort === c.id ? ' text-neutral-50' : '')} onClick={() => put({ sort: c.id, up: view.sort === c.id ? !view.up : !!c.up })}>{c.name}</button>
            </th>
          ))}</tr></thead>
          <tbody>
            {rows.slice(0, view.more ? undefined : 15).map((i) => (
              <tr key={i.x.s} tabIndex={0} aria-current={marked === i.x.s || undefined} onClick={() => open(i.x.s)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(i.x.s) } }}
                className={'cursor-pointer focus-visible:-outline-offset-2 ' + (marked === i.x.s ? 'bg-neutral-800' : 'hover:bg-neutral-800/60')}>
                {cols.map((c) => <td key={c.id} className={CELL + (c.left ? 'text-left' : 'text-right whitespace-nowrap')}>{c.cell(i)}</td>)}
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={cols.length} className="px-3 py-4 text-sm text-neutral-400">{got.finished ? 'Nothing to list.' : 'The first results appear in a few seconds.'}</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 text-xs text-neutral-400">
        <span>Money is what a usual 12 months left after fees.</span>
        {rows.length > 15 && <button type="button" className={LINK + ' text-neutral-200'} onClick={() => put({ more: !view.more })}>{view.more ? 'Show the first 15' : `Show all ${rows.length}`}</button>}
      </div>

      {items.length > 0 && (
        <Panel
          title={still ? `${still.still} of the best ${still.k} stayed in the best ${still.k}. Blind picking gives ${Math.round(still.luck)}.` : got.finished ? 'Too few strategies to compare older years with later ones.' : 'Older years are compared with later ones when the search is done.'}
          subtitle={still ? `The ${still.k} best of ${yr.pick} by ${figure}, and where each ended among all ${still.n} in ${yr.judge}. Each with its settings for this goal. The best ${still.k} end above the dashed line.` : undefined}>
          {still && <Ranks rows={rankRows} k={still.k} n={still.n} goal={goal} split={split} instant={instant} chosen={marked ?? top?.x.s ?? null} onPick={open} />}
        </Panel>
      )}

      <div className="max-w-[85ch] space-y-1 text-xs text-neutral-400">
        <p>{tried} strategies and {got.tried.toLocaleString('en-US')} choices were tried{got.finished ? '' : ' so far'}, so some look good by luck alone.</p>
        <details>
          <summary className="w-fit cursor-pointer rounded text-neutral-200">How this is worked out</summary>
          <ul className="mt-2 list-disc space-y-1 pl-4">
            <li>Each strategy&apos;s settings are picked on {yr.pick} and then worked out on {yr.judge}. Judging ends on {LAST_TEXT}. A year that was looked at while a strategy was made is not unseen.</li>
            <li>The strategies&apos; own rules are not changed: only size, own daily limit, cut, payouts and fees.</li>
            {goal === 'pass' && <li>For this goal, settings that usually need more than half a year, or leave more than a third of the accounts open, are not taken.</li>}
            <li>The years before 2020 are not used: these plans did not exist then and contracts were worth far less.</li>
            <li>Slippage, big news, prices and quiet weeks follow the sidebar. A robustness check that fails is read from the Scoreboard.</li>
            {hours.length > 0 && <li>Left out because of this plan&apos;s trading hours: {hours.join(', ')}.</li>}
            {few.length > 0 && <li>Left out with too few trades: {few.join(', ')}.</li>}
          </ul>
        </details>
      </div>
    </div>
  )
}
