// The money you typed in, with the payouts of funded accounts, and what it adds up to.
import type { Plan } from './app'
import { rulesOf } from './prop'
import type { MyAccount } from './my-account'

export const KINDS = { evaluation: 'Account bought', monthly: 'Monthly fee', reset: 'Reset', activation: 'Activation', payout: 'Payout', other: 'Other cost' } as const
export type Kind = keyof typeof KINDS
/** Kept in the list of accounts as kind 'money', so the account code leaves it alone. amount is always positive: a payout came in, everything else went out. */
export type Money = { id: string; kind: 'money'; d: string; firm: string; account?: string; type: Kind; amount: number }
/** auto: a payout entered on a funded account. It is read from there and never stored twice. */
export type Line = Money & { auto?: true }

export const isMoney = (x: unknown): x is Money => {
  const m = x as Money | null
  return !!m && typeof m === 'object' && m.kind === 'money' && typeof m.d === 'string' && /^\d{4}-\d\d-\d\d$/.test(m.d) && Number.isFinite(m.amount) && m.type in KINDS
}
/** The payouts on funded accounts as lines. firmOf: the firm of an account's plan. */
export const fromAccounts = (accounts: MyAccount[], firmOf: (a: MyAccount) => string): Line[] =>
  accounts.flatMap((a) => (Array.isArray(a.funded?.payouts) ? a.funded.payouts : []).flatMap((p, i): Line[] =>
    Number.isFinite(p.got) && /^\d{4}-\d\d-\d\d$/.test(p.d) ? [{ id: `pay:${a.id}:${i}`, kind: 'money', d: p.d, firm: firmOf(a), account: a.id, type: 'payout', amount: p.got, auto: true }] : []))

/** Typed lines win: a payout typed in for the same account and day replaces the one read from the account. Oldest first. */
export function ledger(list: unknown[], accounts: MyAccount[], firmOf: (a: MyAccount) => string): Line[] {
  const typed = list.filter(isMoney), free = typed.filter((m) => m.type === 'payout' && m.account)
  const auto = fromAccounts(accounts, firmOf).filter((p) => {
    const i = free.findIndex((m) => m.account === p.account && m.d === p.d)
    if (i < 0) return true
    free.splice(i, 1)
    return false
  })
  return [...typed, ...auto].sort((a, b) => a.d.localeCompare(b.d))
}

/** The stored list without this account. The money of its payouts stays, as typed lines of their own. Everything else is kept as it is. */
export function removeAccount<T>(list: T[], account: MyAccount, firm: string): (T | Money)[] {
  const kept = ledger(list, [account], () => firm).filter((m) => m.auto).map(({ auto: _auto, ...m }): Money => m)
  return [...list.filter((x) => (x as { id?: string } | null)?.id !== account.id), ...kept]
}

export type Sum = { firm: string; spent: number; received: number; net: number; accounts: number; payouts: number }
const add = (s: Sum, m: Line) => {
  if (m.type === 'payout') { s.received += m.amount; s.payouts++ } else { s.spent += m.amount; if (m.type === 'evaluation') s.accounts++ }
  s.net = s.received - s.spent
}
const zero = (firm: string): Sum => ({ firm, spent: 0, received: 0, net: 0, accounts: 0, payouts: 0 })
export function totals(lines: Line[]): { firms: Sum[]; all: Sum } {
  const by = new Map<string, Sum>(), all = zero('All firms')
  for (const m of lines) {
    let s = by.get(m.firm)
    if (!s) by.set(m.firm, (s = zero(m.firm)))
    add(s, m)
    add(all, m)
  }
  return { firms: [...by.values()].sort((a, b) => a.firm.localeCompare(b.firm)), all }
}
/** Money in less money out, after each day with a line. */
export function netLine(lines: Line[]): { date: string; net: number }[] {
  let net = 0
  const out: { date: string; net: number }[] = []
  for (const m of [...lines].sort((a, b) => a.d.localeCompare(b.d))) {
    net += m.type === 'payout' ? m.amount : -m.amount
    if (out.at(-1)?.date === m.d) out.at(-1)!.net = net
    else out.push({ date: m.d, net })
  }
  return out
}
/** The same with every calendar day in between, so the graph is true to time. */
export const everyDay = (line: { date: string; net: number }[]) => line.flatMap((x, i) => {
  const from = Date.parse(x.date), n = i + 1 < line.length ? Math.round((Date.parse(line[i + 1].date) - from) / 864e5) : 1
  return Array.from({ length: Math.max(1, n) }, (_, k) => ({ date: new Date(from + k * 864e5).toISOString().slice(0, 10), net: x.net }))
})

/** What the plan charges for this kind, to fill the field. Your own figure always wins. null: not known. */
export function feeHint(plan: Plan | undefined, type: Kind, pay = 's', fee = 's'): number | null {
  if (!plan) return null
  const r = rulesOf(plan, pay, fee)
  if (!r) return type === 'evaluation' && plan.inst ? (plan.fee ?? null) : null
  return type === 'evaluation' ? r.price : type === 'monthly' ? (r.monthly ? r.price : null) : type === 'reset' ? r.reset : type === 'activation' ? r.act || null : null
}
