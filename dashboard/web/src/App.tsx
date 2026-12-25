// The dashboard: settings and pages on the left, one page at a time on the right.
import { setPlans } from './calc'
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { useGet } from './api'
import { AppContext, planFor, useApp, type App as AppState, type Catalog, type Settings } from './app'
import { Sidebar, sizeRule, sizesFor } from './components/Sidebar'
import { AsyncNotice, ErrorBoundary } from './components/ui'
import { useSummary, type AheadRow } from './extra'
import { isProp, isRobust, NAV } from './nav'
import { PICTURES } from './pictures'
import { LAST_TEXT } from './last-day'
import { keepLimit, startLimit, switchLimit } from './own-limit'

const PAGES: Record<string, React.LazyExoticComponent<() => React.ReactNode>> = {
  overview: lazy(() => import('./pages/Overview')), chart: lazy(() => import('./pages/Chart')),
  performance: lazy(() => import('./pages/Performance')), statistics: lazy(() => import('./pages/Statistics')), trades: lazy(() => import('./pages/Trades')),
  filters: lazy(() => import('./pages/Filters')), markets: lazy(() => import('./pages/Markets')),
  'monte-carlo': lazy(() => import('./pages/MonteCarlo')), report: lazy(() => import('./pages/Report')),
  'my-accounts': lazy(() => import('./pages/MyAccounts')), best: lazy(() => import('./pages/Best')), finder: lazy(() => import('./pages/Finder')), evaluation: lazy(() => import('./pages/Evaluation')), 'pass-range': lazy(() => import('./pages/PassRange')), stress: lazy(() => import('./pages/StressTest')), accounts: lazy(() => import('./pages/Accounts')), payouts: lazy(() => import('./pages/Payouts')), sizes: lazy(() => import('./pages/Sizes')), stages: lazy(() => import('./pages/Stages')),
  scoreboard: lazy(() => import('./pages/robust/Scoreboard')), 'other-settings': lazy(() => import('./pages/robust/OtherSettings')), luck: lazy(() => import('./pages/robust/Luck')), noise: lazy(() => import('./pages/robust/Noise')), regimes: lazy(() => import('./pages/robust/Regimes')), 'walk-forward': lazy(() => import('./pages/robust/WalkForward')), 'random-entries': lazy(() => import('./pages/robust/RandomEntries')), 'sp-test': lazy(() => import('./pages/robust/SpTest')), 'look-ahead': lazy(() => import('./pages/robust/LookAhead')),
  today: lazy(() => import('./pages/Today')), compare: lazy(() => import('./pages/Compare')), forward: lazy(() => import('./pages/Forward')), runs: lazy(() => import('./pages/Runs')), rules: lazy(() => import('./pages/Rules')),
}
const KEYS = ['acc', 's', 'plan', 'per', 'sz', 'risk', 'slip', 'stop', 'pay', 'fee', 'keep', 'deal', 'news', 'cut'] as const

