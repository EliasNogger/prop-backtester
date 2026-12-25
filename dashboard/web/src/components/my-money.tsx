// The money: what was spent, what came back, and every line of it.
import { useState } from 'react'
import { CartesianGrid, ComposedChart, Line } from 'recharts'
import { BUTTON, HEAD, TABLE } from '../all-parts'
import { day, tone, useApp, usd } from '../app'
import type { MyAccount } from '../my-account'
import { feeHint, isMoney, KINDS, everyDay, ledger, netLine, totals, type Kind, type Line as MoneyLine, type Money } from '../my-money'
import { CHART_MARGIN, COLORS } from '../theme'
import { dateAxis, niceAxis, shortMoney, tooltip, valueAxis, zeroLine } from './chart'
import { amount, newId, text, today, type useAccountsStore } from './my-data'
import { Cell, PRIMARY } from './my-form'
import { INPUT } from './fields'

const panel = 'surface rounded-md border border-neutral-800 px-5 py-4'
const TD = 'border-b border-neutral-800 px-2 py-1 '
const cents = (v: number) => (Math.round(v * 100) % 100 ? `${v < 0 ? '−' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : usd(v))

function Entry(props: { old?: Money; accounts: MyAccount[]; saving: boolean; onSave: (m: Money) => Promise<boolean>; onCancel?: () => void }) {
  const { catalog } = useApp(), old = props.old, firms = [...new Set(catalog.firms.map((p) => p.firm))]
  const [v, setV] = useState(() => ({ d: old?.d ?? today(), firm: old?.firm ?? '', account: old?.account ?? '', type: old?.type ?? ('evaluation' as Kind), amount: old ? text(old.amount) : (null as string | null) })), [error, setError] = useState('')
  const edit = (p: Partial<typeof v>) => { setV((o) => ({ ...o, ...p })); setError('') }
  const acc = props.accounts.find((a) => a.id === v.account), plan = acc && catalog.firms.find((p) => p.id === acc.plan)
  const hint = feeHint(plan, v.type, acc?.pay, acc?.fee), shown = v.amount ?? text(hint)
  const resets = v.type === 'reset' ? plan?.rules && Object.values(plan.rules)[0].resets : undefined
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const n = amount(shown)
    const wrong = !/^\d{4}-\d\d-\d\d$/.test(v.d) || v.d > today() ? 'Choose the day, not after today' : !v.firm ? 'Choose the firm' : n === null || n <= 0 ? 'An amount above 0, such as 49' : ''
    if (wrong) return setError(wrong)
    if (await props.onSave({ id: old?.id ?? newId(), kind: 'money', d: v.d, firm: v.firm, ...(v.account ? { account: v.account } : {}), type: v.type, amount: n! }) && !old) edit({ amount: null })
  }
  return (
    <form onSubmit={(e) => void submit(e)} noValidate aria-label={old ? 'Change the line' : 'Add a line'} className="space-y-2">
      <div className="grid grid-cols-3 items-start gap-3 min-[1100px]:grid-cols-6">
        <Cell label="Day"><input type="date" className={INPUT + ' !py-[3px]'} value={v.d} max={today()} onChange={(e) => edit({ d: e.target.value })} /></Cell>
        <Cell label="Account, if one">
          <select className={INPUT} value={v.account} onChange={(e) => { const a = props.accounts.find((x) => x.id === e.target.value); edit({ account: e.target.value, firm: catalog.firms.find((p) => p.id === a?.plan)?.firm ?? v.firm }) }}>
            <option value="">none</option>
            {v.account && !acc && <option value={v.account}>no longer here</option>}
            {props.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </Cell>
        <Cell label="Firm">
          <select className={INPUT} value={v.firm} onChange={(e) => edit({ firm: e.target.value })}>
            <option value="">choose</option>
            {v.firm && !firms.includes(v.firm) && <option value={v.firm}>{v.firm}</option>}
            {firms.map((f) => <option key={f}>{f}</option>)}
          </select>
        </Cell>
        <Cell label="Kind"><select className={INPUT} value={v.type} onChange={(e) => edit({ type: e.target.value as Kind })}>{Object.entries(KINDS).map(([k, x]) => <option key={k} value={k}>{x}</option>)}</select></Cell>
        <Cell label="Amount" note={v.amount === null && hint !== null ? `the plan's price${resets ? `, ${resets} resets allowed` : ''}; type what you paid` : undefined}>
          <input className={INPUT} inputMode="decimal" value={shown} onChange={(e) => edit({ amount: e.target.value })} />
        </Cell>
        <div className="flex items-center gap-3 pt-[22px]">
          <button type="submit" className={PRIMARY} disabled={props.saving}>{old ? 'Save' : 'Add'}</button>
          {props.onCancel && <button type="button" className={BUTTON} onClick={props.onCancel}>Cancel</button>}
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    </form>
  )
}

