// Adding and changing an account, and the daily update.
import { useState, type ReactNode } from 'react'
import { twoPays } from '../all-data'
import { cutFor, cutText, day, hasIdle, planFor, sizeName, usd, useApp, type Plan } from '../app'
import { StrategyOptions, BUTTON } from '../all-parts'
import { keepLimit, ownLimits, switchLimit } from '../own-limit'
import { emptyFunded, fundedPlan } from '../my-funded'
import { baseOf, dayError, newRound, noSize, saveDay, standing, suggest, tradingDay, type MyAccount, type Standing } from '../my-account'
import { amount, balanceMoney, money, newId, sizesOn, text, today, usualSize, type Prefill } from './my-data'
import { INPUT } from './fields'
import { Toggle } from './ui'

export const PRIMARY = 'rounded-md border border-neutral-100 bg-neutral-100 px-3 py-1 text-sm font-medium whitespace-nowrap text-neutral-950 hover:bg-neutral-200 disabled:opacity-40'

export function Cell(props: { label: ReactNode; note?: ReactNode; error?: string; className?: string; children: ReactNode }) {
  return (
    <label className={'block min-w-0 ' + (props.className ?? '')}>
      <span className="mb-1 block truncate text-xs text-neutral-400">{props.label}</span>
      {props.children}
      {props.error ? <span role="alert" className="mt-1 block text-xs text-red-300">{props.error}</span> : props.note && <span className="mt-1 block text-xs text-neutral-400">{props.note}</span>}
    </label>
  )
}

