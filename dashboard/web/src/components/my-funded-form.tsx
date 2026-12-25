// What is typed into a funded account: the day, a payout, and all figures at once.
import { useState } from 'react'
import { BUTTON } from '../all-parts'
import { day, usd, type FundedRules, type Plan } from '../app'
import { dayError, tradingDay, type MyAccount } from '../my-account'
import { afterDay, savePayout, saveFundedDay, type Funded, type Stand, type TodayFunded } from '../my-funded'
import { amount, money, text, today } from './my-data'
import { Cell, PRIMARY } from './my-form'
import { INPUT } from './fields'
import { Toggle } from './ui'

type P = { f: Funded; r: FundedRules; plan: Plan; saving: boolean; onSave: (f: Funded, said?: string) => void }
const GRID = 'grid grid-cols-2 items-start gap-3 min-[1100px]:grid-cols-4'
const figure = (v: string) => amount(v, true)

/** The latest day something is kept for. */
const latestDay = (f: Funded) => [f.seen, f.last, ...f.log.map((x) => x.d)].reduce<string>((a, d) => (d && d > a ? d : a), '')

export function FundedDay(props: P & { account: MyAccount; st: Stand }) {
  const { f, r, plan, st } = props, $ = money(plan)
  const [d, setD] = useState(() => tradingDay(today())), [balance, setBalance] = useState(() => text(f.balance)), [floor, setFloor] = useState<string | null>(null), [traded, setTraded] = useState<boolean | null>(null), [error, setError] = useState('')
  const b = figure(balance), before = f.log.findLast((x) => !x.payout && x.d === d)?.was ?? f
  const change = b === null ? 0 : Math.round((b - before.balance) * 100) / 100, did = traded ?? change !== 0
  // A floor that is kept follows the day, as the plan moves it.
  const moved = f.floor === null || b === null ? null : afterDay(r, { ...st, b: before.balance - plan.cap, floor: (before.floor ?? f.floor) - plan.cap }, change).floor + plan.cap
  const shownFloor = floor ?? (moved === null ? '' : text(moved))
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const wrong = dayError({ ...props.account, seen: latestDay(f), last: null, log: [] }, d, today())
      || (b === null ? 'Balance: a number, such as 51,200' : shownFloor.trim() && figure(shownFloor) === null ? 'Floor: a number, or leave it empty' : '')
    if (wrong) return setError(wrong)
    props.onSave(saveFundedDay(f, r, { d, balance: b!, floor: shownFloor.trim() ? figure(shownFloor) : null, traded: did }))
  }
  return (
    <form onSubmit={submit} noValidate aria-label="Update today" className="space-y-2">
      <div className={GRID}>
        <Cell label="Day"><input type="date" className={INPUT + ' !py-[3px]'} value={d} max={today()} onChange={(e) => { setD(e.target.value); setError('') }} /></Cell>
        <Cell label="Balance" note={change ? `${change > 0 ? '+' : ''}${$(change)} on the day` : undefined}><input className={INPUT} inputMode="decimal" value={balance} onFocus={(e) => e.target.select()} onChange={(e) => { setBalance(e.target.value); setError('') }} /></Cell>
        <Cell label="Floor now" note={shownFloor.trim() ? undefined : 'empty: worked out'}><input className={INPUT} inputMode="decimal" value={shownFloor} onChange={(e) => { setFloor(e.target.value); setError('') }} /></Cell>
        <div className="flex items-center gap-4 pt-[22px]"><Toggle pressed={did} onChange={setTraded}>Traded that day</Toggle><button type="submit" className={PRIMARY} disabled={props.saving}>Save</button></div>
      </div>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    </form>
  )
}

/** What arrives for an amount taken out now, by this plan's split and fee. */
function arrives(r: FundedRules, b: number, amt: number) {
  const cut = r.tiers ? r.tiers.reduce((a, [v, q], z) => { const lo = z ? r.tiers![z - 1][0]! : 0; return a + q * Math.max(0, Math.min(b, v ?? Infinity) - Math.max(b - amt, lo)) }, 0) : amt * r.split
  return Math.max(0, Math.round((cut - (r.fee || 0)) * 100) / 100)
}

export function PayoutForm(props: P & { st: Stand; t: TodayFunded; onClose: () => void }) {
  const { f, r, plan, st, t } = props, $ = money(plan)
  const [d, setD] = useState(today), [amt, setAmt] = useState(() => (t.ok ? text(Math.floor(t.amt * 100) / 100) : '')), [got, setGot] = useState<string | null>(null), [error, setError] = useState('')
  const a = figure(amt), shown = got ?? (a !== null && a > 0 ? text(arrives(r, st.b, a)) : '')
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const g = figure(shown), last = f.payouts.at(-1)?.d
    const wrong = !/^\d{4}-\d\d-\d\d$/.test(d) || d > today() ? 'Choose the day, not after today' : last && d < last ? `Before the latest payout, ${day(last)}` : d < latestDay(f) ? `Before the latest entry, ${day(latestDay(f))}` : a === null || a <= 0 ? 'Taken from the account: an amount above 0' : g === null || g < 0 ? 'Arrived: an amount' : a >= f.balance ? 'More than the balance' : ''
    if (wrong) return setError(wrong)
    props.onSave(savePayout(f, r, plan, { d, amt: a!, got: g! }), 'Payout recorded. It is in Money too.')
    props.onClose()
  }
  return (
    <form onSubmit={submit} noValidate aria-label="Record a payout" className="space-y-2">
      <div className={GRID}>
        <Cell label="Day paid"><input type="date" className={INPUT + ' !py-[3px]'} value={d} max={today()} onChange={(e) => { setD(e.target.value); setError('') }} /></Cell>
        <Cell label="Taken from the account" note={t.ok ? `up to ${$(t.amt)} now` : 'the rules do not allow one yet'}><input className={INPUT} inputMode="decimal" value={amt} onChange={(e) => { setAmt(e.target.value); setError('') }} /></Cell>
        <Cell label="Arrived" note="after split and fee"><input className={INPUT} inputMode="decimal" value={shown} onChange={(e) => { setGot(e.target.value); setError('') }} /></Cell>
        <div className="flex items-center gap-3 pt-[22px]"><button type="submit" className={PRIMARY} disabled={props.saving}>Record</button><button type="button" className={BUTTON} onClick={props.onClose}>Cancel</button></div>
      </div>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    </form>
  )
}

