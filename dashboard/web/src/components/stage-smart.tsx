// The best plan found for each goal, with your own on top: ready files for Topstep 50K and Vest, a search here for the other plans.
import { useEffect, useState, type ReactNode } from 'react'
import { useAsync } from '../api'
import { oldFile, STAGE_REST, type Win } from '../all-data'
import { BUTTON, CELL, HEAD, LINK, TABLE } from '../all-parts'
import { checkPlan, runPlan, searchPlans, useProgress, useSearchProgress, whole, type Found, type FoundPlans, type Run, type StagePlan, type Verdict } from '../all-stage'
import { chosen, stageName, topRisk, VERDICT, type Ctx } from './stage-words'
import { AsyncNotice } from './ui'

const GOAL: Record<string, [string, string]> = { money: ['Most money', 'highest usual 12 months'], safe: ['Safest', 'best result in a bad year'], pays: ['Most payouts', 'most per year'], fast: ['Fastest payout', 'shortest wait'], hold: ['Holds up best', 'strongest in its weakest years'] }
const ORDER: Win[] = ['m', 'e', 'n', 'r']
/** The stretch picked on and those that share no day with it, oldest first. 2020–2026 leaves nothing to check on. */
const columns = (w: Win) => ORDER.filter((q) => (w === 't' ? STAGE_REST.t : [w, ...STAGE_REST[w]]).includes(q))
type Lot = { tried: number; best: Found[] }
type Rows = { lot: Lot; hold?: Found; goals: string[] }

const years = (n: { mid: number; lo: number }, U: Ctx['U']) => <><span className={'block text-sm ' + (n.mid < 0 ? 'text-red-300' : 'text-neutral-100')}>{U(n.mid)}</span><span className={'block ' + (n.lo < 0 ? 'text-red-300' : 'text-neutral-400')}>bad year {U(n.lo)}</span></>
type Use = Ctx & { onUse: (P: StagePlan, name: string) => void }