function PlanSelect(props: { value: string; onChange: (id: string) => void }) {
  const { catalog } = useApp()
  return (
    <select aria-label="Plan" className={INPUT} value={props.value} onChange={(e) => props.onChange(e.target.value)}>
      {!catalog.firms.some((p) => p.id === props.value) && <option value={props.value}>not known any more</option>}
      {[...new Set(catalog.firms.map((p) => p.firm))].map((f) => <optgroup key={f} label={f}>{catalog.firms.filter((p) => p.firm === f).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>)}
    </select>
  )
}

/** What standing() finds wrong with each field. A round whose goals are all met is no typing error. */
const faults = (a: MyAccount, plan: Plan) => {
  const st = standing(a, planFor(plan, { keep: a.keep, deal: '0' }), today()), out: NonNullable<Standing['fields']> = { ...st.fields }
  if (st.next) delete out.round
  return out
}
const twoFees = (plan: Plan) => (plan.rules ? new Set(Object.keys(plan.rules).map((k) => k[0])).size > 1 : !plan.inst)

/** A new account (no `account`, perhaps already filled in) or the name and settings of one. */
export function AccountForm(props: { account?: MyAccount; prefill?: Prefill | null; saving: boolean; onSave: (a: MyAccount) => void; onCancel?: () => void }) {
  const app = useApp(), { catalog, set } = app, old = props.account
  const [v, setV] = useState(() => {
    const from = old ?? props.prefill ?? set
    return { name: old?.name ?? '', plan: from.plan, s: from.s, sz: from.sz, stop: from.stop, cut: from.cut, keep: from.keep, pay: from.pay ?? ('s' as const), fee: from.fee ?? ('s' as const), round: old?.round ?? 1 }
  })
  const [balance, setBalance] = useState<string | null>(null), [errors, setErrors] = useState<{ plan?: string; strategy?: string; balance?: string; floor?: string; round?: string; best?: string; days?: string }>({})
  const plan = catalog.firms.find((p) => p.id === v.plan), info = catalog.strategies.find((s) => s.id === v.s)
  const S = plan && info ? sizesOn(info, plan) : null, sz = S && !S.all.includes(v.sz) ? usualSize(info!, plan!, v.sz) : v.sz
  const limits = plan && info ? ownLimits(plan, info) : [], stop = plan && info ? keepLimit(v.stop, plan, info) : '0', cut = plan && info ? cutFor(plan, info) : null
  // A funded account keeps its own figures, under "Funded figures".
  const funded = old?.stage === 'funded', canFund = !old && !!plan && !plan.inst && !fundedPlan(plan).why
  const [stage, setStage] = useState<'' | 'funded'>(''), asFunded = canFund && stage === 'funded'
  const was = old && catalog.firms.find((p) => p.id === old.plan), rounds = funded || asFunded ? 1 : (plan?.rounds ?? 1), round = Math.min(v.round, rounds)
  // Another size of account, or another round, starts a balance of its own.
  const resized = !!old && !!plan && (!was || was.cap !== plan.cap || noSize(was) !== noSize(plan)), moved = !!old && round !== old.round
  const asks = !old || (!funded && (resized || moved)), profit = !!plan && noSize(plan)
  const start = !plan ? '' : profit ? (old && resized && was ? text(old.balance - was.cap) : '0') : old && resized && was ? text(old.balance - was.cap + plan.cap) : text(plan.cap)
  const shown = balance ?? start
  const edit = (p: Partial<typeof v>) => { setV((o) => ({ ...o, ...p })); setErrors({}) }
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!plan || !info) return setErrors(!plan ? { plan: 'Choose a plan.' } : { strategy: 'Choose a strategy.' })
    const common = { name: v.name.trim() || plan.name, plan: plan.id, s: info.id, sz, stop, cut: cut!.why ? ('0' as const) : v.cut, keep: v.keep, pay: v.pay, fee: v.fee }
    let b = 0
    if (asks) {
      const typed = amount(shown, profit)
      if (typed === null) return setErrors({ balance: profit ? 'A number, such as 250 or -100' : 'A number, such as 51,200' })
      b = typed + baseOf(plan)
    }
    let next: MyAccount
    if (asFunded) next = { ...common, id: newId(), round: 1, balance: plan.cap, floor: null, best: null, days: 0, first: null, last: null, log: [], stage: 'funded', funded: { ...emptyFunded(plan.cap), balance: b } }
    else if (!old) next = { ...common, id: newId(), round, balance: b, floor: null, best: b === plan.cap && round === 1 ? 0 : null, days: 0, first: null, last: null, seen: null, log: [] }
    else if (funded) next = { ...old, ...common }
    else {
      next = { ...old, ...common }
      // A new plan's floor and best day are not the old one's.
      if (old.plan !== plan.id) next = { ...next, floor: null, best: null, log: resized ? [] : next.log.map((x) => ({ ...x, floor: null, was: undefined })), ...(resized ? { days: 0, first: null, last: null, seen: null } : {}) }
      if (moved) next = newRound({ ...next, round: old.round }, plan, round)
      if (asks) next = { ...next, balance: b }
      next.round = round
    }
    const found = next.stage === 'funded' ? {} : faults(next, plan)
    if (Object.keys(found).length) return setErrors(found)
    props.onSave(next)
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-3" aria-label={old ? 'Change the account' : 'Add an account'}>
      <div className="grid max-w-4xl grid-cols-2 gap-3 min-[1100px]:grid-cols-4">
        <Cell label="Name"><input className={INPUT} value={v.name} maxLength={60} placeholder={plan?.name} onChange={(e) => edit({ name: e.target.value })} /></Cell>
        <Cell label="Plan" error={errors.plan}><PlanSelect value={v.plan} onChange={(id) => { const to = catalog.firms.find((p) => p.id === id); edit({ plan: id, ...(to && plan && info ? { stop: switchLimit(v.stop, to, info, plan, v.pay, v.fee) } : {}) }); setBalance(null) }} /></Cell>
        <Cell label="Strategy" error={errors.strategy}>
          <select className={INPUT} value={v.s} onChange={(e) => edit({ s: e.target.value })}>
            {!info && <option value={v.s}>not known any more</option>}
            <StrategyOptions />
          </select>
        </Cell>
        {canFund && <Cell label="Stage">
          <select className={INPUT} value={stage} onChange={(e) => { setStage(e.target.value as '' | 'funded'); setErrors({}) }}><option value="">evaluation</option><option value="funded">funded account</option></select>
        </Cell>}
        <Cell label="Size">
          <select className={INPUT} value={sz} onChange={(e) => edit({ sz: e.target.value })}>
            {S && info && <>
              {S.micros.length > 0 && <optgroup label={info.inst.micro}>{S.micros.map((z) => <option key={z} value={z}>{sizeName(z, info.inst.micro)}</option>)}</optgroup>}
              {S.full.length > 0 && <optgroup label={info.inst.code}>{S.full.map((z) => <option key={z} value={z}>{sizeName(z, '', info.inst.code)}</option>)}</optgroup>}
              {S.risk.length > 0 && <optgroup label="Risk per trade">{S.risk.map((z) => <option key={z} value={z}>{sizeName(z)}</option>)}</optgroup>}
            </>}
          </select>
        </Cell>
        <Cell label="Own daily limit">
          <select className={INPUT} value={stop} onChange={(e) => edit({ stop: e.target.value })}>
            <option value="0">none</option>
            {(Number(stop) && !limits.includes(Number(stop)) ? [...limits, Number(stop)].sort((a, b) => a - b) : limits).map((x) => <option key={x} value={x}>{usd(x)}</option>)}
          </select>
        </Cell>
        <Cell label="Cut winners">
          <select className={INPUT} value={cut?.why ? '0' : v.cut} disabled={!cut || !!cut.why} onChange={(e) => edit({ cut: e.target.value as '0' | '1' })}>
            {cut?.why ? <option value="0">{cut.why}</option> : <><option value="0">off</option><option value="1">at {cutText(cut?.levels ?? [])} a day</option></>}
          </select>
        </Cell>
        {plan && hasIdle(plan) && <Cell label="Quiet weeks">
          <select className={INPUT} value={v.keep} onChange={(e) => edit({ keep: e.target.value as '0' | '1' })}><option value="0">account closes</option><option value="1">one tiny trade</option></select>
        </Cell>}
        {plan && twoPays(plan) && <Cell label="Payouts">
          <select className={INPUT} value={v.pay} onChange={(e) => edit({ pay: e.target.value as 's' | 'c' })}><option value="s">standard</option><option value="c">consistency</option></select>
        </Cell>}
        {plan && twoFees(plan) && <Cell label="Fee">
          <select className={INPUT} value={v.fee} onChange={(e) => edit({ fee: e.target.value as 's' | 'n' })}>
            <option value="s">{plan.rules ? 'with activation fee' : '$49 a month'}</option><option value="n">{plan.rules ? 'no activation fee' : '$95 a month'}</option>
          </select>
        </Cell>}
        {rounds > 1 && <Cell label="Round" error={errors.round} note={moved ? 'starts that round again' : undefined}>
          <select className={INPUT} value={round} onChange={(e) => { edit({ round: Number(e.target.value) }); setBalance(null) }}>{Array.from({ length: rounds }, (_, i) => <option key={i} value={i + 1}>{i + 1} of {rounds}</option>)}</select>
        </Cell>}
        {asks && <Cell label={profit ? 'Profit so far' : 'Balance now'} error={errors.balance} note={profit ? 'this plan has no account size' : resized ? 'the new plan has another size' : undefined}>
          <input className={INPUT} inputMode="decimal" value={shown} onChange={(e) => { setBalance(e.target.value); setErrors({}) }} />
        </Cell>}
      </div>
      {(errors.floor || errors.best || errors.days) && <p role="alert" className="text-sm text-red-300">{errors.floor ?? errors.best ?? errors.days}</p>}
      <div className="flex items-center gap-3">
        <button type="submit" className={PRIMARY} disabled={props.saving}>{old ? 'Save changes' : 'Add account'}</button>
        {props.onCancel && <button type="button" className={BUTTON} onClick={props.onCancel}>Cancel</button>}
      </div>
    </form>
  )
}

