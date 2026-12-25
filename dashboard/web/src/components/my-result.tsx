// What the account stands at, and what usually came next from there: the answer, other sizes and other periods.
import { day, pc, sizeName, useApp, wholeDays, type Period, type Plan, type StrategyInfo } from '../app'
import { RULE, side } from '../holds'
import type { FromHere, Standing, TodayRules } from '../my-account'
import { COLORS } from '../theme'
import { judged, wording } from './my-data'

/** few: almost no trade fits the size, so there is no chance to work out. */
export type Chances = { few: true } | { few: false; from: FromHere; fresh: number; est: number }

const days = (v: number) => (Number.isFinite(v) ? `${wholeDays(v)} ${wholeDays(v) === '1' ? 'day' : 'days'}` : 'none did')
export function Head(props: { value: string; unit: string; faint?: boolean; children: React.ReactNode }) {
  return (
    <div className="min-w-0 px-5 py-4">
      <p className={'text-4xl leading-tight font-medium tracking-tight ' + (props.faint ? 'text-neutral-400' : 'text-neutral-50')}>{props.value}</p>
      <p className="text-base text-neutral-200">{props.unit}</p>
      <div className="mt-2 space-y-0.5 text-sm text-neutral-400">{props.children}</div>
    </div>
  )
}
export const V = (props: { children: React.ReactNode }) => <span className="whitespace-nowrap text-neutral-100">{props.children}</span>

/** $: an amount; at: a balance or floor as the plan shows it. */
export function Answer(props: { plan: Plan; st: Standing; t: TodayRules; chances?: Chances; stale: boolean; banned: boolean; base: number; $: (v: number) => string; at: (v: number) => string; size: string; years: React.ReactNode; others: string | null }) {
  const { plan, st, t, $, at, base, others } = props, c = props.chances, say = wording(plan), f = c && !c.few ? c.from : null
  const better = f && c && !c.few ? side(f.pass, c.fresh) : 0
  const floor = <p>Floor <V>{at(base + st.floor)}</V></p>
  const daily = t.daily && <p>Today's limit <V>{$(t.daily.amount)}</V>{t.daily.own ? ', your own' : ", the firm's"}. {t.daily.ends ? 'Reaching it ends the account' : 'Reaching it stops the day'}</p>
  const limits = [
    t.tradeBy && <>Trade by <V>{day(t.tradeBy)}</V>, or the firm closes the account</>,
    t.endsOn && <>The round ends on <V>{day(t.endsOn)}</V></>,
    t.minDaysLeft > 0 && <>At least <V>{t.minDaysLeft} more trading {t.minDaysLeft === 1 ? 'day' : 'days'}</V></>,
  ].filter(Boolean)
  const strip = limits.length > 0 && <ul className="flex flex-wrap gap-x-6 gap-y-1 border-t border-neutral-800 px-5 py-2 text-sm text-neutral-300">{limits.map((x, i) => <li key={i}>{x}</li>)}</ul>
  const frame = (children: React.ReactNode) => <section aria-label="Where the account stands" className="surface rounded-md border border-neutral-800">{children}{strip}</section>
  // With the money made, a chance to pass says nothing: what is left is days without losing the account.
  if (t.left <= 0 && t.minDaysLeft > 0) return frame(
    <div className="space-y-1 px-5 py-4 text-sm text-neutral-400">
      <p className="text-2xl font-medium text-neutral-50">Target reached. Trade {t.minDaysLeft} more {t.minDaysLeft === 1 ? 'day' : 'days'} without losing {$(t.room)}.</p>
      {floor}{daily}
    </div>,
  )
  return frame(
    <div className="grid grid-cols-3 divide-x divide-neutral-800">
      <Head value={$(t.room)} unit="until the account is lost">{floor}{daily}</Head>
      <Head value={$(Math.max(0, t.left))} unit={`more ${say.verb}`}>
        <p>Profit needed in all <V>{$(t.need)}</V>{t.raised && ', raised by consistency'}</p>
        {t.most !== null && <p>Today: at most <V>{$(t.most)}</V>, or the target goes up</p>}
        <p>{t.now === null ? t.notNow && `Passing today is not possible. ${t.notNow.replace(', so it cannot pass today', '')}` : t.now > 0 ? <>Passes today with <V>{$(t.now)}</V> of profit</> : 'Any trading day passes it now'}</p>
      </Head>
      <div className={'transition-opacity ' + (props.stale ? 'opacity-50' : '')}>
        <Head value={f ? pc(f.pass) : c ? '—' : '…'} unit={`${say.chance}, at ${props.size}`} faint={props.banned}>
          {others !== '' && <p className="text-neutral-200">Other years: {others ?? 'working out…'}</p>}
          {props.years}
          {!c && <p role="status">Working out every start day…</p>}
          {c?.few && <p>At this size almost no trade fits the account. Choose a larger size.</p>}
          {f && c && !c.few && <>
            <p>{Number.isFinite(f.days) ? <>in <V>{days(f.days)}</V> with a trade, median{Number.isFinite(f.calendar) && `, ${wholeDays(f.calendar)} on the calendar`}</> : 'No start day got there'}</p>
            <p>Coin flip from here <V>{pc(f.flip)}</V></p>
            <p>A new account: <V>{pc(c.fresh)}</V>. {better > 0 ? <span className="text-emerald-300">Yours is in a better place</span> : better < 0 ? <span className="text-red-300">Yours is in a worse place</span> : 'Yours is about the same'}</p>
            <p>{f.n.toLocaleString('en-US')} start days{f.open >= 0.005 && `, ${pc(f.open)} still open at the end`}</p>
          </>}
        </Head>
      </div>
    </div>,
  )
}

