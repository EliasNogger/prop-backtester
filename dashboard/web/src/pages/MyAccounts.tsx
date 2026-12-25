// Your own prop accounts: where each stands today, and what usually came next from there.
import { useState } from 'react'
import { cutFor, cutText, pc, planFor, sizeName, usd, useApp, wholeDays, day, type Period, type Plan, type Settings, type StrategyInfo } from '../app'
import { calc } from '../calc'
import { BUTTON, LINK } from '../all-parts'
import { ChartTitle, ErrorBox, Key, Muted, Segmented } from '../components/ui'
import { everyStart, loadDays, summary, type Start } from '../prop'
import { separatePeriods } from '../holds'
import { balanceMoney, defaultPeriod, forgetStarted, jobKey, money, otherYears, settingsFor, sizesOn, startedAccount, today, useAccountsStore, useJobs, whole, type Job } from '../components/my-data'
import { AccountForm, PRIMARY, UpdateToday } from '../components/my-form'
import { quickSizes } from '../components/Sidebar'
import { MyGraph, type Point } from '../components/my-graph'
import { Answer, Periods, Sizes, type Chances } from '../components/my-result'
import { INPUT } from '../components/fields'
import { fundedJob, type FundedChances } from '../components/my-funded-run'
import { FundedView } from '../components/my-funded-view'
import { MoneyTab } from '../components/my-money'
import { emptyFunded, fundedPlan, fundedRules, standFunded, startFunded, wholeFunded, type Funded, type Stand } from '../my-funded'
import { removeAccount } from '../my-money'
import { fromHere, newRound, noSize, roundLog, standing, todayRules, undo, upToDate, type MyAccount, type Standing, type TodayRules } from '../my-account'

const chances = (s: Settings, plan: Plan, st: Standing): Job<Chances> => ({
  key: jobKey('mine', s, st),
  run: async () => {
    const d = await loadDays(s)
    if (d.length < 5) return { few: true }
    const from = fromHere(d, plan, st), fresh = summary(everyStart(d, plan)).pass
    const est = await calc<number>(s, '(()=>{const T=TR.filter(t=>inPer(t.d,s.per));return T.length?T.filter(t=>t.est).length/T.length:0})()')
    return { few: false, from, fresh, est }
  },
})

const SELECTED = 'sim-my-account', TAB = 'sim-my-tab'
/** The years chosen on this page, by account. Kept while the dashboard is open, never saved. */
const years: Record<string, string> = {}

