// Smart settings: five picks out of every combination, each checked in another period. The search itself is in prop-money.ts.
import { useEffect, useState } from 'react'
import { cutFor, cutText, pc, sizeName, useApp } from '../app'
import { smartKey, smartKnown, smartSettings, type Funded, type MoneyTerms, type SmartPick, type SmartResult, type SmartSet, type Year } from '../prop-money'
import { cash } from '../prop-terms'
import { sizesFor } from './Sidebar'
import { Muted, Panel } from './ui'

export function Smart(props: { funded: Funded; terms: MoneyTerms; onApply: (p: SmartPick) => void }) {
  const { set, plan, info, period } = useApp(), { funded, terms } = props, $ = cash(plan), evaluation = !plan.inst && !plan.instant
  const cut = cutFor(plan, info), search = smartKey(set), key = search + JSON.stringify([set.sz, set.stop, set.pay, set.fee, set.cut, funded])
  const [wanted, want] = useState(''), [step, setStep] = useState(0), [got, setGot] = useState<{ key: string; search: string; r: SmartResult | string } | null>(null)
  const on = wanted === search || smartKnown(set)
  useEffect(() => {
    if (!on) return
    let live = true
    smartSettings({ set, funded, plan, info, period, risks: sizesFor(info, plan).risk, tick: (f) => live && setStep(f), alive: () => live })
      .then((r) => { if (live && r) setGot({ key, search, r }) }, (e: Error) => live && setGot({ key, search, r: e.message }))
    return () => { live = false }
    // Everything used above is part of the key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, on])

  const r = got?.search === search ? got.r : null
  if (!r || typeof r === 'string')
    return (
      <Panel title="Smart settings" subtitle={`Tries every size, daily limit and payout choice of this plan on this period${cut.why ? '' : ', each with winners cut and without'}, after fees, and picks the best for five goals.`}>
        {typeof r === 'string' ? <Muted>{r}</Muted> : on ? (
          <div role="status" className="max-w-md text-sm text-neutral-400">
            Trying every combination, {Math.round(step * 100)}%
            <div className="mt-2 h-1 bg-neutral-800"><div className="h-full bg-neutral-300" style={{ width: `${step * 100}%` }} /></div>
          </div>
        ) : <button type="button" className="rounded-md border border-neutral-600 px-3 py-1 text-sm text-neutral-100 transition-colors hover:border-neutral-400 hover:bg-neutral-800" onClick={() => { setStep(0); want(search) }}>Find the best settings</button>}
      </Panel>
    )
  const size = (z: string) => sizeName(z, info.inst.micro, info.inst.code), named = (list: { id: string; name: string }[], id: string) => (list.length > 1 ? list.find((x) => x.id === id)?.name : undefined)
  const wait = (v: number) => (v > 365 ? 'over a year' : `${Math.round(v)} days`), dim = 'text-xs text-neutral-400'
  const row = (title: string, why: string, s: SmartSet, f: Funded, y: Year, c: { pass: number; days: number | null }, other: number | null, use?: () => void) => {
    const later = f.fz === 'same' ? s.sz : f.fz, used = funded.fz === 'same' ? set.sz : funded.fz
    const inUse = s.sz === set.sz && (!terms.ownFundedSize || later === used) && s.stop === set.stop && f.when === funded.when && (terms.payouts.length < 2 || s.pay === set.pay) && (terms.fees.length < 2 || s.fee === set.fee) && (!!cut.why || s.cut === set.cut)
    return (
      <tr key={title} className="border-t border-neutral-800 align-top">
        <td><span className="text-neutral-100">{title}</span><br /><span className={dim}>{why}</span>
          {use && <div className="mt-1">{inUse ? <span className={dim}>in use now</span> : <button type="button" onClick={use} className="rounded border border-neutral-600 px-2 text-xs text-neutral-100 hover:border-neutral-400 hover:bg-neutral-800">Use this</button>}</div>}
        </td>
        <td>{size(s.sz)}{terms.ownFundedSize && later !== s.sz && `, then ${size(later)}`}<br />
          <span className={dim}>{s.stop === '0' ? 'no daily limit' : `${$(Number(s.stop))} daily limit`}, {named(terms.payouts, s.pay) ? `${named(terms.payouts, s.pay)!.toLowerCase()} ` : 'payout '}{named(terms.timing, f.when)}<br />{named(terms.fees, s.fee)}{!cut.why && s.cut === '1' && <><br />winners cut at {cutText(cut.levels)} a day</>}</span></td>
        {evaluation && <td className="text-right">{pc(c.pass)}<br /><span className={dim}>{c.days === null ? 'none' : `${Math.round(c.days * 10) / 10} ${c.days === 1 ? 'day' : 'days'}`}</span></td>}
        <td className={'text-right font-medium ' + (y.avg < 0 ? 'text-red-300' : 'text-emerald-300')}>{$(y.avg)}</td>
        <td className="text-right">{y.pays.toFixed(1)}<br /><span className={dim}>{y.buys.toFixed(1)} bought</span></td>
        <td className="text-right">{wait(y.fast)}</td>
        <td className="text-right">{pc(y.lost)}</td>
        {r.other && <td className={'text-right ' + ((other ?? 0) < 0 ? 'text-red-300' : 'text-emerald-300')}>{$(other)}</td>}
      </tr>
    )
  }
  return (
    <Panel title="Smart settings" subtitle={`${r.n.toLocaleString('en-US')} combinations tried on ${period.name}, after fees${cut.why ? '' : ', half of them with winners cut'}. A size only wins if the sizes next to it do well too. The best of so many always looks better than it will be${r.other ? `, so trust a pick more when ${r.other} is good as well` : '. There is no other period to check it in'}.${cut.why ? '' : ' Trying twice as many makes the best look better by luck.'}`}>
      <div className={'overflow-x-auto transition-opacity ' + (got!.key === key ? '' : 'opacity-50')}>
        <table className="w-full min-w-[37rem] text-sm text-neutral-200 [&_td]:py-2 [&_td]:pr-4 [&_td:last-child]:pr-0 [&_th]:pr-4 [&_th]:pb-1.5 [&_th]:align-bottom [&_th]:text-xs [&_th]:font-normal [&_th]:text-neutral-400">
          <thead><tr>
            <th className="text-left">Goal</th><th className="text-left">{terms.ownFundedSize ? 'Evaluation, then funded' : 'Settings'}</th>{evaluation && <th className="text-right">Pass,<br />median days</th>}<th className="text-right">Average year</th><th className="text-right">Payouts a year</th><th className="text-right">First payout</th><th className="text-right">Losing years</th>
            {r.other && <th className="max-w-28 text-right">Average year in {r.other}</th>}
          </tr></thead>
          <tbody>
            {row('Yours now', 'to compare', set, funded, r.now, r.nowChance, r.nowOther)}
            {r.picks.map((p) => row(p.title, p.why, p.set, p.funded, p.year, p.chance, p.other, () => props.onApply(p)))}
          </tbody>
        </table>
      </div>
      {!cut.why && <p className="mt-2 text-xs text-neutral-400">A pick cuts winners only when that is over 2% better at its goal than the best setting without, which is simpler.</p>}
    </Panel>
  )
}
