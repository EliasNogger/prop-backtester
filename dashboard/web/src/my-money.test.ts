// The money adds up, a payout is counted once, and nothing stored is lost on the way.
import { expect, it } from 'vitest'
import type { Plan } from './app'
import { accountsIn } from './components/my-data'
import type { MyAccount } from './my-account'
import { everyDay, feeHint, isMoney, ledger, netLine, removeAccount, totals, type Money } from './my-money'
import { TS50 } from './my-funded'
import plans from './plans.test.json'

const line = (id: string, d: string, type: Money['type'], amount: number, more: Partial<Money> = {}): Money => ({ id, kind: 'money', d, firm: 'Topstep', type, amount, ...more })
const account = { id: 'a', name: 'A', plan: 'ts50', log: [], stage: 'funded', funded: { payouts: [{ d: '2026-02-02', amt: 800, got: 690 }, { d: '2026-03-02', amt: 500, got: 420 }] } } as unknown as MyAccount
const stored: unknown[] = [
  // An account from before there was a stage or money, one with a field nobody knows, money, an entry of another kind, and rubbish.
  { id: 'old', name: 'Old', plan: 'ts50', s: 'x', balance: 50000, log: [] },
  { ...account, extra: { keep: true } },
  line('1', '2026-01-05', 'evaluation', 49, { account: 'a' }),
  line('2', '2026-01-20', 'activation', 149),
  line('3', '2026-02-02', 'payout', 700, { account: 'a' }),
  line('4', '2026-02-05', 'monthly', 49, { firm: 'MFFU' }),
  { id: 'z', kind: 'later-thing', d: '2026-01-01' },
  { id: 'bad', kind: 'money', d: '?', amount: 'x' },
  null,
]

it('sums by hand, the typed payout wins and nothing is counted twice', () => {
  const lines = ledger(stored, accountsIn(stored as MyAccount[]), () => 'Topstep')
  // 690 is replaced by the typed 700 of the same account and day; 420 is read from the account.
  expect(lines.filter((l) => l.type === 'payout').map((l) => [l.amount, !!l.auto])).toEqual([[700, false], [420, true]])
  const { firms, all } = totals(lines)
  expect(firms).toEqual([{ firm: 'MFFU', spent: 49, received: 0, net: -49, accounts: 0, payouts: 0 }, { firm: 'Topstep', spent: 198, received: 1120, net: 922, accounts: 1, payouts: 2 }])
  expect([all.spent, all.received, all.net, all.accounts, all.payouts]).toEqual([247, 1120, 873, 1, 2])
  expect(netLine(lines)).toEqual([{ date: '2026-01-05', net: -49 }, { date: '2026-01-20', net: -198 }, { date: '2026-02-02', net: 502 }, { date: '2026-02-05', net: 453 }, { date: '2026-03-02', net: 873 }])
})

it('old data loads and every unknown entry is kept', () => {
  const list = accountsIn(stored as MyAccount[])
  expect(list.map((a) => a.id)).toEqual(['old', 'a'])
  expect([list[0].stage, list[0].funded]).toEqual([undefined, undefined])
  expect(stored.filter(isMoney).map((m) => m.id)).toEqual(['1', '2', '3', '4'])
  // Deleting an account keeps every other entry as it was, and the payout that was only on the account.
  const next = removeAccount(stored, account, 'Topstep')
  expect(next.slice(0, -1)).toStrictEqual(stored.filter((x) => (x as { id?: string } | null)?.id !== 'a'))
  expect(next.at(-1)).toEqual(line('pay:a:1', '2026-03-02', 'payout', 420, { account: 'a' }))
  expect(totals(ledger(next, [], () => '')).all.net).toBe(873)
})

it('suggested fees come from the plan', () => {
  const top = { id: 'ts50', rules: TS50 } as unknown as Plan, vest = { id: 'vest500', inst: 1, fee: 5 } as unknown as Plan
  expect((['evaluation', 'monthly', 'reset', 'activation', 'payout'] as const).map((k) => feeHint(top, k))).toEqual([49, 49, 49, 149, null])
  expect([feeHint(top, 'evaluation', 's', 'n'), feeHint(top, 'activation', 's', 'n'), feeHint(vest, 'evaluation'), feeHint(vest, 'reset'), feeHint(undefined, 'reset')]).toEqual([95, null, 5, null, null])
  const p = (plans as unknown as Plan[]).find((x) => x.rules && Object.values(x.rules)[0].reset !== null)!
  expect(feeHint(p, 'reset')).toBe(Object.values(p.rules!)[0].reset)
})
it('the graph has every calendar day, over a clock change too', () => {
  const v = everyDay([{ date: '2026-03-06', net: -49 }, { date: '2026-03-10', net: 100 }])
  expect(v.map((x) => [x.date, x.net])).toEqual([['2026-03-06', -49], ['2026-03-07', -49], ['2026-03-08', -49], ['2026-03-09', -49], ['2026-03-10', 100]])
})