export default function MyAccounts() {
  const app = useApp(), { catalog } = app, store = useAccountsStore(), list = store.list
  const [prefill, setPrefill] = useState(startedAccount)
  const [chosen, setChosen] = useState(() => localStorage.getItem(SELECTED) ?? ''), [mode, setMode] = useState<Mode>(prefill ? 'add' : '')
  const [, redraw] = useState(0)
  const [tab, setTab] = useState(() => (!prefill && sessionStorage.getItem(TAB) === 'money' ? ('money' as const) : ('accounts' as const)))
  const openTab = (t: 'accounts' | 'money') => { sessionStorage.setItem(TAB, t); store.clear(); setTab(t) }
  const dropPrefill = () => { forgetStarted(); setPrefill(null) }
  const show = (m: Mode) => { store.clear(); if (mode === 'add' && m !== 'add') dropPrefill(); setMode(m) }
  const pick = (id: string) => { localStorage.setItem(SELECTED, id); setChosen(id); show('') }
  // Every account with what can be said about it at once; the chances follow.
  const all = (list ?? []).map((a): Row => {
    const found = catalog.firms.find((p) => p.id === a.plan), info = catalog.strategies.find((s) => s.id === a.s)
    const plan = found && planFor(found, { keep: a.keep, deal: '0' })
    const funded = a.stage === 'funded' && found ? fundedOf(a, found) : null
    const st = plan && a.stage !== 'funded' ? standing(a, plan, today()) : null
    const period = info && (info.periods.find((p) => p.id === years[a.id]) ?? defaultPeriod(info))
    const set = plan && info ? settingsFor(app, a, info, plan, period!.id) : null
    const sizeOk = !!set && sizesOn(info!, plan!).all.includes(a.sz)
    const live = st && set && !st.wrong.length && !st.over
    const t = live ? todayRules({ ...a, stop: set.stop, cut: set.cut }, st, plan!, set, today()) : null
    const fundedSt = funded?.st, fundedLive = funded && set && sizeOk && !fundedSt!.over && !fundedSt!.wrong.length
    return { a, plan, info, st, set, period, sizeOk, t, funded, job: live && sizeOk && !reached(t) ? chances(set, plan!, st) : null, fundedJob: fundedLive ? fundedJob(funded.full, set, fundedSt!) : null }
  })
  const now = all.find((x) => x.a.id === chosen) ?? all[0]
  const ordered = now ? [now, ...all.filter((x) => x !== now)] : []
  const results = useJobs(ordered.map((x) => x.job)), resultOf = (id: string) => results[ordered.findIndex((x) => x.a.id === id)]
  const ahead = useJobs(ordered.map((x) => (tab === 'accounts' ? x.fundedJob : null))), aheadOf = (id: string) => ahead[ordered.findIndex((x) => x.a.id === id)]

  if (!list) return <div className="space-y-3 p-5">{store.error ? <><ErrorBox title="Your accounts could not be loaded" detail={store.error} /><button type="button" className={BUTTON} onClick={() => void store.load()}>Try again</button></> : <Muted>Opening your accounts…</Muted>}</div>

  const add = async (a: MyAccount) => { if (await store.save((l) => [...l, a])) { dropPrefill(); pick(a.id) } }
  const covers = <p className="text-xs text-neutral-400">For evaluations, accounts funded at once and funded accounts with known payout rules.</p>
  const tabs = <Segmented label="Accounts or money" value={tab} onChange={openTab} options={[{ value: 'accounts', label: 'Accounts' }, { value: 'money', label: 'Money' }]} />
  const failed = store.error && <ErrorBox title="That did not work" detail={store.error} />
  if (tab === 'money') return <div className="space-y-3 p-4">{tabs}{failed}<MoneyTab store={store} accounts={list} /></div>
  if (!list.length) return (
    <div className="space-y-3 p-5">
      {tabs}
      {failed}
      <p className="text-base text-neutral-100">Type in a real prop account to see how far it is from the loss floor and its chance to pass from here.</p>
      {covers}
      <AccountForm key={JSON.stringify(prefill)} prefill={prefill} saving={store.saving} onSave={(a) => void add(a)} />
    </div>
  )
  return (
    <div className="space-y-3 p-4">
      {tabs}
      {failed}
      <div className="flex flex-wrap items-stretch gap-2" role="group" aria-label="Your accounts">
        {all.map((x) => {
          const on = x === now && mode !== 'add', [word, tone] = x.a.stage === 'funded' ? fundedWords(x, aheadOf(x.a.id)) : cardWords(x, resultOf(x.a.id)), at = balanceMoney(x.plan)
          return (
            <button key={x.a.id} type="button" aria-pressed={on} onClick={() => pick(x.a.id)} className={'w-64 min-w-0 rounded-md border px-3 py-1.5 text-left transition-colors ' + (on ? 'border-neutral-400 bg-neutral-800' : 'border-neutral-800 hover:border-neutral-600')}>
              <span className="block truncate font-semibold text-neutral-50">{x.a.name}</span>
              <span className={'block truncate font-medium ' + (tone || 'text-neutral-100')}>{word}</span>
              <span className="block truncate text-xs text-neutral-400">{x.plan?.name ?? 'plan not known'}</span>
              <span className="block truncate text-xs text-neutral-300">{x.funded ? `funded, ${money(x.plan)(x.funded.f.balance)}, ${money(x.plan)(x.funded.st.b - x.funded.st.floor)} room` : <>{x.plan && noSize(x.plan) ? 'profit ' : ''}{at(x.a.balance)}{x.t && `, ${money(x.plan)(x.t.room)} room`}</>}</span>
            </button>
          )
        })}
        <button type="button" aria-pressed={mode === 'add'} onClick={() => show(mode === 'add' ? '' : 'add')} className="rounded-md border border-dashed border-neutral-700 px-3 text-sm text-neutral-300 hover:border-neutral-400 hover:text-neutral-50">Add account</button>
      </div>

      {mode === 'add' ? (
        <section className="surface space-y-3 rounded-md border border-neutral-800 px-5 py-4">
          {covers}
          <AccountForm key={JSON.stringify(prefill)} prefill={prefill} saving={store.saving} onSave={(a) => void add(a)} onCancel={() => show('')} />
        </section>
      ) : <Account key={JSON.stringify([now.a.id, now.a.plan, now.a.s, now.a.stage])} x={now} result={resultOf(now.a.id)} ahead={aheadOf(now.a.id)} store={store} mode={mode} setMode={show} onYears={(id) => { years[now.a.id] = id; redraw((n) => n + 1) }} />}
    </div>
  )
}