type Row = { d: string; amt: string; got: string; after?: number | null }
/** Only the figures this plan's rules use. */
export function FundedFigures(props: P & { onClose: () => void }) {
  const { f, r } = props
  const [v, setV] = useState(() => ({ balance: text(f.balance), floor: text(f.floor), good: f.good === null ? '' : String(f.good), net: text(f.net), best: text(f.best), life: text(f.life), first: f.first ?? '', last: f.last ?? '' }))
  const [rows, setRows] = useState<Row[]>(() => f.payouts.map((p) => ({ d: p.d, amt: text(p.amt), got: text(p.got), after: p.after }))), [error, setError] = useState('')
  const edit = (p: Partial<typeof v>) => { setV((o) => ({ ...o, ...p })); setError('') }
  const row = (i: number, p: Partial<Row>) => { setRows((o) => o.map((x, k) => (k === i ? { ...x, ...p } : x))); setError('') }
  const since = rows.length ? 'since payout' : 'so far'
  const num = (label: string, key: 'balance' | 'floor' | 'net' | 'best' | 'life', note?: string) => <Cell label={label} note={note}><input className={INPUT} inputMode="decimal" value={v[key]} onChange={(e) => edit({ [key]: e.target.value })} /></Cell>
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const opt = (t: string) => (t.trim() ? figure(t) : null), b = figure(v.balance)
    const bad = b === null ? 'Balance: a number, such as 51,200'
      : [v.floor, v.net, v.best, v.life].some((t) => t.trim() && figure(t) === null) ? 'A figure is not a number'
        : v.good.trim() && !/^\d{1,4}$/.test(v.good.trim()) ? 'Days: a whole number'
          : rows.some((x) => !/^\d{4}-\d\d-\d\d$/.test(x.d) || x.d > today() || !((figure(x.amt) ?? 0) > 0) || (figure(x.got) ?? -1) < 0) ? 'Every payout needs its day, the amount taken and the amount that arrived' : ''
    if (bad) return setError(bad)
    const payouts = rows.map((x) => ({ d: x.d, amt: figure(x.amt)!, got: figure(x.got)!, after: x.after ?? null })).sort((a, b) => a.d.localeCompare(b.d))
    props.onSave({ ...f, balance: b!, floor: opt(v.floor), good: v.good.trim() ? Number(v.good) : null, net: opt(v.net), best: opt(v.best), life: opt(v.life), first: v.first || null, last: v.last || null, payouts }, 'Figures saved')
    props.onClose()
  }
  const date = (label: string, key: 'first' | 'last') => <Cell label={label}><input type="date" className={INPUT + ' !py-[3px]'} value={v[key]} max={today()} onChange={(e) => edit({ [key]: e.target.value })} /></Cell>
  return (
    <form onSubmit={submit} noValidate aria-label="Funded figures" className="space-y-3">
      <div className={GRID}>
        {num('Balance now', 'balance')}
        {num('Floor now', 'floor', 'empty: worked out')}
        {r.wait > 0 && !rows.length && date('First day with a trade', 'first')}
        {r.idle && date('Latest day with a trade', 'last')}
        {r.days > 0 && <Cell label={`${r.dayMin ? `Days of ${usd(r.dayMin)}+` : 'Days with a trade'} ${since}`}><input className={INPUT} inputMode="numeric" value={v.good} onChange={(e) => edit({ good: e.target.value })} /></Cell>}
        {rows.length > 0 && num('Profit since payout', 'net', 'empty: from the balance after it')}
        {r.cons && r.basis === 'cycle' && num(`Best day ${since}`, 'best')}
        {r.cons && r.basis !== 'cycle' && num('Best day ever', 'life')}
      </div>
      <div className="space-y-2">
        <p className="text-xs text-neutral-400">Payouts so far</p>
        {rows.map((x, i) => (
          <div key={i} className={GRID}>
            <Cell label="Day paid"><input type="date" className={INPUT + ' !py-[3px]'} value={x.d} max={today()} onChange={(e) => row(i, { d: e.target.value, after: null })} /></Cell>
            <Cell label="Taken from the account"><input className={INPUT} inputMode="decimal" value={x.amt} onChange={(e) => row(i, { amt: e.target.value })} /></Cell>
            <Cell label="Arrived"><input className={INPUT} inputMode="decimal" value={x.got} onChange={(e) => row(i, { got: e.target.value })} /></Cell>
            <div className="pt-[22px]"><button type="button" className={BUTTON} onClick={() => setRows((o) => o.filter((_, k) => k !== i))}>Remove</button></div>
          </div>
        ))}
        <button type="button" className={BUTTON} onClick={() => setRows((o) => [...o, { d: today(), amt: '', got: '' }])}>Add a payout</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <div className="flex gap-3"><button type="submit" className={PRIMARY} disabled={props.saving}>Save figures</button><button type="button" className={BUTTON} onClick={props.onClose}>Cancel</button></div>
    </form>
  )
}