export function MoneyTab({ store, accounts }: { store: ReturnType<typeof useAccountsStore>; accounts: MyAccount[] }) {
  const { catalog } = useApp()
  const [editing, setEditing] = useState(''), [gone, setGone] = useState<Money | null>(null)
  const lines = ledger(store.raw ?? [], accounts, (a) => catalog.firms.find((p) => p.id === a.plan)?.firm ?? 'Plan not known')
  const { firms, all } = totals(lines), line = netLine(lines), last = line.at(-1)
  // Held up to today, so that the latest step has a width.
  const curve = last && last.date < today() ? [...line, { date: today(), net: last.net }] : line, axis = niceAxis([0, ...curve.map((x) => x.net)])
  const name = (id?: string) => (id ? (accounts.find((a) => a.id === id)?.name ?? 'deleted account') : '')
  const same = (x: unknown, m: Money) => isMoney(x) && x.id === m.id
  const save = async (m: Money) => {
    const ok = await store.save((l) => (l.some((x) => same(x, m)) ? l.map((x) => (same(x, m) ? m : x)) : [...l, m as unknown as MyAccount]) as MyAccount[])
    if (ok) setEditing('')
    return ok
  }
  const remove = (m: MoneyLine) => void store.save((l) => l.filter((x) => !same(x, m))).then((ok) => ok && setGone(m))
  return (
    <>
      <section aria-label="Add money" className={panel + ' !py-3'}><Entry accounts={accounts} saving={store.saving} onSave={save} /></section>
      {gone && <p role="status" className="flex items-center gap-3 text-sm text-neutral-300">Deleted the line of {day(gone.d)}, {cents(gone.amount)}.<button type="button" className={BUTTON} disabled={store.saving} onClick={() => void save(gone).then((ok) => ok && setGone(null))}>Undo</button></p>}
      {!lines.length ? <p className="text-sm text-neutral-300">No money typed in yet.</p> : <>
        <section aria-label="Totals by firm" className={panel + ' overflow-x-auto'}>
          <table className={TABLE}>
            <thead><tr>{['Firm', 'Accounts bought', 'Spent', 'Payouts', 'Received', 'Net'].map((h, i) => <th key={h} className={HEAD + (i ? 'text-right' : 'text-left')}>{h}</th>)}</tr></thead>
            <tbody>
              {[...firms, all].map((s, i) => (
                <tr key={s.firm} className={i === firms.length ? 'font-semibold text-neutral-50' : ''}>
                  <td className={TD}>{s.firm}</td><td className={TD + 'text-right'}>{s.accounts}</td><td className={TD + 'text-right'}>{cents(s.spent)}</td><td className={TD + 'text-right'}>{s.payouts}</td><td className={TD + 'text-right'}>{cents(s.received)}</td>
                  <td className={TD + 'text-right ' + tone(s.net)}>{cents(s.net)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        {curve.length > 1 && <section aria-label="Net over time" className={panel}>
          <h2 className="mb-2 text-sm font-medium text-neutral-200">Money in less money out, over time</h2>
          <ComposedChart responsive width="100%" height={220} data={everyDay(curve)} margin={CHART_MARGIN}>
            <CartesianGrid stroke={COLORS.grid} vertical={false} />
            {dateAxis(everyDay(curve))}
            {valueAxis(shortMoney, { domain: axis.domain, ticks: axis.ticks })}
            {tooltip((v) => cents(Number(v)))}
            {zeroLine()}
            <Line dataKey="net" name="Net" type="stepAfter" stroke={COLORS.strategy} strokeWidth={1.75} dot={false} isAnimationActive={false} />
          </ComposedChart>
        </section>}
        <section aria-label="Every line" className={panel + ' overflow-x-auto'}>
          <table className={TABLE}>
            <thead><tr>{['Day', 'Firm', 'Account', 'Kind', 'Amount', ''].map((h, i) => <th key={i} className={HEAD + (i === 4 ? 'text-right' : 'text-left')}>{h}</th>)}</tr></thead>
            <tbody>
              {[...lines].reverse().map((m) => editing === m.id ? (
                <tr key={m.id}><td colSpan={6} className={TD}><Entry old={m} accounts={accounts} saving={store.saving} onSave={save} onCancel={() => setEditing('')} /></td></tr>
              ) : (
                <tr key={m.id}>
                  <td className={TD + 'whitespace-nowrap'}>{day(m.d)}</td><td className={TD}>{m.firm}</td><td className={TD}>{name(m.account)}</td><td className={TD}>{KINDS[m.type]}</td>
                  <td className={TD + 'text-right whitespace-nowrap ' + (m.type === 'payout' ? 'text-emerald-300' : 'text-red-300')}>{m.type === 'payout' ? '+' : '−'}{cents(m.amount)}</td>
                  <td className={TD + 'text-right whitespace-nowrap'}>{m.auto ? <span className="text-xs text-neutral-400">from the account</span> : <span className="inline-flex gap-2"><button type="button" className={BUTTON} onClick={() => setEditing(m.id)}>Edit</button><button type="button" className={BUTTON} disabled={store.saving} onClick={() => remove(m)}>Delete</button></span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </>}
    </>
  )
}