type Row = { a: MyAccount; plan?: Plan; info?: StrategyInfo; st: Standing | null; set: Settings | null; period?: Period; sizeOk: boolean; t: TodayRules | null; job: Job<Chances>; funded: FundedOf | null; fundedJob: Job<FundedChances> }
type FundedOf = { full: Plan; r: NonNullable<ReturnType<typeof fundedRules>>; f: Funded; st: Stand }

/** null: this plan has no funded account that can be followed. */
function fundedOf(a: MyAccount, plan: Plan): FundedOf | null {
  const full = fundedPlan(plan).plan
  const r = full && fundedRules(planFor(full, { keep: a.keep, deal: '0' }), a.pay, a.fee)
  if (!r) return null
  const f = wholeFunded(a.funded, full.cap)
  return { full, r, f, st: standFunded(f, r, full, today()) }
}

function fundedWords({ plan, info, sizeOk, funded }: Row, r: FundedChances | Error | undefined): [string, string?] {
  if (!plan) return ['choose a plan', 'text-red-300']
  if (!funded) return ['no funded rules', 'text-red-300']
  if (funded.st.over === 'lost') return ['lost', 'text-red-300']
  if (funded.st.over === 'done') return ['finished', 'text-emerald-300']
  if (funded.st.wrong.length) return ['check the figures', 'text-red-300']
  if (!info) return ['strategy not known']
  if (!sizeOk) return ['size not on this plan']
  if (!r) return ['working out…']
  if (r instanceof Error || r.few) return ['no chance to show']
  return [`${pc(r.from.paid)} another payout${Number.isFinite(r.from.days) ? `, ${wholeDays(r.from.days)} ${wholeDays(r.from.days) === '1' ? 'day' : 'days'}` : ''}`]
}
type Store = ReturnType<typeof useAccountsStore>
type Mode = '' | 'add' | 'edit' | 'delete'

/** The money is made and only days are missing: a chance to pass would say nothing. */
const reached = (t: TodayRules | null) => !!t && t.left <= 0 && t.minDaysLeft > 0