export function Sizes(props: { list: string[]; results: (Chances | Error | undefined)[]; saved: string; shown: string; info: StrategyInfo; onPick: (sz: string) => void }) {
  return (
    <section aria-label="Size from here" className="surface rounded-md border border-neutral-800 px-5 py-4">
      <h2 className="text-sm font-semibold text-neutral-50">Size from here</h2>
      <p className="mb-2 text-xs text-neutral-400">Pass chance from here, coin flip, median trading days. A size here is only a preview until you save it. A different size is a choice made on past data; differences under {RULE.points} points are noise.</p>
      <div className="-mx-2 grid grid-cols-3 gap-y-1 min-[900px]:grid-cols-6" role="group" aria-label="Sizes">
        {props.list.map((sz, i) => {
          const r = props.results[i], f = r && !(r instanceof Error) && !r.few ? r.from : null, mine = sz === props.saved, on = sz === props.shown
          return (
            <button key={sz} type="button" aria-pressed={on} onClick={() => props.onPick(sz)} title={mine ? 'The size of this account' : 'Look at this size, nothing is saved'}
              className={'min-w-0 rounded-md border px-2 py-1 text-left transition-colors ' + (on ? (mine ? 'border-transparent bg-neutral-800' : 'border-dashed border-neutral-300 bg-neutral-800') : 'border-transparent hover:bg-neutral-800')}>
              <span className="block truncate text-xs text-neutral-400">{sizeName(sz, props.info.inst.micro, props.info.inst.code)}{mine ? ', yours' : on ? ', preview' : ''}</span>
              <span className={'block text-base font-medium ' + (on ? 'text-neutral-50' : 'text-neutral-200')}>{f ? pc(f.pass) : r ? '—' : '…'}</span>
              <span className="block truncate text-xs text-neutral-400">{f ? `flip ${pc(f.flip)}` : r ? 'too few trades' : ' '}</span>
              <span className="block truncate text-xs text-neutral-300">{f ? days(f.days) : ' '}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

const COLS = 'grid grid-cols-[minmax(0,1.3fr)_minmax(0,1.5fr)_4rem_4rem_4.5rem_4.5rem] items-center gap-x-3'
export function Periods(props: { periods: Period[]; results: (Chances | Error | undefined)[]; current: string }) {
  const { info, plan } = useApp(), say = wording(plan)
  return (
    <section aria-label="In other periods" className="surface rounded-md border border-neutral-800 px-5 py-4">
      <h2 className="text-sm font-semibold text-neutral-50">In other periods</h2>
      <p className="mb-2 text-xs text-neutral-400">The same account from here in every separate period of the strategy, at the size shown above, so that one good period does not mislead.</p>
      <div className="max-w-5xl text-xs">
        <div className={COLS + ' border-b border-neutral-700 pb-1 text-neutral-400'}>
          <span>Period</span><span className="flex justify-between"><span>0%</span><span>50%</span><span>100%</span></span>
          <span className="text-right">{say.good}</span><span className="text-right">Coin flip</span><span className="text-right">Days, median</span><span className="text-right">Start days</span>
        </div>
        {props.periods.map((p, i) => {
          const r = props.results[i], { f: got, doubt, shown } = judged(info, p, r), f = got!, faint = !shown || doubt.length > 0
          const s = shown && !faint ? side(f.pass, f.flip) : 0, color = s > 0 ? COLORS.up : s < 0 ? COLORS.down : COLORS.hist
          const note = r instanceof Error ? r.message : r?.few ? 'almost no trade fits' : got && !shown ? `too few start days (${f.n}), not judged` : doubt.length ? `not counted: ${doubt.join(', ')}` : ''
          return (
            <div key={p.id} className={COLS + ' min-h-9 border-b border-neutral-800 py-1 ' + (faint ? 'text-neutral-400' : 'text-neutral-200')}>
              <span className="min-w-0"><span className={'block ' + (p.id === props.current ? 'font-semibold' : '')}>{p.name}{p.id === props.current && ' (in use)'}</span>{note && <span className="block text-neutral-400">{note}</span>}</span>
              <span className="relative block h-5" aria-hidden="true">
                <span className="absolute inset-x-0 top-1/2 h-px bg-neutral-800" />
                {shown && <span className={faint ? 'opacity-45' : ''}>
                  <span className="absolute inset-y-0.5 w-0.5 -translate-x-1/2 bg-neutral-500" style={{ left: `${f.flip * 100}%` }} />
                  <span className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: `${f.pass * 100}%`, background: color }} />
                </span>}
              </span>
              <span className="text-right">{shown ? pc(f.pass) : r ? '—' : '…'}</span>
              <span className="text-right">{shown ? pc(f.flip) : r ? '—' : '…'}</span>
              <span className="text-right">{shown ? (Number.isFinite(f.days) ? wholeDays(f.days) : 'none') : r ? '—' : '…'}</span>
              <span className="text-right">{got ? f.n.toLocaleString('en-US') : r ? '—' : '…'}</span>
            </div>
          )
        })}
      </div>
      <p className="mt-2 max-w-[100ch] text-xs text-neutral-400">Dot: the chance. Line: coin flip. Green or red: {RULE.points} points or more above or below it, in a period that counts.</p>
    </section>
  )
}