/** found: null while there is nothing to compare with, then only your own plan is shown. */
function Table(c: Use & { found: Rows | null }) {
  const { data, w, P, plan, opts, U, name, size, found } = c, cols = columns(w)
  const mine = useAsync(`stage|mine|${JSON.stringify([plan.id, P, w, opts])}`, async () => Object.fromEntries(await Promise.all(cols.map(async (q) => { const r = await runPlan(plan, P, data, q, opts); return [q, whole(r, data, q) ? r : null] as const }))) as Partial<Record<Win, Run | null>>)
  const check = useAsync(`stage|check|${JSON.stringify([plan.id, P, w, opts])}`, () => checkPlan(plan, P, data, w, opts)), done = useProgress()
  const rows: (Found & { goals: string[] })[] = []
  for (const [goal, b] of [...(found?.lot.best.map((b, i) => [found.goals[i], b] as const) ?? []), ...(found?.hold ? [['hold', found.hold] as const] : [])]) {
    const twin = rows.find((r) => JSON.stringify(r.P) === JSON.stringify(b.P))
    if (twin) twin.goals.push(goal)
    else rows.push({ ...b, goals: [goal] })
  }
  const written = (Q: StagePlan) => <>
    {Q.st.map((s, i) => <p key={i}><span className="text-neutral-400">{stageName(c, i, Q)}:</span> {name(s.id)}, {size(s.sz, s.id)}{s.day ? `, done for the day at +${U(s.day)}` : ''}</p>)}
    <p className="text-neutral-400">{chosen(c, Q)}</p>
  </>
  const now = mine.status === 'done' && !mine.busy ? mine.data : null, ok = check.status === 'done' && !check.busy ? check.data : null
  const cell = CELL + 'py-2 align-top ', waiting = <span className="text-neutral-400">…</span>
  type Judged = { verdict: Verdict; holds: number; n: number; mid: number; lo: number }
  const line = (key: string, title: string, why: ReactNode, Q: StagePlan, r: Partial<Record<Win, { mid: number; lo: number } | null>> | null, v: Judged | string, use: ReactNode, hold: boolean) => (
    <tr key={key} className={key === 'own' ? 'bg-neutral-800/60' : ''}>
      <td className={cell + 'min-w-24 xl:min-w-32'}><span className="block text-sm text-neutral-100">{title}</span><span className="text-neutral-400">{why}</span>{use && <span className="mt-1.5 block">{use}</span>}</td>
      <td className={cell + 'min-w-20 xl:min-w-28 text-neutral-400'}>{typeof v === 'string' ? v : <><span className={'block text-sm ' + VERDICT[v.verdict][1]}>{VERDICT[v.verdict][0]}</span>{v.holds} of {v.n} tests</>}</td>
      <td className={cell + 'min-w-48 xl:min-w-72'}>{written(Q)}</td>
      {cols.map((q) => <td key={q} className={cell + 'whitespace-nowrap ' + (!hold && w !== 't' && q !== w ? 'bg-neutral-950/50' : '')}>{r === null ? waiting : r[q] ? years(r[q], U) : <span className="text-neutral-500">{r[q] === undefined ? 'not worked out yet' : 'no full data'}</span>}</td>)}
      <td className={cell + 'whitespace-nowrap text-neutral-400'}>{typeof v === 'string' ? '' : years(v, U)}</td>
    </tr>
  )
  const more = (r: { pays: number; fast: number } | null | undefined) => r && <><br />{r.pays.toFixed(1)} payouts a year, {r.fast > 365 ? 'usually none in the first year' : `first after ${Math.round(r.fast)} days`}</>
  return (
    <div className="surface overflow-x-auto rounded-md border border-neutral-800">
      <table className={TABLE} aria-label="Plans by goal">
        <thead><tr>
          <th className={HEAD + 'text-left'}>Goal</th><th className={HEAD + 'text-left'}>Safety check</th><th className={HEAD + 'text-left'}>Plan</th>
          {cols.map((q) => <th key={q} className={HEAD + 'text-left'}>{data.win[q][2]}<br />{w === 't' || q === w ? 'picked on this' : w === 'e' && q === 'r' ? 'judged on this' : 'check'}</th>)}
          <th className={HEAD + 'text-left'}>Monte Carlo<br />shuffled years</th>
        </tr></thead>
        <tbody>
          {line('own', 'Yours now', <>for comparison{more(now?.[w])}</>, P, mine.status === 'error' ? {} : now, ok ? { ...ok, mid: ok.base.mid, lo: ok.base.lo } : check.status === 'error' ? 'could not be run' : `test ${done + 1}…`, null, true)}
          {rows.map((r) => line(r.goals.join(), r.goals.map((g, i) => (i ? GOAL[g]?.[0].toLowerCase() : GOAL[g]?.[0])).join(', '), <>{r.goals.map((g) => GOAL[g]?.[1]).join(', ')}{r.goals[0] === 'hold' && ', picked on 2020–2022 and 2023–2026 together'}{more(r.r[w])}</>, r.P, r.r, r.c[w] ?? 'not checked', <button type="button" className={BUTTON} onClick={() => c.onUse(r.P, GOAL[r.goals[0]]?.[0] ?? r.goals[0])}>Use</button>, r.goals[0] === 'hold'))}
        </tbody>
      </table>
    </div>
  )
}

function Notes({ c, tried }: { c: Ctx; tried: number }) {
  const { data, w, vest, old, U, plan } = c, top = topRisk(c)
  return (
    <p className="max-w-[100ch] text-neutral-400">
      Usual 12 months after fees, for one account. A bad year is one in ten. {tried.toLocaleString('en-US')} plans were tried on {data.win[w][2]}
      {vest ? '; only plans that need at most 12 accounts in an average year can win' : old ? ', only with strategies that keep the prop rules' : ', only with strategies that keep the rules of this plan'}.{' '}
      {w === 't' ? 'Every year was used for picking, so nothing is left to check these on. Choose one stretch of years to see how picks do outside it.' : 'The best of so many always looks better than it will be: trust a pick more when the check years are good too.'}
      {Number.isFinite(top) && ` ${plan.firm}’s daily loss limit ends the account, in the evaluation too. So every day here stops at a loss of ${U(top)}, and no trade risks more than that.`}
    </p>
  )
}

