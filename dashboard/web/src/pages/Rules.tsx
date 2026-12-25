// The rules of the chosen account, and everything that was found in the log of the chosen strategy.
import type { ReactNode } from 'react'
import { cutFor, cutText, hasNews, day, pc, usd, useApp, type Plan } from '../app'
import { useCalc } from '../calc'
import { rulesOf } from '../prop'
import { blocked, cash, priceText, twoPays } from '../all-data'
import { CELL, Facts, HEAD, LINK, TABLE } from '../all-parts'
import { AsyncNotice, Panel } from '../components/ui'

type Line = readonly [string, ReactNode]
const n = (v: number) => v.toLocaleString('en-US'), trades = (v: number) => `${n(v)} trade${v === 1 ? '' : 's'}`, Bad = (p: { children: ReactNode }) => <span className="text-red-300">{p.children}</span>
/** The funded account's rules, read from design/funded.js so this page always shows what the calculations use. */
type Fund = { loss: number; scale: [number | null, number][]; caps: { c: number; s: number }; share: number; min: number; split: number; fee: number; best: number; cdays: number; sdays: number; sday: number }
type Fees = Record<'s' | 'n', { month: number; act: number }>
type Found = {
  off: number; zero: number; unstopped: number; rows: number; locked: number; first: number | null; half: number | null; bad: string[]; noStop: boolean; lock: string | null; perOf: { id: string; trades: number; est: number }[]; fund: Fund; fees: Fees
}
// Counted by the old log reader's own functions, as logTab in design/app.js does.
const READ = `{bad:PROPS(PLAN.flat),off:TR.filter(t=>Math.abs(t.p-(t.xp-t.ep)*t.s*t.w+costOf(t))>TICK/2).length,zero:TR.filter(t=>t.xd==t.d&&smin(t.xt)<=smin(t.et)).length,unstopped:TR.filter(t=>!stopOf(t)).length,rows:BADROWS.length,locked:LOCKN,
first:RSA.length?+RSA[0].slice(1):null,half:RSZ.length?+RSZ[0].slice(1):null,noStop:!!INFO.noStop,lock:INFO.lock||null,perOf:PERS.map(p=>{const T=TR.filter(t=>inPer(t.d,p.id));return{id:p.id,trades:T.length,est:T.filter(t=>t.est).length}}),fund:FUND,fees:FEES}`