/** A card's one line: the chance with the days, or what the account's state is. */
function cardWords({ plan, info, st, t, sizeOk }: Row, r: Chances | Error | undefined): [string, string?] {
  if (!plan) return ['choose a plan', 'text-red-300']
  if (st?.over === 'lost') return ['lost', 'text-red-300']
  if (st?.over === 'passed') return ['passed', 'text-emerald-300']
  if (st?.next) return [`round ${st.round} passed`, 'text-emerald-300']
  if (st?.wrong.length) return ['check the figures', 'text-red-300']
  if (!info) return ['strategy not known']
  if (!sizeOk) return ['size not on this plan']
  if (reached(t)) return [`target reached, ${t!.minDaysLeft} more ${t!.minDaysLeft === 1 ? 'day' : 'days'}`]
  if (!r) return ['working out…']
  if (r instanceof Error || r.few) return ['no chance to show']
  const to = plan.inst ? 'to earn back' : plan.instant ? 'to cover' : 'to pass', d = r.from.days
  return [`${pc(r.from.pass)} ${to}, ${Number.isFinite(d) ? `${wholeDays(d)} ${wholeDays(d) === '1' ? 'day' : 'days'}` : 'no days'}`]
}

const panel = 'surface rounded-md border border-neutral-800 px-5 py-4'

