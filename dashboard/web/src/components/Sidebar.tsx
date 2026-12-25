// The settings every page follows, and the pages.
import { useEffect, useRef, useState } from 'react'
import { AccountPicker } from './AccountPicker'
import { cutFor, cutText, hasIdle, hasNews, hasSale, nearest, sizeName, versionsOf, usd, useApp, wholeDays, type Period, type Plan, type Settings, type StrategyInfo } from '../app'
import { useGet } from '../api'
import { useCalc } from '../calc'
import { useEvaluations } from '../hooks'
import { saveRun } from '../runs'
import { StrategyOptions } from '../all-parts'
import { NAV } from '../nav'
import { endingLimit, firmLimit, ownLimits } from '../own-limit'
import { PICTURES } from '../pictures'
import { Segmented } from './ui'

/** The quick picks of this period with their pass chance. */
/** The quick picks of the period, scaled to the account: at most six around the chosen one. Only Vest trades less than a whole micro. */
export function quickSizes(info: StrategyInfo, plan: Plan, period: Period, sz: string): string[] {
  const S = sizesFor(info, sizeRule(plan, 'prop')), all = [...S.micros, ...S.full, ...S.risk]
  const scaled = (period.sizes ?? [1, 2, 3, 4, 6, 8]).slice(0, 6).map((v) => String(plan.inst ? Number((v * plan.k).toFixed(6)) : Math.max(1, Math.round(v * plan.k))))
  // By real size: without room the one farthest from the chosen size goes. A risk size is compared with other risk sizes.
  const big = (z: string) => (z[0] === 'N' ? 10 * Number(z.slice(1)) : Number(z.replace('R', '')))
  // A small plan can round them all to the same few: the next sizes fill the row.
  return [...new Set([...(sz[0] === 'R' ? S.risk : new Set(scaled).size < 6 && !plan.inst ? [...scaled, ...S.micros.slice(0, 6)] : scaled), sz])].filter((z) => all.includes(z))
    .sort((a, b) => Math.abs(Math.log(big(a) / big(sz))) - Math.abs(Math.log(big(b) / big(sz)))).slice(0, 6).sort((a, b) => big(a) - big(b))
}
const RISK = [50, 100, 150, 200, 250, 300, 400, 500, 750, 1000]
const r6 = (v: number) => Number(v.toFixed(6))
/** What limits the size: the prop plan, or 50 micros and 5 full contracts on the normal account. */
export const sizeRule = (plan: Plan, acc: Settings['acc']): Pick<Plan, 'k' | 'mnq' | 'nq' | 'inst'> => (acc === 'live' ? { k: 1, mnq: 50, nq: 5 } : plan)
export function sizesFor(info: StrategyInfo, plan: { k: number; mnq: number; nq: number; inst?: number }) {
  // Only Vest has sizes smaller than one micro.
  const step = plan.inst ? plan.k : 1
  return {
    micros: info.inst.micro ? Array.from({ length: Math.round(plan.mnq / step) }, (_, i) => String(r6((i + 1) * step))) : [],
    full: Array.from({ length: plan.nq }, (_, i) => `N${i + 1}`),
    risk: info.facts.hasStop ? RISK.map((v) => `R${r6(v * plan.k)}`) : [],
  }
}

/** One setting: its name on the left, the chosen value on the right. The whole line opens the list. short: what the closed line shows instead of the list's own words. */
function Choose(props: { label: string; value: string; onChange: (v: string) => void; title?: string; off?: boolean; short?: string; children: React.ReactNode }) {
  const select = (look: string) => <select aria-label={props.label} value={props.value} disabled={props.off} onChange={(e) => props.onChange(e.target.value)} className={look}>{props.children}</select>
  return (
    <label title={props.title} className="flex h-7 items-center gap-2 rounded-md pl-2 text-neutral-400 transition-colors hover:bg-neutral-800 [@media(max-height:780px)]:h-6">
      <span className="shrink-0">{props.label}</span>
      {props.short === undefined ? select('h-full min-w-0 flex-1 rounded-md bg-transparent text-right text-neutral-100 [text-align-last:right] disabled:text-neutral-400') : (
        <span className="relative flex h-full min-w-0 flex-1 items-center justify-end gap-1.5 rounded-md pr-1 text-neutral-100 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-neutral-300">
          <span className="truncate" aria-hidden="true">{props.short}</span>
          <svg width="9" height="6" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" className="shrink-0"><path d="m1 1 3.5 4L8 1" /></svg>
          {select('absolute inset-0 h-full w-full opacity-0')}
        </span>
      )}
    </label>
  )
}
/** A period's name cut down for the closed line. */
const shortPeriod = (name: string) => name.replace('January', 'Jan').replace(/(\d{4})–(\d{2})(\d{2})/, '$1–$3').replace('partly estimated', 'est.').replace('same years as the other logs', 'shared years')
  .replace('not used for picking', 'not picked on').replace('used for picking', 'picked on').replace('all real years', 'real').replace('all years', 'all')