const KEPT = '. Not counted now: "Quiet weeks" is set to one tiny trade'
function topstep(p: Plan, f: Fund, fees: Fees): { title: string; rows: Line[] }[] {
  const steps = f.scale.map(([, size], i) => (i ? `${size} from ${usd(f.scale[i - 1][0])}` : `${size} full contracts`))
  return [
    { title: `${p.name}, evaluation`, rows: [
      ['Target', `${usd(p.goal)} profit`], ['Loss floor', `${usd(p.loss)} below the best end-of-day balance, stops at the start balance`], ['Open losses', 'Can end the account during the day'],
      ['Consistency', `Best day at most ${pc(p.cons)} of the target, or the target rises`], ['Daily loss limit', 'Optional, $1,000. Counts open losses, closes the trade and ends the day, not the account'],
      ['Biggest size', `${p.nq} full or ${p.mnq} micro contracts`], ['Days', 'At least 2, no time limit'], ['Hours', `Everything closed by ${p.flat} New York time, never long and short together`],
      ['News', 'From 5 minutes before to 5 minutes after CPI, PPI, the jobs report, the Fed decision and its press conference: no new NQ, and at most 3 MNQ. Funded, 1 MNQ until $2,000 of profit. Open trades may stay'],
      ['Fees', `${usd(fees.s.month)} a month plus ${usd(fees.s.act)} activation, or ${usd(fees.n.month)} a month without activation`],
    ] },
    { title: 'Funded account', rows: [
      ['Loss floor', `${usd(f.loss)} below the best end-of-day balance, stops at $0. At $0 after a payout`], ['Biggest size', `${steps.join(', ')}. Ten times that in micros`],
      ['Standard payouts', `${f.sdays} days of ${usd(f.sday)} or more since the last payout, up to ${usd(f.caps.s)}`], ['Consistency payouts', `${f.cdays} trading days, best day at most ${pc(f.best)} of the profit since the last payout, up to ${usd(f.caps.c)}`],
      ['Every payout', `At most ${pc(f.share)} of the balance, at least ${usd(f.min)}, you keep ${pc(f.split)} less a ${usd(f.fee)} payout fee`], ['No trades', 'Closed after more than 30 calendar days without a trade. The evaluation stays open while it is paid' + (p.kept ? KEPT : '')],
    ] },
    { title: 'Left out', rows: [['Live account', 'Topstep decides when you move to one'], ['Doubled caps', 'An offer without an end date']] },
  ]
}
function vest(p: Plan): { title: string; rows: Line[] }[] {
  const $ = (v: number | undefined) => cash(v)
  return [
    { title: p.name, rows: [
      ['Price', `${$(p.fee)} once, gone if the account is lost`], ['Evaluation', `None. Profit counts from the first day. "Pass" here means the account earned its price back, which takes ${$(p.goal)} of profit`],
      ['Loss floor', `${$(p.loss)} below the start, at ${$(p.cap - p.loss)}. It never moves`], ['Open losses', 'Can end the account at any moment'], ['Consistency', 'No rule'], ['Daily loss limit', 'None. You can set your own'],
      ['Payouts', `Any day without an open trade, from $1, you keep ${pc(p.split)}. No cap, no minimum days`], ['Contract', 'NAS100-PERP. 1 MNQ here means $2 a point, so a position worth about two times the index price'],
      ['Biggest size', `${Number(p.mnq.toPrecision(6))} MNQ in this app, or less when the leverage is reached`],
      ['Leverage', `Up to ${p.lev} times. ${p.wlev} times from Friday 16:10 over the weekend and around CPI, PPI, NFP and FOMC, when a bigger position is cut`],
      ['Costs', `${((p.taker ?? 0) * 100).toFixed(4)}% of the position on each side, instead of the futures commission. Slippage comes on top`],
      ['Hours', "Sunday 18:00 to Friday 17:00. Overnight is allowed. Over the weekend a trade stays open but can't be closed"], ['Orders', "Placed by hand from the strategy's signals"], ['No trades', 'No rule found on its pages. Please check with the firm'],
    ] },
    { title: 'Left out or unknown', rows: [
      ['Funding', "Paid every hour between longs and shorts. It follows the gap between the perpetual and the index, so it can't be known from the log"], ['Prices', 'The log has futures prices. The perpetual can differ by up to 0.25% from the index'],
      ['News cuts', 'Not simulated. They matter above about 5 times leverage'], ['Countries', "No list found in Vest's documents. Check that your country is allowed"], ['Real money', 'Vest calls these accounts virtual. Payouts depend on the firm'],
    ] },
  ]
}

