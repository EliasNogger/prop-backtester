// A funded account: where it stands today, and what usually came next from there.
import { useState } from 'react'
import { BUTTON, LINK } from '../all-parts'
import { day, pc, sizeName, usd, wholeDays, type FundedRules, type Period, type Plan, type StrategyInfo } from '../app'
import type { MyAccount } from '../my-account'
import { backToEvaluation, todayFunded, undoFunded, type Funded, type Stand } from '../my-funded'
import { money, today } from './my-data'
import { AccountForm } from './my-form'
import { FundedDay, FundedFigures, PayoutForm } from './my-funded-form'
import type { FundedChances } from './my-funded-run'
import { Head, V } from './my-result'
import { INPUT } from './fields'
import { ErrorBox } from './ui'

const panel = 'surface rounded-md border border-neutral-800 px-5 py-4'
const times = (n: number) => `${n} ${n === 1 ? 'payout' : 'payouts'}`

export function FundedView(props: {
  a: MyAccount; plan: Plan; info?: StrategyInfo; r: FundedRules; f: Funded; st: Stand; own: number; sizeOk: boolean
  result: FundedChances | Error | undefined; period?: Period; onYears: (id: string) => void
  saving: boolean; note: string; confirm: React.ReactNode; deleting: boolean; editing: boolean; setMode: (m: '' | 'edit' | 'delete') => void
  replace: (n: MyAccount, said?: string) => Promise<boolean>
}) {
  const { a, plan, info, r, f, st } = props, $ = money(plan), at = (v: number) => $(v + plan.cap)
  const [open, setOpen] = useState<'' | 'pay' | 'figures'>(st.wrong.length ? 'figures' : '')
  const t = !st.wrong.length ? todayFunded(r, f, st, props.own, a.keep === '1' || !!plan.kept, today()) : null
  const c = props.result && !(props.result instanceof Error) ? props.result : null, ahead = c && !c.few ? c.from : null
  const save = (funded: Funded, said?: string) => void props.replace({ ...a, funded }, said)
  const common = { f, r, plan, saving: props.saving, onSave: save }, back = undoFunded(f), latest = f.log.at(-1)
  const over = st.over ?? (t?.closed ? 'closed' : null), live = !!t && !over && props.sizeOk
  const missing = t && [
    t.days > 0 && <><V>{t.days} more {t.days === 1 ? 'day' : 'days'}</V> {r.dayMin ? `of ${$(r.dayMin)} or more` : 'with a trade'}</>,
    t.wait > 0 && <><V>{t.wait} more calendar {t.wait === 1 ? 'day' : 'days'}</V> of waiting</>,
    t.more === null ? <>No further payout fits this plan&apos;s limits</> : t.more > 0 && t.more < 1 ? <>Any new profit</> : t.more > 0 && <><V>{$(t.more)}</V> more profit, without a bigger best day{t.consistency > 0 && t.consistency >= t.profit ? ` (best day at most ${pc(t.share!)} of the profit)` : ''}</>,
  ].filter(Boolean)
  return (
    <>
      {over ? (
        <section aria-label="Where the account stands" className={panel + ' space-y-1 text-sm text-neutral-300'}>
          <p className={'text-2xl font-medium ' + (over === 'done' ? 'text-emerald-300' : 'text-red-300')}>{over === 'done' ? 'Funded account finished.' : over === 'lost' ? 'This funded account is lost.' : 'No trade in time: the firm may have closed this account.'}</p>
          <p>Balance {$(f.balance)}, floor {at(st.floor)}. {times(st.paid)}, {$(f.payouts.reduce((s, p) => s + p.got, 0))} arrived.</p>
        </section>
      ) : st.wrong.length ? <ErrorBox title="Check the figures" detail={st.wrong.join('\n')} /> : t && (
        <section aria-label="Where the account stands" className="surface rounded-md border border-neutral-800">
          <div className="grid grid-cols-1 divide-neutral-800 min-[760px]:grid-cols-3 min-[760px]:divide-x">
            <Head value={$(t.room)} unit="until the account is lost">
              <p>Floor <V>{at(st.floor)}</V></p>
              {t.daily && <p>Today&apos;s limit <V>{$(t.daily.amount)}</V>{t.daily.own ? ', your own' : ", the firm's"}. {t.daily.ends ? 'Reaching it ends the account' : 'Reaching it stops the day'}</p>}
              <p>Up to <V>{[t.nq ? `${t.nq} ${info?.inst.code ?? 'NQ'}` : '', t.mnq ? `${t.mnq} ${info?.inst.micro || 'MNQ'}` : ''].filter(Boolean).join(' or ')}</V>{t.scales && ' at this balance'}</p>
            </Head>
            <Head value={t.ok ? $(t.got) : '$0'} unit="could arrive from a payout today">
              {t.ok ? <>
                <p>Taken from the account <V>{$(t.amt)}</V></p>
                <p>After it the floor is <V>{at(t.floorAfter)}</V>, with <V>{$(st.b - t.amt - t.floorAfter)}</V> of room</p>
              </> : <>
                <p>Still missing for the next payout:</p>
                {missing!.map((x, i) => <p key={i}>{x}</p>)}
              </>}
              {r.buffer > 0 && <p><V>{$(r.buffer)}</V> of profit has to stay in</p>}
              <p>{times(st.paid)} so far</p>
            </Head>
            <Head value={ahead ? pc(ahead.paid) : c ? '—' : live ? '…' : '—'} unit={`another payout before the account is lost, at ${sizeName(a.sz, info?.inst.micro, info?.inst.code)}`}>
              {!props.sizeOk && <p className="text-red-300">This size does not exist on this plan.</p>}
              {props.period && info && <label className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="whitespace-nowrap">Tested on</span><select aria-label="Years this is tested on" className={INPUT + ' !w-auto max-w-full min-w-0'} value={props.period.id} onChange={(e) => props.onYears(e.target.value)}>{info.periods.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
              {!c && live && !(props.result instanceof Error) && <p role="status">Working out every start day…</p>}
              {c?.few && <p>Too few trades fit this account to work it out.</p>}
              {ahead && c && !c.few && <>
                <p>{Number.isFinite(ahead.days) ? <>in <V>{wholeDays(ahead.days)} {wholeDays(ahead.days) === '1' ? 'day' : 'days'}</V> with a trade, median, {wholeDays(ahead.cal)} on the calendar</> : 'No start day got another payout'}</p>
                {Number.isFinite(ahead.got) && <p>Median payout <V>{$(ahead.got)}</V> arrives</p>}
                <p>Lost first <V>{pc(ahead.lost)}</V>{ahead.ended >= 0.005 && `, over without a payout ${pc(ahead.ended)}`}{ahead.open >= 0.005 && `, still open at the end ${pc(ahead.open)}`}</p>
                <p>Coin flip from here <V>{pc(c.flip)}</V></p>
                <p>{ahead.n.toLocaleString('en-US')} start days, payouts taken as soon as allowed</p>
              </>}
            </Head>
          </div>
          {t.tradeBy && <p className="border-t border-neutral-800 px-5 py-2 text-sm text-neutral-300">Trade by <V>{day(t.tradeBy)}</V>, or the firm closes the account</p>}
        </section>
      )}
      {props.result instanceof Error && <ErrorBox title="The chance could not be worked out" detail={props.result.message} />}

      <section className={panel + ' space-y-3 !py-3'}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-neutral-300">
          <span className="mr-auto">{latest ? <>Latest {latest.payout ? 'payout' : 'entry'} {day(latest.d)}, balance <span className="text-neutral-100">{$(f.balance)}</span></> : `Funded account, balance ${$(f.balance)}`}</span>
          <span role="status" className="text-xs">{props.note}</span>
          {back && <button type="button" className={BUTTON} disabled={props.saving} onClick={() => save(back, 'Undone')}>Undo the {latest!.payout ? 'payout' : 'entry'} of {day(latest!.d)}</button>}
          {!over && open !== 'pay' && !st.wrong.length && <button type="button" className={BUTTON} onClick={() => setOpen('pay')}>Record a payout</button>}
          {open !== 'figures' && <button type="button" className={BUTTON} onClick={() => setOpen('figures')}>Funded figures</button>}
        </div>
        {open === 'pay' && t ? <PayoutForm {...common} st={st} t={t} onClose={() => setOpen('')} />
          : open === 'figures' ? <FundedFigures key={JSON.stringify(f)} {...common} onClose={() => setOpen('')} />
            : !over && !st.wrong.length && <FundedDay key={JSON.stringify(f)} {...common} account={a} st={st} />}
      </section>

      <section className={panel + ' space-y-3 !py-3'}>
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 className="text-base font-semibold text-neutral-50">{a.name}</h2>
          <p className="min-w-0 flex-1 basis-80 text-sm text-neutral-300">{[plan.name, 'funded', info?.name ?? 'strategy not known', info && sizeName(a.sz, info.inst.micro, info.inst.code), props.own > 0 && `own daily limit ${usd(props.own)}`, a.pay === 'c' && 'consistency payouts'].filter(Boolean).join(', ')}</p>
          {props.deleting ? props.confirm : (
            <span className="flex gap-3 text-sm text-neutral-300">
              {!f.payouts.length && !f.log.length && !plan.instant && <button type="button" className={LINK} onClick={() => void props.replace(backToEvaluation(a), 'Back to the evaluation')}>Back to the evaluation</button>}
              <button type="button" className={LINK} aria-expanded={props.editing} onClick={() => props.setMode(props.editing ? '' : 'edit')}>Rename or change</button>
              <button type="button" className={LINK} onClick={() => props.setMode('delete')}>Delete</button>
            </span>
          )}
        </div>
        {props.editing && <AccountForm key={JSON.stringify(a)} account={a} saving={props.saving} onSave={(n) => void props.replace(n).then((ok) => ok && props.setMode(''))} onCancel={() => props.setMode('')} />}
      </section>

      {st.assumed.length > 0 && !st.wrong.length && <div className="text-sm text-neutral-300"><p className="text-neutral-400">Had to be assumed</p><ul className="max-w-[110ch] space-y-0.5">{st.assumed.map((l) => <li key={l}>{l}</li>)}</ul></div>}
    </>
  )
}