function Ready(c: Use) {
  const { data, w, P, vest } = c
  const file = useAsync(`stage|found|${vest}`, () => (vest ? oldFile<FoundPlans>('strategies/plans_vest_2020.js', 'VPLANS') : oldFile<FoundPlans>('strategies/plans_2020.js', 'PLANS')))
  if (file.status !== 'done') return <AsyncNotice state={file} what="the plans" errorTitle="No plans have been searched yet" />
  const by = file.data.by[P.slip ?? 0], lot = by?.[w]
  if (!lot) return (
    <div className="space-y-3">
      <p className="text-neutral-200">The ready plans picked on {data.win[w][2]} are not made yet. Choose other years to see them.</p>
      <Table {...c} found={null} />
    </div>
  )
  // The pick that holds up best was made on all years, so it has no place next to a judging stretch.
  const hold = w === 'e' || w === 'r' ? undefined : by.mn?.best[0]
  return (
    <div className="space-y-3">
      {!lot.best.length && <p className="text-neutral-200">{lot.tried.toLocaleString('en-US')} plans were tried on {data.win[w][2]}. None of the best ones gets by with 12 accounts a year, so there is nothing to recommend for these years.</p>}
      <Table {...c} found={{ lot, hold, goals: file.data.goals }} />
      <Notes c={c} tried={lot.tried} />
    </div>
  )
}

/** Searches started while the page is open, with how often. The results themselves are remembered by searchPlans. */
const started = new Map<string, number>()
/** Accounts whose search was started once: other years then start by themselves. */
const asked = new Set<string>()
const GOALS = ['money', 'safe', 'pays', 'fast']
function Search(c: Use) {
  const { data, w, plan, opts, P, strategies } = c, slip = P.slip ?? 0
  const key = JSON.stringify([plan.id, slip, w, opts]), [, redraw] = useState(0)
  // The number of the try is part of the key, so a stopped search can be started again.
  const state = useAsync(started.has(key) ? `stage|search|${key}|${started.get(key)}` : null, () => searchPlans(plan, slip, data, w, opts, strategies))
  const mark = JSON.stringify([plan.id, slip, opts])
  useEffect(() => {
    // A newer search stops the one before it. Coming back to those years starts it again.
    if (!asked.has(mark) || (started.has(key) && !(state.status === 'error' && !state.busy && state.detail === 'stopped'))) return
    started.set(key, (started.get(key) ?? 0) + 1)
    redraw((v) => v + 1)
  }, [mark, key, state])
  const progress = useSearchProgress(), running = started.has(key) && (state.status === 'loading' || state.busy), stopped = started.has(key) && state.status === 'error' && !state.busy
  const start = () => { asked.add(mark); started.set(key, (started.get(key) ?? 0) + 1); redraw((v) => v + 1) }
  if (started.has(key) && state.status === 'done' && !state.busy) return (
    <div className="space-y-3">
      {state.data.best.length ? <Table {...c} found={{ lot: state.data, goals: GOALS }} /> : <><p className="text-neutral-200">No plan could be found: no strategy can be used on {plan.name} in these years, or the price is unknown.</p><Table {...c} found={null} /></>}
      <Notes c={c} tried={state.data.tried} />
    </div>
  )
  return (
    <div className="space-y-3">
      <div className="surface max-w-[75ch] rounded-md border border-neutral-800 p-5">
        <p className="text-neutral-200">There is no ready list of plans for {plan.name}. It can be searched for here, picked on {data.win[w][2]}. This takes up to a minute. Other years you choose afterwards are searched by themselves.</p>
        {running ? <>
          <div className="mt-3 h-1 bg-neutral-800" role="progressbar" aria-label="Search done" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}><div className="h-full bg-neutral-300 transition-[width]" style={{ width: `${progress * 100}%` }} /></div>
          <p role="status" className="mt-2 text-neutral-400">Searching, {Math.round(progress * 100)}% done…</p>
        </> : <>
          {stopped && <p className="mt-2 text-red-300">The search stopped: {state.detail}</p>}
          <button type="button" className={BUTTON + ' mt-3'} onClick={start}>Start the search</button>
        </>}
      </div>
      <Table {...c} found={null} />
    </div>
  )
}

export function Smart(c: Use & { onYears: (w: Win) => void }) {
  const { data, w, old, onYears } = c, judge = data.win.r[2], pick = data.win.e[2]
  return (
    <div className="space-y-3">
      <p className="text-neutral-400">
        {w === 'e' ? `Picked on ${pick}. ${judge} had no say in it, so judge the plans there.` : <button type="button" className={LINK} onClick={() => onYears('e')}>Pick on {pick} and judge on {judge}</button>}
      </p>
      {old ? <Ready {...c} /> : <Search {...c} />}
    </div>
  )
}