function Account({ x, result, ahead, store, mode, setMode, onYears }: { x: Row; result: Chances | Error | undefined; ahead: FundedChances | Error | undefined; store: Store; mode: Mode; setMode: (m: Mode) => void; onYears: (id: string) => void }) {
  const { a, plan, info, st, set, t, period, sizeOk } = x, $ = money(plan), at = balanceMoney(plan), { catalog } = useApp()
  // A size looked at and not saved.
  const [preview, setPreview] = useState<string | null>(null), [opened, setOpened] = useState<boolean | null>(null), [note, setNote] = useState('')
  const sz = preview && preview !== a.sz ? preview : a.sz, looking = sz !== a.sz
  const shownSet = set && { ...set, sz }, live = !!t && sizeOk && !reached(t)
  const periods = info ? separatePeriods(info) : []
  const own = useJobs(live && looking ? [chances(shownSet!, plan!, st!)] : [])[0]
  const mine = looking ? own : result
  // The answer first: the rest waits for it.
  const ready = live && !!mine && !(mine instanceof Error)
  const byPeriod = useJobs(ready ? periods.map((p) => chances({ ...shownSet!, per: p.id }, plan!, st!)) : [])
  const sizes = info && plan && period ? quickSizes(info, plan, period, a.sz) : []
  const bySize = useJobs(ready && periods.every((_, i) => byPeriod[i]) ? sizes.map((z) => chances({ ...set!, sz: z }, plan!, st!)) : [])
  // The last answer stays, dimmed, while the next one is worked out.
  const [last, setLast] = useState<Chances>()
  const got = mine instanceof Error ? undefined : mine
  if (got && got !== last) setLast(got)
  const chance = got ?? (mine ? undefined : last)

  /** Written only when the account on disk is still the one this page is showing. */
  const replace = async (n: MyAccount, said = 'Saved') => {
    setNote('')
    const ok = await store.save((l) => {
      const cur = l.find((y) => y.id === a.id)
      if (!cur) throw new Error('This account was deleted in another tab.')
      if (JSON.stringify(whole(cur)) !== JSON.stringify(a)) throw new Error('This account was changed in another tab. It is shown as it is now; look and save again.')
      return l.map((y) => (y.id === n.id ? n : y))
    })
    if (ok) { setNote(said); setOpened(null); setPreview(null) }
    return ok
  }
  const remove = () => void store.save((l) => removeAccount(l, a, catalog.firms.find((p) => p.id === a.plan)?.firm ?? 'Plan not known') as MyAccount[]).then((ok) => ok && setMode(''))
  const confirm = (
    <span className="flex items-center gap-2 text-sm"><span className="text-neutral-200">Delete for good?</span>
      <button type="button" className={BUTTON + ' !border-red-900 !text-red-300'} disabled={store.saving} onClick={remove}>Delete</button>
      <button type="button" autoFocus className={BUTTON} onClick={() => setMode('')}>Keep</button></span>
  )

  if (a.stage === 'funded') {
    if (!plan || !x.funded) return (
      <section className={panel + ' space-y-2 text-sm text-neutral-300'}>
        <p className="text-neutral-100">{plan ? fundedPlan(plan).why : 'The plan of this account is no longer here.'}</p>
        <div className="flex flex-wrap gap-3">{mode === 'delete' ? confirm : <button type="button" className={BUTTON} onClick={() => setMode('delete')}>Delete this account</button>}<button type="button" className={LINK} onClick={() => setMode('edit')}>Choose another plan</button></div>
        {mode === 'edit' && <AccountForm key={JSON.stringify(a)} account={a} saving={store.saving} onSave={(n) => void replace(n).then((ok) => ok && setMode(''))} onCancel={() => setMode('')} />}
      </section>
    )
    return <FundedView a={a} plan={x.funded.full} info={info} r={x.funded.r} f={x.funded.f} st={x.funded.st} own={Number(set?.stop ?? a.stop) || 0} sizeOk={!info || sizeOk} result={ahead} period={period} onYears={onYears}
      saving={store.saving} note={note} confirm={confirm} deleting={mode === 'delete'} editing={mode === 'edit'} setMode={setMode} replace={replace} />
  }
  const over = st?.over, done = !!over
  // What comes after a passed evaluation, or once a plan funded at once pays out.
  const full = plan && fundedPlan(plan), rules = full?.plan && fundedRules(full.plan, a.pay, a.fee)
  const next = full && (rules ? (
    <div className="flex flex-wrap items-center gap-3 text-sm text-neutral-300">
      <button type="button" className={over ? PRIMARY : BUTTON} disabled={store.saving} onClick={() => void replace(startFunded(a, plan, rules), 'Now followed as a funded account')}>{plan.instant ? 'Follow payouts' : 'Now funded'}</button>
      <span>{plan.instant ? 'Follow this account to its payouts. What you typed in stays.' : `Starts a funded account at ${$(emptyFunded(plan.cap).balance)}. What you typed in stays.`}</span>
    </div>
  ) : <p className="text-sm text-neutral-300">{full.why}</p>)
  const open = opened ?? (!done && !upToDate(a, today()))
  const back = undo(a), latest = a.seen ?? a.last
  const undoButton = back && <button type="button" className={BUTTON} disabled={store.saving} onClick={() => void replace(back, 'Entry undone')}>Undo the entry of {day(latest!)}</button>
  const banned = plan && info ? (plan.flat ? info.facts.prop : info.facts.noClock) : []
  const size = (z: string) => sizeName(z, info!.inst.micro, info!.inst.code)
  const words = [plan?.name ?? 'plan not known', info?.name ?? 'strategy not known', info && size(a.sz),
    set && set.stop !== '0' && `own daily limit ${usd(Number(set.stop))}`, set?.cut === '1' && `winners cut at ${cutText(cutFor(plan!, info!).levels)}`, a.keep === '1' && plan?.kept && 'tiny trades in quiet weeks',
    set?.pay === 'c' && 'consistency payouts', set?.fee === 'n' && 'no activation fee', (plan?.rounds ?? 1) > 1 && `round ${a.round} of ${plan!.rounds}`].filter(Boolean)
  const points = (): Point[] => {
    const log: Point[] = roundLog(a).map((p) => ({ d: p.d, balance: p.balance, floor: p.floor })), end = log.at(-1)
    if (!end || end.balance !== a.balance) log.push({ d: latest ?? today(), balance: a.balance, floor: a.floor })
    // A later round began at the plan's first balance.
    if (a.round > 1 && log[0].balance !== plan!.cap) log.unshift({ d: null, balance: plan!.cap, floor: null })
    return log
  }
  const others = info && ready ? otherYears(info, periods, periods.map((_, i) => byPeriod[i]), period!.id) : ''
  const starts: Start[] = t && chance && !chance.few ? chance.from.starts : NONE
  return (
    <>
      {looking && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-md border border-dashed border-neutral-300 px-5 py-2 text-sm text-neutral-100">
          <span className="mr-auto">Preview of {size(sz)}. Your account is saved at {size(a.sz)}; nothing has changed.</span>
          <button type="button" className={BUTTON} onClick={() => setPreview(null)}>Back to {size(a.sz)}</button>
          <button type="button" className={PRIMARY} disabled={store.saving} onClick={() => void replace({ ...a, sz }, `Saved ${size(sz)}`)}>Save {size(sz)} for this account</button>
        </div>
      )}

      {over === 'lost' ? (
        <section aria-label="Where the account stands" className={panel + ' space-y-2 text-sm text-neutral-300'}>
          <p className="text-2xl font-medium text-red-300">This account is lost.</p>
          <p>{noSize(plan!) ? 'Profit' : 'Balance'} {at(a.balance)}, floor {at(plan!.cap + st!.floor)}. {st!.profit - st!.floor <= plan!.cap * 1e-9 ? 'The balance has reached the floor.' : 'The time of this round ran out.'}</p>
          <div className="flex flex-wrap items-center gap-3">
            {mode === 'delete' ? confirm : <button type="button" className={BUTTON} onClick={() => setMode('delete')}>Delete this account</button>}
            <button type="button" className={LINK} aria-expanded={open} onClick={() => setOpened(!open)}>A figure was typed wrong</button>
          </div>
        </section>
      ) : over === 'passed' ? (
        <section aria-label="Where the account stands" className={panel + ' space-y-2 text-sm text-neutral-300'}>
          <p className="text-2xl font-medium text-emerald-300">This account is passed, with {$(st!.profit)} of profit.</p>
          <p>There is no further round on this plan. <button type="button" className={LINK} aria-expanded={open} onClick={() => setOpened(!open)}>A figure was typed wrong</button></p>
          {next}
        </section>
      ) : st?.next ? (
        <section aria-label="Where the account stands" className={panel + ' space-y-2 text-sm text-neutral-300'}>
          <p className="text-2xl font-medium text-emerald-300">Round {st.round} of {plan!.rounds} is passed, with {$(st.profit)} of profit.</p>
          <p>Start round {st.next} when the firm has opened it. It begins at {noSize(plan!) ? 'a profit of $0' : at(plan!.cap)}; the entries of round {st.round} are kept.</p>
          <button type="button" className={PRIMARY} disabled={store.saving} onClick={() => void replace(newRound(a, plan!, st.next!), `Round ${st.next} started`)}>Start round {st.next}</button>
        </section>
      ) : st?.wrong.length ? <ErrorBox title="Check the account" detail={st.wrong.join('\n')} />
        : t && sizeOk && (
          <Answer plan={plan!} st={st!} t={t} chances={chance} stale={!got} banned={banned.length > 0} base={plan!.cap} $={$} at={at} size={size(sz)} others={others}
            years={<label className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="whitespace-nowrap">Tested on</span><select aria-label="Years this is tested on" className={INPUT + ' !w-auto max-w-full min-w-0'} value={period!.id} onChange={(e) => onYears(e.target.value)}>{info!.periods.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>} />
        )}
      {mine instanceof Error && <ErrorBox title="The chance could not be worked out" detail={mine.message} />}

      {(!!info?.facts.held || info?.facts.hasMae === false || !!banned.length || (info && plan && !sizeOk) || !plan || !info) && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-sm text-neutral-200">
          {banned.length > 0 && <li className="text-red-300">Not usable on {plan!.name}: {banned.join('; ')}. The figures are only what would happen if it were allowed.</li>}
          {!!info?.facts.held && <li>Holds overnight</li>}
          {info?.facts.hasMae === false && <li>The worst open loss is not in the log, so the chances are too high.</li>}
          {info && plan && !sizeOk && <li className="text-red-300">This size does not exist on this plan. Choose another under &quot;Rename or change&quot;.</li>}
          {(!plan || !info) && <li className="text-red-300">The {!plan ? 'plan' : 'strategy'} of this account is no longer here. Choose another under &quot;Rename or change&quot;.</li>}
        </ul>
      )}

      {plan?.instant && !over && next}

      {plan && (open || !done) && (
        <section className={panel + ' !py-3'}>
          {open ? <UpdateToday key={JSON.stringify(a)} account={a} plan={plan} saving={store.saving} onSave={(n) => void replace(n)} onClose={upToDate(a, today()) || done ? () => setOpened(false) : undefined} undo={undoButton} />
            : (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-neutral-300">
                <span className="mr-auto">{latest ? <>The entry for {day(latest)} is in: {noSize(plan) ? 'profit ' : ''}<span className="text-neutral-100">{at(a.balance)}</span></> : 'Nothing typed in since the account was added'}</span>
                <span role="status" className="text-xs">{note}</span>
                {undoButton}
                <button type="button" className={BUTTON} aria-expanded="false" onClick={() => { setNote(''); setOpened(true) }}>Update today</button>
              </div>
            )}
        </section>
      )}

      <section className={panel + ' space-y-3 !py-3'}>
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 className="text-base font-semibold text-neutral-50">{a.name}</h2>
          <p className="min-w-0 flex-1 basis-80 text-sm text-neutral-300">{words.join(', ')}</p>
          {mode === 'delete' && over !== 'lost' ? confirm : (
            <span className="flex gap-3 text-sm text-neutral-300"><button type="button" className={LINK} aria-expanded={mode === 'edit'} onClick={() => setMode(mode === 'edit' ? '' : 'edit')}>Rename or change</button>{over !== 'lost' && <button type="button" className={LINK} onClick={() => setMode('delete')}>Delete</button>}</span>
          )}
        </div>
        {mode === 'edit' && <AccountForm key={JSON.stringify(a)} account={a} saving={store.saving} onSave={(n) => void replace(n).then((ok) => ok && setMode(''))} onCancel={() => setMode('')} />}
      </section>

      {!!st?.assumed.length && !st.wrong.length && <div className="text-sm text-neutral-300"><p className="text-neutral-400">Had to be assumed</p><ul className="max-w-[110ch] space-y-0.5">{st.assumed.map((l) => <li key={l}>{l}</li>)}</ul></div>}

      {plan && st && !st.wrong.length && (starts.length > 0 || points().length > 1) && <section aria-label="Balance" className={panel}>
        <ChartTitle legend={<><Key color="var(--color-neutral-100)">your {noSize(plan) ? 'profit' : 'balance'}</Key>{starts.length > 0 && <><Key color="var(--color-neutral-300)">middle run</Key><Key color="var(--color-neutral-600)">8 of 10 runs</Key></>}</>}>
          {starts.length ? `Your ${noSize(plan) ? 'profit' : 'balance'}, then what came next from every start day` : `Your ${noSize(plan) ? 'profit' : 'balance'}`}
        </ChartTitle>
        <div className={'h-[22rem] transition-opacity ' + (!got && starts.length ? 'opacity-50' : '')}>
          <MyGraph log={points()} starts={starts} base={plan.cap} floor={plan.cap + st.floor} target={plan.cap + (t ? t.need : plan.goal)} good={plan.inst ? 'Earned back' : plan.instant ? 'Covered the price' : 'Passed'} at={(v) => at(v)!} rounds={(plan.rounds ?? 1) > 1} />
        </div>
      </section>}

      {live && <Sizes list={sizes} results={sizes.map((_, i) => bySize[i])} saved={a.sz} shown={sz} info={info!} onPick={(z) => { setNote(''); setPreview(z) }} />}
      {live && <Periods periods={periods} results={periods.map((_, i) => byPeriod[i])} current={period!.id} />}
    </>
  )
}
const NONE: Start[] = []