/** null: as suggested. */
type Fields = { d: string; balance: string; floor: string | null; best: string | null; days: string | null; traded: boolean | null }
type Errors = Partial<Record<'d' | 'balance' | 'floor' | 'best' | 'days', string>>

/** The daily update. Days and best day are suggested from the new balance, and always shown before they are saved. */
export function UpdateToday(props: { account: MyAccount; plan: Plan; saving: boolean; onSave: (a: MyAccount) => void; onClose?: () => void; undo?: ReactNode }) {
  const a = props.account, plan = props.plan, $ = money(plan), at = balanceMoney(plan), profit = noSize(plan), base = baseOf(plan)
  const shownAs = (v: number | null) => (v === null ? '' : text(v - base))
  const [f, setF] = useState<Fields>(() => ({ d: tradingDay(today()), balance: shownAs(Number.isFinite(a.balance) ? a.balance : null), floor: null, best: null, days: null, traded: null }))
  const [errors, setErrors] = useState<Errors>({})
  const edit = (p: Partial<Fields>) => { setF((o) => ({ ...o, ...p })); setErrors({}) }
  const read = amount(f.balance, profit), balance = read === null ? null : read + base
  const s = suggest(a, plan, f.d, balance, f.traded)
  // The day saved last, typed again without a new balance: what was saved stands.
  const kept = s.again && balance === a.balance
  const traded = f.traded ?? (kept ? a.last === f.d : s.traded), again = suggest(a, plan, f.d, balance, traded)
  const floorNow = kept ? a.floor : again.floor, bestNow = kept ? a.best : again.best, daysNow = kept && f.traded === null ? a.days : again.days
  const floor = f.floor ?? shownAs(floorNow), best = f.best ?? (bestNow === null ? '' : text(bestNow)), days = f.days ?? String(daysNow)
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    // A half typed date reads as empty.
    const half = [...(e.currentTarget as HTMLFormElement).querySelectorAll('input')].some((i) => i.validity.badInput)
    const wrong: Errors = {
      d: half ? 'Finish the date' : dayError(a, f.d, today()),
      balance: balance === null ? (profit ? 'A number, such as 250 or -100' : 'A number, such as 51,200') : '',
      floor: floor.trim() && amount(floor, profit) === null ? 'A number, or leave it empty' : '',
      best: best.trim() && amount(best) === null ? 'A number, or leave it empty' : '',
      days: days.trim() && !/^\d{1,4}$/.test(days.trim()) ? 'A whole number' : '',
    }
    if (Object.values(wrong).some(Boolean)) return setErrors(wrong)
    const next = saveDay(a, { d: f.d, balance: balance!, floor: floor.trim() ? amount(floor, profit)! + base : null, best: best.trim() ? amount(best) : null, days: Number(days.trim() || 0), traded })
    const found = faults(next, plan)
    if (Object.keys(found).length) return setErrors({ ...found, balance: found.balance ?? found.round })
    props.onSave(next)
  }
  const sinceNote = balance !== null && again.change !== 0 ? `${again.change > 0 ? '+' : ''}${$(again.change)} ${again.again ? 'that day' : 'since the last entry'}` : undefined
  return (
    <form onSubmit={submit} noValidate className="@container" aria-label="Update today">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className="text-sm font-semibold text-neutral-50">Update today</h2>
        {again.again && !errors.d && <span className="text-xs text-neutral-400">{day(f.d)} is in already. Saving replaces it.</span>}
        {again.skipped > 0 && traded && !errors.d && <span className="text-xs text-neutral-300">{again.skipped} {again.skipped === 1 ? 'trading day' : 'trading days'} without an entry. The change counts as one day: check trading days and best day.</span>}
        <span className="ml-auto flex gap-3">{props.undo}{props.onClose && <button type="button" className={BUTTON} onClick={props.onClose}>Close</button>}</span>
      </div>
      <div className="grid grid-cols-3 items-start gap-3 @4xl:flex">
        <Cell label="Day" className="@4xl:flex-1" error={errors.d}>
          <input type="date" className={INPUT + ' !py-[3px]'} value={f.d} max={today()} onChange={(e) => edit({ d: e.target.value })} />
        </Cell>
        <Cell label={profit ? 'Profit so far' : 'Balance'} className="@4xl:flex-1" error={errors.balance} note={sinceNote}>
          <input className={INPUT} inputMode="decimal" value={f.balance} onChange={(e) => edit({ balance: e.target.value })} onFocus={(e) => e.target.select()} />
        </Cell>
        <Cell label={profit ? 'Floor now, as profit' : 'Floor now'} className="@4xl:flex-1" error={errors.floor} note={f.floor === null && floorNow !== a.floor ? `suggested, was ${at(a.floor)}` : floor.trim() ? undefined : 'empty: worked out'}>
          <input className={INPUT} inputMode="decimal" value={floor} onChange={(e) => edit({ floor: e.target.value })} />
        </Cell>
        <Cell label="Best day so far" className="@4xl:flex-1" error={errors.best} note={f.best === null && bestNow !== a.best ? `suggested, was ${a.best === null ? 'empty' : $(a.best)}` : best.trim() ? undefined : 'empty: not known'}>
          <input className={INPUT} inputMode="decimal" value={best} onChange={(e) => edit({ best: e.target.value })} />
        </Cell>
        <Cell label="Trading days so far" className="@4xl:flex-1" error={errors.days} note={f.days === null && daysNow !== a.days ? `suggested, was ${a.days}` : undefined}>
          <input className={INPUT} inputMode="numeric" value={days} onChange={(e) => edit({ days: e.target.value })} />
        </Cell>
        <div className="col-span-3 flex items-center gap-4 @4xl:col-span-1 @4xl:pt-[22px]">
          <Toggle pressed={traded} onChange={(x) => edit({ traded: x })}>Traded that day</Toggle>
          <button type="submit" className={PRIMARY} disabled={props.saving}>Save</button>
        </div>
      </div>
    </form>
  )
}
