// A plan with its own strategy, size and daily stop for each stage of an account, on any prop plan. The calculations are in all-stage.ts.
import { useEffect, useMemo, useState } from 'react'
import { useApp } from '../app'
import { useAsync } from '../api'
import { STAGE_WINS, stageData, useCompare, useWindow, type Compare } from '../all-data'
import { LINK, Years } from '../all-parts'
import { basePlan, stagesOf, type StagePlan } from '../all-stage'
import { Editor } from '../components/stage-editor'
import { Now } from '../components/stage-now'
import { Safety } from '../components/stage-safety'
import { Smart } from '../components/stage-smart'
import { context, fixedPay, noRobots } from '../components/stage-words'
import { AsyncNotice, HeaderActions, Segmented } from '../components/ui'
import { termsOf } from '../prop-terms'

type View = 'plan' | 'smart' | 'check'
let lastView: View = 'plan'
const KEEP = 'sim-stage-plans'
/** Kept per plan. Topstep 50K and all Vest sizes keep the names they were always saved under. */
type Kept = Record<string, { P: StagePlan; used?: { name: string; plan: string } }>
const readKept = (): Kept => { try { return JSON.parse(localStorage.getItem(KEEP) ?? '{}') as Kept } catch { return {} } }

/** What is special about this plan, and the rules the figures follow. */
function About() {
  const { plan, set, info } = useApp(), pay = fixedPay(plan), terms = plan.rules ? termsOf(plan, set, info) : null
  return (
    <>
      {pay !== null && <p className="max-w-[100ch] text-neutral-200">There is no funded account: the firm pays ${pay.toLocaleString('en-US')} once after the target, and then the account is over. Nothing can be switched there, so this plan has one stage.</p>}
      {plan.instant && <p className="max-w-[100ch] text-neutral-200">This account is funded at once, so there is no evaluation stage.</p>}
      {noRobots(plan) && <p className="max-w-[100ch] text-neutral-200">{plan.firm} does not allow trading robots: every trade has to be placed by hand from the signals.</p>}
      {plan.priced === false && <p className="max-w-[100ch] text-neutral-200">The price of this plan is not known, so money after fees cannot be worked out.</p>}
      {terms && <details className="max-w-[100ch] text-neutral-400">
        <summary className="cursor-pointer hover:text-neutral-50">Rules followed, and what is not known</summary>
        <div className="mt-2 space-y-2 border-l border-neutral-700 pl-3">
          <p><span className="text-neutral-200">Account:</span> {terms.rules.join(', ')}.</p>
          {!plan.instant && pay === null && <p><span className="text-neutral-200">Funded:</span> {terms.payout.join(', ')}.</p>}
          {(plan.instant || pay !== null) && <p><span className="text-neutral-200">Payouts:</span> {terms.payout.join(', ')}.</p>}
          {plan.idle && <p><span className="text-neutral-200">No trades:</span> {plan.idle}.{set.keep === '1' && ' Quiet weeks is on, so this is not counted.'}</p>}
          {plan.news && <p><span className="text-neutral-200">Big news:</span> {plan.news.replace(/\.$/, '')}.{set.news !== '1' && ' Big news is off, so this is not counted.'}</p>}
          {plan.notes?.map((n) => <p key={n}>{n}</p>)}
        </div>
      </details>}
    </>
  )
}

function Loaded({ data, base }: { data: Compare; base: StagePlan }) {
  const { catalog, plan, set } = useApp()
  const [kept, setKept] = useState(readKept), [view, setView] = useState(lastView), [w, setW] = useWindow(STAGE_WINS)
  useEffect(() => localStorage.setItem(KEEP, JSON.stringify(kept)), [kept])
  const under = plan.rules ? plan.id : plan.inst ? 'vest' : 'topstep', saved = kept[under]
  const { slip: _, ...start } = base
  // A saved plan with a strategy that is gone, or one made for other stages, is not used.
  const own = saved?.P.st.length === stagesOf(plan) && saved.P.st.every((s) => catalog.strategies.some((x) => x.id === s.id)) ? saved.P : start
  const P = useMemo<StagePlan>(() => {
    // A payout or fee choice this plan no longer offers goes back to the example's.
    const keys = Object.keys(plan.rules ?? {}), has = (i: number, v?: string) => !plan.rules || !v || keys.some((k) => k[i] === v)
    return { ...own, ...(has(0, own.fee) ? {} : { fee: start.fee }), ...(has(1, own.path) ? {} : { path: start.path }), slip: Number(set.slip) }
  }, [own, plan, set.slip, start.fee, start.path])
  const store = (next: StagePlan, used?: string) => { const { slip: _s, ...q } = next; setKept((old) => ({ ...old, [under]: { P: q, used: used ? { name: used, plan: JSON.stringify(q) } : old[under]?.used } })) }
  const ctx = context(plan, set, catalog.strategies, data, w, P)
  const show = (v: View) => setView((lastView = v)), same = JSON.stringify(own) === JSON.stringify(start)
  return (
    <div className="space-y-4 p-5">
      <HeaderActions>
        <Segmented label="View" value={view} onChange={show} options={[{ value: 'plan', label: 'This plan' }, { value: 'smart', label: 'Smart settings' }, { value: 'check', label: 'Safety check' }]} />
        <Years data={data} value={w} onChange={setW} only={STAGE_WINS} />
      </HeaderActions>
      <p className="text-neutral-400">
        {plan.name}, one account{plan.inst || plan.instant ? ' at a time' : ''}. {saved?.used?.plan === JSON.stringify(own) ? `Set to "${saved.used.name}". ` : same ? 'This is only an example to start from. ' : ''}
        {!same && <button type="button" className={LINK} onClick={() => store(start)}>Back to the example</button>}
      </p>
      <About />
      {view !== 'smart' && <Editor {...ctx} onChange={(q) => store(q)} />}
      {view === 'plan' ? <Now {...ctx} /> : view === 'check' ? <Safety {...ctx} /> : <Smart {...ctx} onYears={setW} onUse={(q, name) => { store(q, name); show('plan') }} />}
    </div>
  )
}

export default function Stages() {
  const { plan, set, catalog } = useApp(), data = useCompare()
  const win = useMemo(() => (data.status === 'done' ? stageData(data.data) : null), [data])
  const opts = { keep: set.keep, deal: set.deal, news: set.news }, key = JSON.stringify([plan.id, opts])
  const base = useAsync(`stage|start|${key}`, async () => ({ key, P: await basePlan(plan, catalog.strategies, opts) }))
  if (data.status !== 'done' || !win) return <div className="p-5"><AsyncNotice state={data} what="the strategies" errorTitle="The strategies could not be loaded" /></div>
  if (base.status !== 'done' || base.data.key !== key) return <div className="p-5"><AsyncNotice state={base.status === 'done' || base.busy ? { status: 'loading' } : base} what="the plan" errorTitle="The plan could not be loaded" /></div>
  return <Loaded key={plan.id} data={win} base={base.data.P} />
}