/** Turns any mix of old, linked and new settings into ones that exist for the strategy and the plan. chosen: the own daily limit was picked together with the plan. */
function valid(c: Catalog, v: Partial<Settings>, before?: Settings, chosen = false): Settings {
  const info = c.strategies.find((s) => s.id === v.s) ?? c.strategies[0], plan = c.firms.find((f) => f.id === v.plan) ?? c.firms[0]
  const oldInfo = c.strategies.find((s) => s.id === before?.s), oldPlan = c.firms.find((f) => f.id === before?.plan) ?? plan
  // The same period only stays when it means the same years for the new strategy.
  const name = oldInfo?.periods.find((p) => p.id === v.per)?.name
  const per = info.periods.find((p) => (oldInfo && oldInfo !== info ? p.name === name : p.id === v.per)) ?? info.periods.find((p) => p.id === info.start) ?? info.periods[0]
  const acc = v.acc === 'live' ? 'live' : 'prop', rule = sizeRule(plan, acc), oldRule = before ? sizeRule(oldPlan, before.acc) : rule
  const S = sizesFor(info, rule), all = [...S.micros, ...S.full, ...S.risk]
  let sz = v.sz && (!oldInfo || oldInfo === info || v.sz !== oldInfo.size) ? v.sz : info.size
  if (!all.includes(sz)) {
    // Another account: the same share of what it allows.
    const amount = sz[0] === 'N' ? 10 * Number(sz.slice(1)) : Number(sz.replace('R', '')), want = (amount / oldRule.k) * rule.k, list = sz[0] === 'R' && S.risk.length ? S.risk : S.micros.length ? S.micros : S.full
    const value = (z: string) => (z[0] === 'N' ? 10 * Number(z.slice(1)) : Number(z.replace('R', '')))
    sz = list.reduce((a, b) => (Math.abs(value(b) - want) < Math.abs(value(a) - want) ? b : a))
  }
  const pay = v.pay === 'c' ? 'c' : 's', fee = v.fee === 'n' ? 'n' : 's'
  const stop = v.stop === undefined ? startLimit(plan, info, pay, fee) : plan !== oldPlan && !chosen ? switchLimit(v.stop, plan, info, oldPlan, pay, fee) : keepLimit(v.stop, plan, info, chosen ? plan : oldPlan)
  return {
    acc, s: info.id, plan: plan.id, per: per.id, sz, stop,
    risk: info.facts.hasStop && ['0.25', '0.5', '1', '1.5', '2', '3'].includes(v.risk ?? '') ? v.risk! : '0',
    slip: ['0', '1', '2'].includes(v.slip ?? '') ? v.slip! : '0', pay, fee, keep: v.keep === '1' ? '1' : '0', deal: v.deal === '1' ? '1' : '0', news: v.news === '0' ? '0' : '1', cut: v.cut === '1' ? '1' : '0',
  }
}
function fromAddress(): { page: string; set: Partial<Settings> } {
  const [page, q] = location.hash.slice(1).split('?')
  const set = Object.fromEntries([...new URLSearchParams(q ?? '')].filter(([k]) => (KEYS as readonly string[]).includes(k)))
  const got: Partial<Settings> = Object.keys(set).length ? set : JSON.parse(localStorage.getItem('sim-settings') ?? '{}')
  // A prop page needs a prop account.
  return { page: page in PAGES ? page : 'overview', set: isProp(page) ? { ...got, acc: 'prop' } : got }
}

export default function App() {
  const catalog = useGet<Catalog>('/api/catalog')
  if (catalog.status === 'done') setPlans(catalog.data.firms)
  if (catalog.status !== 'done') return <div className="p-6 text-neutral-200"><AsyncNotice state={catalog} what="the strategies" errorTitle="The strategies could not be loaded" /></div>
  return <Loaded catalog={catalog.data} />
}
function Loaded({ catalog }: { catalog: Catalog }) {
  const [first] = useState(fromAddress)
  const [page, setPage] = useState(first.page), [set, setSet] = useState(() => valid(catalog, first.set)), [base, setBase] = useState(set)
  const [theme, setTheme] = useState<'dark' | 'light'>(() => (localStorage.getItem('sim-theme') === 'light' ? 'light' : 'dark'))
  const [picture, setPicture] = useState(() => localStorage.getItem('sim-picture') ?? ''), shown = PICTURES.find((p) => p[0] === picture)
  document.documentElement.dataset.theme = theme
  document.documentElement.toggleAttribute('data-picture', !!shown)
  useEffect(() => localStorage.setItem('sim-theme', theme), [theme])
  useEffect(() => localStorage.setItem('sim-picture', picture), [picture])
  useEffect(() => {
    const hash = `#${page}?${new URLSearchParams(set)}`
    if (location.hash !== hash) history[location.hash.startsWith(`#${page}?`) || !location.hash ? 'replaceState' : 'pushState'](0, '', hash)
    localStorage.setItem('sim-settings', JSON.stringify(set))
    document.title = `${NAV.flatMap((g) => g.pages).find((p) => p.id === page)!.name}, prop simulator`
  }, [page, set])
  useEffect(() => {
    const back = () => {
      const a = fromAddress()
      setPage(a.page)
      setSet(valid(catalog, a.set))
    }
    addEventListener('popstate', back)
    return () => removeEventListener('popstate', back)
  }, [catalog])
  const app = useMemo<AppState>(() => {
    const info = catalog.strategies.find((s) => s.id === set.s)!
    const change = (part: Partial<Settings>) => {
      setSet((old) => valid(catalog, { ...old, ...part }, old, 'stop' in part))
      if (part.acc === 'live' && isProp(page)) setPage('overview')
    }
    const go = (to: string) => {
      if (isProp(to)) setSet((old) => (old.acc === 'prop' ? old : valid(catalog, { ...old, acc: 'prop' }, old)))
      setPage(to)
    }
    return { catalog, info, plan: planFor(catalog.firms.find((f) => f.id === set.plan)!, set), period: info.periods.find((p) => p.id === set.per)!, set, page, go, theme, change }
  }, [catalog, set, page, theme])
  const Page = PAGES[page], name = NAV.flatMap((g) => g.pages).find((p) => p.id === page)!.name
  return (
    <AppContext value={app}>
      <div className="relative isolate flex h-screen bg-neutral-950 text-sm text-neutral-200">
        {shown && <img alt="" src={`/old/design/assets/bg/${shown[0]}.jpg`} style={{ objectPosition: shown[2] }} className={'pointer-events-none absolute inset-0 -z-10 h-full w-full object-cover grayscale ' + (theme === 'dark' ? 'opacity-25' : 'opacity-20')} />}
        <Sidebar base={base} onBase={setBase} onTheme={setTheme} picture={picture} onPicture={setPicture} />
        <main className="flex min-w-0 flex-1 flex-col overflow-y-auto">
          <Header name={name} />
          <ErrorBoundary key={page} title={name}>
            <Suspense fallback={<div className="p-5"><p className="text-neutral-400">Opening…</p></div>}><Page /></Suspense>
          </ErrorBoundary>
        </main>
      </div>
    </AppContext>
  )
}