/** Under the size on every page: how often it passes and how long that usually takes. */
function DaysToPass() {
  const { plan, info } = useApp(), state = useEvaluations(), d = state.status === 'done' ? state.data : null
  const box = 'pr-2 pb-1 text-right text-xs text-neutral-400', banned = (plan.flat ? info.facts.prop : info.facts.noClock).length > 0
  const value = banned ? 'text-neutral-400' : 'text-neutral-100'
  if (!d) return <p className={box}>{state.status === 'error' ? 'too few trades fit this size' : 'days to pass…'}</p>
  const good = plan.inst || plan.instant ? 'earns its price back' : 'passes', s = d.sum
  return (
    <p className={box + ' transition-opacity ' + (state.busy ? 'opacity-50' : '')} title={`Median over every account that ${good}, started on each trading day of this period. Trading days are days with a trade.`}>
      {good} <span className={value}>{Math.round(s.pass * 100)}%</span>{Number.isFinite(s.days) && <> <span className="whitespace-nowrap">in <span className={value}>{wholeDays(s.days)} {wholeDays(s.days) === '1' ? 'day' : 'days'}</span></span><br /><span className="whitespace-nowrap">median,</span> <span className="whitespace-nowrap">{wholeDays(s.calendar)} on the calendar</span></>}
      {banned && <><br />only if it were allowed</>}
    </p>
  )
}
const LINK = 'rounded text-neutral-300 underline decoration-neutral-600 underline-offset-4 hover:text-neutral-50'