/** A researched plan, read from the same rules the calculations use. */
type Hit = { all: number; skipped: number; closed: number; smaller: number }
const HITS = `(({a,b})=>({a:a&&newsCount(s.per,a),b:b&&newsCount(s.per,b)}))(PLAN.id=='ts50'?{a:TSNEWS,b:{...TSNEWS,cap:1}}:(r=>({a:r?.news,b:r?.funded?.news}))(PLAN.rules&&Object.values(PLAN.rules)[0]))`
/** What following the news rules does to this strategy. */
function NewsPanel() {
  const { plan, set } = useApp(), got = useCalc<{ a: Hit | null; b: Hit | null }>(hasNews(plan) && set.news === '1' ? HITS : null)
  if (!hasNews(plan)) return null
  const say = (h: Hit) => [h.skipped && `${n(h.skipped)} not taken`, h.closed && `${n(h.closed)} closed just before`, h.smaller && `${n(h.smaller)} at the smaller size, not taken with full NQ`].filter(Boolean).join(', ') || 'None affected'
  const d = got.status === 'done' ? got.data : null, rows: Line[] = set.news === '0' ? [['Now', 'Ignored in every result. Change "Big news" on the left to follow the rules']]
    : !d ? [['Now', got.status === 'error' ? 'Could not be counted' : '…']]
      : [...(plan.instant ? [] : [[`Evaluation, ${n((d.a ?? d.b)!.all)} trades`, d.a ? say(d.a) : 'No rule'] as Line]), ...(d.b ? [[plan.instant ? `Of ${n(d.b.all)} trades` : 'Funded', say(d.b)] as Line] : []), ['How', 'No new trade in the forbidden minutes, and none made up later. An open trade is closed at the market price just before them when the firm wants no position. What the release did is never used']]
  return <Panel title="Trades around big news" subtitle="In the chosen years. Real release dates from the Fed, the labour office and others."><Facts label="Trades around big news" rows={rows} /></Panel>
}
function researched(p: Plan, pay: 's' | 'c', fee: 's' | 'n'): { title: string; rows: Line[] }[] {
  const r = rulesOf(p, pay, fee)!, f = r.funded, $ = (v: number) => cash(v), rounds = r.steps.length > 1, two = twoPays(p)
  const loss = (l: typeof r.loss, moved = false) => `${$(l.amount)} below ${l.type === 'static' ? `the start${moved ? '' : '. It never moves'}` : `the best ${l.type === 'eod' ? 'end-of-day balance' : 'balance of any moment, open profit included'}${l.lock === null ? '. It never stops following' : `, stops at ${l.lock ? `${$(l.lock)} above ` : ''}the start balance`}`}`
  const daily = (d: typeof r.daily) => (!d ? 'None. You can set your own' : `${$(d.amount)}. ${d.above ? 'Reaching it ends the day, or the account if that leaves it below the start' : d.hard ? 'Reaching it ends the account' : 'Reaching it closes the trade and ends the day, not the account'}`)
  const size = (nq: number, mnq: number) => `${[nq && `${nq} full`, mnq && `${mnq} micro`].filter(Boolean).join(' or ')} contract${nq + mnq === 1 ? '' : 's'}`
  const list = (a: number[], show: (v: number) => string) => {
    const same = a.filter((v, i) => v !== a[i - 1]).map((v) => ({ v, n: a.filter((x) => x === v).length }))
    return same.map(({ v, n }, i) => `${i ? 'then ' : ''}${show(v)}${n > 1 && i < same.length - 1 ? ` ${n} times` : ''}`).join(', ')
  }
  const fees = [...new Set((p.rules!.ns ? (['s', 'n'] as const) : [fee]).map((x) => rulesOf(p, pay, x)!))].map((x) => (x.price === null ? 'Price not public, please check at checkout' : `${priceText(x)}${x.reset === null ? '' : ` (a reset costs ${$(x.reset)})`}`))
  const step = (s: (typeof r.steps)[number]) => [`${$(s.target)} profit`, s.days > 1 ? `at least ${s.days} trading days` : '', s.cons ? `best day at most ${pc(s.cons)} of the profit` : '', s.max ? `at most ${s.max} calendar days` : ''].filter(Boolean).join(', ')
  const each: Line[] = [['Loss floor', loss(r.loss)], ['Daily loss limit', daily(r.daily)], ['Biggest size', size(r.nq, r.mnq)]]
  const need = f && [f.days && `${f.days} ${f.dayMin ? `days of ${$(f.dayMin)} or more` : `trading day${f.days === 1 ? '' : 's'}`}`, f.wait && `${f.wait} calendar day${f.wait === 1 ? '' : 's'} after the first trade or the last payout`, f.first > 1 && `${$(f.first)} of profit${f.later !== f.first && f.later > 1 ? `, later ${$(f.later)}` : ' since the last payout'}`].filter(Boolean)
  const ends = f && [f.most && `after ${f.most} payouts`, f.total && `after ${$(f.total)} of payouts`, f.live && `after a day of ${$(f.live)}, then a live account follows`, f.endGross && `at ${$(f.endGross)} of profit, payouts included`].filter(Boolean)
  return [
    { title: `${p.name}, ${p.instant ? 'account' : 'evaluation'}`, rows: [
      ...(p.instant ? [['Evaluation', `None, the account is funded at once. "Pass" here means its profit covers the price, which takes ${$(p.goal)}. Taking that out has its own rules, see below`] as Line] : r.steps.map((s, i): Line => [rounds ? `Round ${i + 1}` : 'Target', step(s)])),
      ...(rounds ? [['Between rounds', 'Every round starts again at the first balance'] as Line] : []), ...(p.instant ? [] : each),
      ['Hours', p.flat ? `Everything closed by ${p.flat} New York time` : 'Overnight is allowed'], ['No trades', p.idle! + (p.kept ? KEPT : '')],
      ['Price', fees.join(', or ')], p.comm ? ['Commission', `$${p.comm[0].toFixed(2)} for buying and selling one NQ, $${p.comm[1].toFixed(2)} for one MNQ`] as Line : ['Costs', `${((p.taker ?? 0) * 100).toFixed(4)}% of the position on each side, instead of the futures commission. Slippage comes on top`] as Line, ...(p.lev ? [['Leverage', `Up to ${p.lev} times, ${p.wlev} times over a weekend`], ['Contract', 'NAS100-PERP. 1 MNQ here means $2 a point']] as Line[] : []), ['News', !p.news ? 'No rule found, please check with the firm' : /^allowed$/i.test(p.news) ? 'Trading during news is allowed' : `${p.news[0].toUpperCase() + p.news.slice(1).replace(/\.$/, '')}`],
    ] },
    r.fixed || !f ? { title: 'After the last round', rows: [['Payout', r.fixed ? `${$(r.fixed)}, a fixed amount. There is no funded account` : 'Not found']] } : { title: `${p.instant ? 'Rules and payouts' : 'Funded account'}${two ? `, ${pay === 'c' ? 'consistency' : 'standard'} payouts` : ''}`, rows: [
      ['Loss floor', loss(f.loss, f.floor !== null) + (f.floor === null ? '' : `. After a payout it is at ${f.floor ? `${$(f.floor)} above ` : ''}the start and stays there`)], ['Daily loss limit', daily(f.daily)],
      ['Biggest size', f.scale.map(([, nq, mnq], i) => size(nq, mnq) + (i ? ` from ${$(f.scale[i - 1][0]!)}` : '')).join(', ') + (f.scale.length > 1 ? ' of profit in the account' : '')],
      ['Before a payout', need!.length ? need!.join(', ') : 'Nothing, any day in profit'],
      ...(f.cons ? [['Consistency', `Best day at most ${list(f.cons, (v) => pc(v))} of the profit ${f.basis === 'life' ? 'since the start, payouts included' : 'since the last payout'}${f.basis === 'bestlife' ? '. The best day since the start counts' : ''}`] as Line] : []),
      ['Every payout', [`At least ${$(f.min)}`, f.cap ? `up to ${list(f.cap, $)}` : 'no cap', f.share < 1 ? `at most ${pc(f.share)} of the profit in the account` : '', f.fresh ? `at least ${pc(f.fresh)} of it new profit` : ''].filter(Boolean).join(', ')],
      ...(f.buffer ? [['Has to stay in', `${$(f.buffer)} above the start`] as Line] : f.share >= 1 ? [['Left in', `Everything may be taken out. The calculations leave ${$(f.loss.amount / 2)} above the floor, or the account would be lost at once`] as Line] : []),
      ...(f.gross ? [['Payouts and the floor', 'A payout does not lower the best balance the floor follows'] as Line] : []),
      ['You keep', f.tiers ? f.tiers.map(([to, q], i) => `${pc(q)} ${to === null ? `above ${$(f.tiers![i - 1][0]!)}` : `of profit up to ${$(to)}`}`).join(', ') : pc(f.split)],
      ...(f.fee ? [['Payout fee', `${$(f.fee)} for each payout, taken off in every result`] as Line] : []), ...(f.dayCap ? [['Profit per day', `Only ${$(f.dayCap)} a day counts`] as Line] : []),
      ...(ends!.length ? [['Ends', ends!.join(', or ')] as Line] : []),
    ] },
  ]
}