/** The page's name, and everything about the strategy that must never be missed. */
function Header({ name }: { name: string }) {
  const { catalog, info, plan, period, set, page, go } = useApp(), ahead = useSummary<AheadRow>('ahead').got?.rows.some((r) => r.id === info.id && r.verdict === 'ahead'), always = isRobust(page), own = page === 'my-accounts' || page === 'best' || page === 'stages'
  const f = info.facts, n = (v: number) => v.toLocaleString('en-US'), broken = own || set.acc === 'live' ? [] : plan.flat ? f.prop : f.noClock
  // These pages are not about the strategy in the sidebar.
  const notes = own ? [] : [
    f.held ? `Holds overnight (${f.held === f.trades ? 'every trade' : `${n(f.held)} trades in the whole log`}${f.nights > 1 ? `, up to ${f.nights} nights` : ''})` : '',
    f.atNight ? `Trades before 09:30 (${n(f.atNight)} trades in the whole log)` : '',
    !always && page !== 'today' && /estimated/.test(period.name) ? 'This period is partly on estimated prices' : '',
  ].filter(Boolean)
  // A size by risk counts on the starting stop. Where the log shows bigger losses again and again, that must be said.
  const late = !own && (set.acc === 'live' ? set.risk !== '0' || set.sz[0] === 'R' : set.sz[0] === 'R') && f.beyond > 0.02
  return (
    <header className="flex min-h-13 shrink-0 flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-neutral-800 px-5 py-2 text-sm" style={{ background: 'var(--rail)' }}>
      <h1 className="text-lg font-semibold tracking-tight text-neutral-50">{name}</h1>
      <span className="text-neutral-400">{page === 'my-accounts' ? 'typed in by hand, kept on this computer' : page === 'best' || page === 'stages' ? `${plan.name}, all strategies` : page === 'today' ? 'all strategies' : <>{page === 'scoreboard' ? '' : `${info.name}, `}{always ? `all years, to ${LAST_TEXT}` : period.name}</>}</span>
      {ahead && !own && <button type="button" className="rounded border border-red-900 bg-red-950 px-2 text-red-300 underline underline-offset-4" onClick={() => go('look-ahead')}>Looks ahead: it used prices it could not have known</button>}
      {(own ? catalog.strategies.some((s) => s.example) : info.example) && <span className="rounded border border-neutral-400 px-2 font-medium text-neutral-50" title="Made-up trades on made-up prices. Not a real strategy and not real results: they only show how the pages look">Hypothetical placeholder{own ? 's' : ''}: made up, only for the visuals</span>}
      {notes.map((t) => <span key={t} className="rounded border border-neutral-600 px-2 text-neutral-200">{t}</span>)}
      {broken.length > 0 && <span className="rounded border border-red-900 bg-red-950 px-2 text-red-300">Not usable on {plan.name}: {broken.join('; ')}</span>}
      {late && <span className="rounded border border-red-900 bg-red-950 px-2 text-red-300" title="The size is worked out from the distance to the starting stop. This strategy often leaves later than its stop, or has the stop very close to the entry, so the size gets too big. A fixed number of contracts is safer here.">Risk per trade is not kept: {Math.round(f.beyond * 100)}% of trades lose more than planned</span>}
      <div id="page-actions" className="ml-auto flex flex-wrap items-center gap-3" />
    </header>
  )
}