export function Sidebar(props: { base: Settings; onBase: (s: Settings) => void; onTheme: (t: 'dark' | 'light') => void; picture: string; onPicture: (p: string) => void }) {
  const app = useApp()
  const { info, plan, period, set, change, page, go } = app
  const [note, setNote] = useState('')
  const [more, setMore] = useState(() => localStorage.getItem('sim-more') === '1'), nav = useRef<HTMLElement>(null)
  // The chosen page stays in view, also when the list gets shorter.
  useEffect(() => {
    const list = nav.current!, show = () => list.querySelector('[aria-current=page]')?.scrollIntoView({ block: 'nearest' })
    const o = new ResizeObserver(show)
    o.observe(list)
    show()
    return () => o.disconnect()
  }, [page])
  const pf = useGet<Record<string, number | null>>('/api/pf')
  const factor = (id: string) => (pf.status === 'done' && pf.data[id] != null ? pf.data[id]!.toFixed(2) : '')
  const live = set.acc === 'live', S = sizesFor(info, sizeRule(plan, set.acc))
  // On the $100,000 account a percent risk decides the size.
  const byRisk = live && set.risk !== '0', isRisk = set.sz[0] === 'R' && !byRisk
  // daysOf first: it sets the contract limits of a researched plan, which qty then uses.
  const share = useCalc<number>(isRisk ? `(()=>{${live ? '' : 'daysOf(s);'}const T=TR.filter(t=>inPer(t.d,s.per));return T.filter(t=>qty(t,s.sz,+s.slip,${live ? 'Infinity' : 'PLAN.mnq'})).length/T.length})()` : null)
  const versions = versionsOf(app.catalog.firms, plan), cut = cutFor(plan, info)
  // A smart setting can lie between two steps; it is then listed too.
  const steps = ownLimits(plan, info), own = Number(set.stop), limits = own && !steps.includes(own) ? [...steps, own].sort((a, b) => a - b) : steps, firm = firmLimit(plan, set.pay, set.fee), ending = endingLimit(plan, set.pay, set.fee)
  const changed = JSON.stringify(set) !== JSON.stringify(props.base)
  const pick = (k: keyof Settings) => (v: string) => change({ [k]: v })
  // Everything behind "More settings" that is not as usual is named on the closed line, so nothing that changes a result is hidden.
  const ticks = (k: number) => `${k + info.cost.ticks} tick${k + info.cost.ticks === 1 ? '' : 's'}`
  // Stage plan sets strategy, size and daily stop per stage itself; the switches of the account count there too.
  const stages = !live && page === 'stages', prop = !live && !stages, standard = !live && plan.opts ? nearest(versions).opts! : {}
  const differs = [
    ...(!live && plan.opts ? Object.entries(plan.opts).filter(([k, v]) => v !== standard[k]).map(([k, v]) => `${k.toLowerCase()} ${v}`) : []),
    set.slip !== '0' && ticks(Number(set.slip)),
    set.risk !== '0' && `${set.risk}% risk on $100k`,
    prop && set.cut === '1' && !cut.why && 'winners cut',
    !live && set.keep === '1' && (plan.kept || hasIdle(plan)) && 'tiny trades',
    !live && set.news === '0' && hasNews(plan) && 'news ignored',
    !live && set.deal === '1' && hasSale(plan) && 'sale prices',
  ].filter(Boolean).join(', ')
  const toggle = () => { localStorage.setItem('sim-more', more ? '0' : '1'); setMore(!more) }
  const save = async () => {
    setNote('Saving…')
    try {
      await saveRun(app)
      props.onBase(set)
      setNote('Saved')
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e))
    }
  }
  return (
    <aside className="relative z-20 flex w-60 shrink-0 flex-col border-r border-neutral-800 text-sm xl:w-64" style={{ background: 'var(--rail)' }}>
      <div className="p-2.5 pb-1">
        <AccountPicker />
        <div className="relative mt-2 rounded-md border border-neutral-700 bg-neutral-900 px-2.5 py-1.5 transition-colors focus-within:border-neutral-400 hover:border-neutral-600">
          <p className="truncate pr-5 text-base font-semibold text-neutral-50" title={info.name}>{info.name}</p>
          <p className="text-xs text-neutral-400" title="Over every real trade in the log">Profit factor, all years <span className="text-neutral-100">{factor(info.id) || '…'}</span></p>
          {/* The list lies over the name, so the closed box can show both lines. */}
          <select aria-label="Strategy" className="absolute inset-0 h-full w-full rounded-md bg-transparent text-transparent" value={set.s} onChange={(e) => change({ s: e.target.value })}>
            <StrategyOptions />
          </select>
        </div>
      </div>
      <div className="shrink-0 px-2.5">
        {!stages && <Choose label="Period" value={set.per} onChange={pick('per')} title={period.name} short={shortPeriod(period.name)}>
          {info.periods.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Choose>}
        {stages ? <p className="py-1 pr-2 pl-2 text-xs text-neutral-400">Years, strategy, size and daily stop are set on the page.</p> : <Choose label="Size" value={byRisk ? '' : set.sz} off={byRisk} title={byRisk ? 'The percent risk in More settings decides the size of every trade' : undefined} onChange={pick('sz')}>
          {byRisk && <option value="">set by risk</option>}
          {S.micros.length > 0 && <optgroup label={info.inst.micro}>{S.micros.map((z) => <option key={z} value={z}>{sizeName(z, info.inst.micro)}</option>)}</optgroup>}
          {S.full.length > 0 && <optgroup label={info.inst.code}>{S.full.map((z) => <option key={z} value={z}>{sizeName(z, '', info.inst.code)}</option>)}</optgroup>}
          {S.risk.length > 0 && <optgroup label="Risk per trade">{S.risk.map((z) => <option key={z} value={z}>{sizeName(z)}</option>)}</optgroup>}
        </Choose>}
        {!stages && isRisk && share.status === 'done' && share.data < 1 && <p className="pr-2 pb-1 text-right text-xs text-neutral-400">takes {Math.round(share.data * 100)}% of the trades</p>}
        {prop && <DaysToPass />}
        {prop && <Choose label="Own daily limit" value={set.stop} onChange={pick('stop')} title={`A limit you set yourself on the prop account, on top of the firm's: once a day has lost this much, the open trade is closed and no more trades are taken that day.${firm ? ` The firm's own ${usd(firm)} counts first, so a larger one changes nothing.` : ''}`}>
          <option value="0">none</option>
          {limits.map((v) => <option key={v} value={v}>{usd(v)}{firm && v >= firm ? `, firm's is ${usd(firm)}` : ''}</option>)}
        </Choose>}
        {prop && ending && <p className="pr-2 pb-1 text-right text-xs text-neutral-400">{own && own < ending ? `the firm's ${usd(ending)} ends the account` : <span className="text-neutral-100">losing {usd(ending)} in a day ends the account</span>}</p>}
        {prop && ending && isRisk && Number(set.sz.slice(1)) > Math.min(own || ending, ending) && <p className="pr-2 pb-1 text-right text-xs text-red-300">one trade risks more than {own && own < ending ? 'your daily limit' : 'that'}</p>}
        <button type="button" aria-expanded={more} onClick={toggle} className="flex w-full items-start gap-2 rounded-md py-1 pl-2 text-left text-neutral-300 transition-colors hover:bg-neutral-800 hover:text-neutral-50">
          <svg width="6" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" className={'mt-[5px] shrink-0 ' + (more ? 'rotate-90' : '')}><path d="m1 1 4 4-4 4" /></svg>
          <span>More settings{!more && differs && <span className="text-neutral-100">: {differs}</span>}</span>
        </button>
      </div>
      {more && <div className="min-h-0 shrink overflow-y-auto px-2.5">
        {!live && plan.opts && Object.entries(plan.opts).map(([k, v]) => {
          const all = [...new Set(versions.map((p) => p.opts![k]))]
          return all.length > 1 && <Choose key={k} label={k} value={v} onChange={(x) => change({ plan: nearest(versions, { ...plan.opts, [k]: x }, k).id })} title={`An option of ${plan.firm}'s checkout. It changes the price and the rules`}>
            {all.map((x) => <option key={x} value={x}>{x}</option>)}
          </Choose>
        })}
        <Choose label="Slippage" value={set.slip} onChange={pick('slip')} title="Per side, already inside every result">
          {[0, 1, 2].map((k) => <option key={k} value={k}>{ticks(k)} a side</option>)}
        </Choose>
        <Choose label={live ? 'Risk a trade' : 'Risk on $100k'} value={set.risk} onChange={pick('risk')} title="For the $100,000 account: the same size every trade, or a percent of the balance">
          <option value="0">Fixed size</option>
          {info.facts.hasStop && ['0.25', '0.5', '1', '1.5', '2', '3'].map((v) => <option key={v} value={v}>{v}%</option>)}
        </Choose>
        {prop && <Choose label="Cut winners" value={cut.why ? '0' : set.cut} off={!!cut.why} onChange={pick('cut')} title="For evaluations with a consistency rule. Once a day has made as much as the rule allows, the open trade is closed there with a limit order and no more trades are taken that day. Funded accounts, payouts after passing and the $100,000 account stay as they are">
          {cut.why ? <option value="0">{cut.why}</option> : <><option value="0">off</option><option value="1">at {cutText(cut.levels)} a day</option></>}
        </Choose>}
        {!live && (plan.kept || hasIdle(plan)) && <Choose label="Quiet weeks" value={set.keep} onChange={pick('keep')} title="Firms close accounts that do not trade for too long. One tiny trade by hand in time keeps them open; its result is not counted">
          <option value="0">account closes</option><option value="1">one tiny trade</option>
        </Choose>}
        {!live && hasNews(plan) && <Choose label="Big news" value={set.news} onChange={pick('news')} title="Followed: no new trade in the minutes the firm forbids, and open trades are closed just before when it wants no position. Topstep only limits the size of new trades">
          <option value="1">rules followed</option><option value="0">ignored</option>
        </Choose>}
        {!live && hasSale(plan) && <Choose label="Prices" value={set.deal} onChange={pick('deal')} title="The sale prices are from December 24, 2026. Known for Lucid and Take Profit Trader. A sale can end any day, so list prices are the safer choice">
          <option value="0">list</option><option value="1">that day's sale</option>
        </Choose>}
        {PICTURES.length > 0 && <Choose label="Picture" value={props.picture} onChange={props.onPicture} title="Shown in grey behind the page">
          <option value="">none</option>
          {PICTURES.map((p) => <option key={p[0]} value={p[0]}>{p[1]}</option>)}
        </Choose>}
      </div>}
      <div className="flex h-7 shrink-0 items-center gap-4 px-4.5 text-xs">
        <button type="button" className={LINK} onClick={save}>Save run</button>
        {changed && <button type="button" className={LINK} onClick={() => { change(props.base); setNote('') }}>Undo changes</button>}
        <span role="status" className="truncate text-neutral-400" title={note}>{note}</span>
      </div>
      <nav ref={nav} aria-label="Pages" className="min-h-32 flex-1 overflow-y-auto border-t border-neutral-800 px-2.5 pt-1.5">
        {NAV.filter((g) => !live || g.title !== 'Prop account').map((g) => (
          <div key={g.title} className="mb-2.5 [@media(max-height:900px)]:mb-1.5">
            {g.title && <p className="px-2 pb-0.5 text-xs text-neutral-500">{g.title}</p>}
            {g.pages.map((p) => (
              <button key={p.id} type="button" aria-current={p.id === page ? 'page' : undefined} onClick={() => go(p.id)}
                className={'block w-full rounded-md px-2 py-1 text-left transition-colors [@media(max-height:900px)]:py-0.5 ' + (p.id === page ? 'bg-neutral-700 font-medium text-neutral-50' : 'text-neutral-300 hover:bg-neutral-800 hover:text-neutral-50')}>
                {p.name}
              </button>
            ))}
          </div>
        ))}
      </nav>
      <div className="flex shrink-0 items-center justify-between border-t border-neutral-800 py-1.5 pr-2.5 pl-4.5 text-neutral-400">Colours<Segmented label="Colours" value={app.theme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} onChange={props.onTheme} /></div>
    </aside>
  )
}