export default function Rules() {
  const { info, plan, set, change } = useApp(), f = info.facts, i = info.inst, c = info.cost
  const state = useCalc<Found>(READ), d = state.status === 'done' && !state.busy ? state.data : null
  const wrong = d?.bad ?? blocked(info, plan), wait = <span className="text-neutral-500">…</span>, half = d?.half, first = d?.first
  const micro = (c as { micro?: number }).micro, slip = 2 * c.ticks * i.tick * i.point
  const log: Line[] = [
    ['Trades', `${n(f.trades)}, from ${day(info.first)} to ${day(info.last)}`],
    ...(info.end !== info.last ? [['Covered until', day(info.end)] as Line] : []),
    ['Contract', `${i.code}, $${i.point} a point, ${i.tick} point steps${i.micro ? `. Micro: ${i.micro}` : ', no micro'}`],
    ['Commission', `$${c.fee.toFixed(2)} for buying and selling one ${i.code}${i.micro && micro ? `, $${micro.toFixed(2)} for one ${i.micro}` : ''}${plan.taker || (plan.comm && plan.comm[0] !== c.fee) ? '. The $100,000 account pays this, not this prop plan' : ''}`],
    ['Slippage', `${c.ticks} tick${c.ticks === 1 ? '' : 's'} a side, $${slip.toFixed(2)} per ${i.code}${i.micro ? ` and $${(slip / 10).toFixed(2)} per ${i.micro}` : ''}${c.limit ? `. None on an exit at "${c.limit}"` : ''}`],
    ['Prices match results', d ? (d.off ? <Bad>{trades(d.off)} off from exit minus entry minus costs</Bad> : 'All') : wait],
    ['Estimated prices', f.est ? trades(f.est) : 'None marked in the log'],
    ['Overlapping trades', !f.over ? 'None' : f.joint ? `${n(f.over)}. Their open losses are counted together` : <Bad>{n(f.over)}, but the prop rules are checked one trade at a time</Bad>],
    ['Long and short at once', f.hedged ? <Bad>{trades(f.hedged)}</Bad> : 'Never'],
    ['Unreadable rows', f.unreadable ? <Bad>{n(f.unreadable)}, left out</Bad> : 'None'],
    ...(d?.zero ? [['Same minute', `${trades(d.zero)} with entry and exit in the same minute`] as Line] : []),
    ['Usable on props', wrong.length ? <><Bad>No: {wrong.join(', ')}.</Bad> {plan.name} {plan.flat ? `closes everything at ${plan.flat} New York time` : 'allows trades overnight'}{f.hedged ? ' and does not allow long and short together' : ''}. The pass chances assume these trades may run on</> : !plan.flat ? `Yes on ${plan.name}, with orders placed by hand` : `Yes, going by its trades: all closed by ${plan.flat}, never long and short together`],
    ['Overnight', f.held ? `${f.held === f.trades ? 'Every trade' : trades(f.held)} held past the end of the day${f.nights > 1 ? `, up to ${f.nights} nights` : ''}` : 'Never held'],
    ...(f.atNight ? [['Outside the session', `${trades(f.atNight)} open before 09:30`] as Line] : []),
    ['Worst open loss', f.hasMae ? 'Given for every trade' : <Bad>Not in the log. Open losses can end an account, so pass chances are too high</Bad>],
    ['Best open profit', f.hasMfe ? 'Given for every trade' : 'Not in the log'],
    ['Stops', !d ? wait : !d.unstopped ? <>Given for every trade{f.trails ? ', and they move' : ''}. {first == null ? 'They are too wide for risk per trade on this plan' : <>Risk per trade works from {cash(first)} here.{half !== first && ` Below ${half == null ? cash(1500 * plan.k) : cash(half)}, more than half of the trades in some years are left out, because one ${i.micro || i.code} already risks more`}</>}</>
      : d.unstopped < f.trades ? <Bad>Not in the log for {trades(d.unstopped)}. Risk per trade is off</Bad> : <Bad>{d.noStop ? 'This strategy has no stop, so a loss has no limit. Risk per trade is off' : 'Not in the log. Risk per trade and stop lines are off'}</Bad>],
    ['Versions tried', info.tried ? `${n(info.tried)} before this one was picked` : 'Not in the log'],
    ...(d?.lock ? [['Locked data', `${day(d.lock)} and later is never loaded${d.locked ? `, ${trades(d.locked)} left out` : ''}`] as Line] : []),
  ]
  const rules = plan.rules ? researched(plan, set.pay, set.fee) : plan.inst ? vest(plan) : d ? topstep(plan, d.fund, d.fees) : null
  const cut = cutFor(plan, info), at = cutText(cut.levels)
  if (rules && cut.levels.length) rules[0].rows.push(['Cut winners', cut.why ? 'Not available, the log has no best open profit for every trade' : set.cut === '1' ? `On. Once a day has made ${at}, the open trade is closed there with a limit order and no more trades are taken that day. Evaluation only: funded accounts and payouts are not cut` : `Off. The sidebar can stop each day of the evaluation at ${at}`])
  return (
    <div className="grid items-start gap-4 p-5 lg:grid-cols-2">
      <div className="min-w-0 space-y-4">
        {rules ? rules.map((g) => <Panel key={g.title} title={g.title}><Facts label={g.title} rows={g.rows} /></Panel>).concat(<NewsPanel key="news" />) : <AsyncNotice state={state.status === 'done' ? { status: 'loading' } : state} what="the rules" errorTitle="The rules could not be loaded" />}
        {!!plan.notes?.length && <Panel title="Notes" subtitle="What is unclear or read strictly."><ul className="space-y-2 text-neutral-300">{plan.notes.map((t) => <li key={t}>{t}</li>)}</ul></Panel>}
        {!!plan.sources?.length && <Panel title="Sources" subtitle="The firm's own pages."><ul className="space-y-1">{plan.sources.map((u) => <li key={u} className="truncate"><a className={LINK} href={u} title={u} target="_blank" rel="noreferrer">{u.replace(/^https?:\/\/(www\.)?/, '')}</a></li>)}</ul></Panel>}
        <p className="text-xs text-neutral-400">Rules checked on December 23, 2026. Firms change them often, so look again before you buy.</p>
      </div>
      <div className="min-w-0 space-y-4">
        <Panel title={`Log of ${info.name}`} subtitle="Counted in the log itself, nothing is guessed.">
          {state.status === 'error' && <AsyncNotice state={state} what="" errorTitle="Part of the log could not be checked" />}
          <Facts label="Report on the log" rows={log} />
        </Panel>
        <Panel title="Periods" subtitle="Click one to use it on every page.">
          <table className={TABLE}>
            <thead><tr><th className={HEAD + 'text-left !pl-0'}>Years</th><th className={HEAD + 'text-right'}>Trades</th><th className={HEAD + 'text-right !pr-0'}>On estimated prices</th></tr></thead>
            <tbody>{info.periods.map((p) => {
              const q = d?.perOf.find((x) => x.id === p.id)
              return (
                <tr key={p.id} aria-current={p.id === set.per || undefined}>
                  <td className={CELL + '!pl-0'}><button type="button" className={'text-left underline decoration-neutral-600 underline-offset-4 hover:text-neutral-50 ' + (p.id === set.per ? 'font-semibold text-neutral-50' : 'text-neutral-300')} onClick={() => change({ per: p.id })}>{p.name}</button>{p.id === info.unseen && <span className="text-neutral-400"> (not used to build it)</span>}</td>
                  <td className={CELL + 'text-right'}>{q ? n(q.trades) : wait}</td><td className={CELL + 'text-right !pr-0'}>{q ? (q.est ? n(q.est) : '—') : wait}</td>
                </tr>
              )
            })}</tbody>
          </table>
        </Panel>
        {info.notes.length > 0 && <Panel title="Notes and warnings" subtitle="Written when the log was made."><Facts label="Notes" rows={info.notes} /></Panel>}
      </div>
    </div>
  )
}
