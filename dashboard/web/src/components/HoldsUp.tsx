// The settings in use in every separate period, against the same without the switches.
import { useEffect, useState } from 'react'
import { cutFor, pc, usd, useApp, wholeDays, type Period, type Settings } from '../app'
import { once } from '../api'
import { calc } from '../calc'
import { evaluate, evaluationKey, TOO_FEW } from '../hooks'
import { doubts, plainOf, RULE, separatePeriods, side, spanDays, switchesOn, verdict, type Result, type Side } from '../holds'
import { COLORS } from '../theme'
import { useTerms } from './prop-parts'
import { Panel } from './ui'

const kept = new Map<string, Result>()
/** Lets the page draw and answer between two periods. */
const rest = () => new Promise<void>((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok() }; c.port2.postMessage(0) })

/** One result for every period, filled in one at a time. */
function useResults(periods: Period[]) {
  const { set, plan } = useApp(), [, draw] = useState(0), [error, setError] = useState('')
  const at = (p: Period) => ({ ...set, per: p.id, acc: 'prop' as const })
  const id = (s: Settings) => JSON.stringify([evaluationKey(s), evaluationKey(plainOf(s))])
  const key = JSON.stringify(periods.map((p) => id(at(p))))
  useEffect(() => {
    let live = true
    const one = (s: Settings) => once(evaluationKey(s), () => evaluate(s, plan)).then(
      (d) => ({ n: d.sum.n, side: { pass: d.sum.pass, flip: d.flip.pass, open: d.sum.open, days: d.sum.days } }),
      (e: Error) => { if (e.message !== TOO_FEW) throw e; return { n: 0, side: null } },
    )
    const fill = async () => {
      for (const p of periods) {
        const s = at(p)
        if (kept.has(id(s))) continue
        await rest()
        if (!live) return
        const now = await one(s)
        await rest()
        const plain = switchesOn(s).length ? await one(plainOf(s)) : now
        const est = await calc<number>(s, '(()=>{const T=TR.filter(t=>inPer(t.d,s.per));return T.length?T.filter(t=>t.est).length/T.length:0})()')
        kept.set(id(s), { n: Math.min(now.n, plain.n), est, now: now.side, plain: plain.side })
        if (!live) return
        draw((n) => n + 1)
      }
    }
    setError('')
    fill().catch((e: Error) => live && setError(e.message))
    return () => { live = false }
    // The key says which settings and periods these are.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return { results: periods.map((p) => kept.get(id(at(p)))), error }
}

const COLS = 'grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)_5.75rem_5rem_3rem_2.75rem] items-center gap-x-2.5 @4xl:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_6.5rem_6.5rem_4rem_3.5rem] @4xl:gap-x-4'
const days = (v: number) => (Number.isFinite(v) ? wholeDays(v) : 'none')

export default function HoldsUp() {
  const { set, plan, info } = useApp(), t = useTerms(), periods = separatePeriods(info)
  // Cutting winners does nothing where the plan or the log does not allow it.
  const real: Settings = cutFor(plan, info).why ? { ...set, cut: '0' } : set
  const on = switchesOn(real), { results, error } = useResults(periods)
  const name = (k: keyof Settings) => (k === 'stop' ? `the ${usd(Number(set.stop))} daily limit` : k === 'cut' ? 'cutting winners' : `the "${k}" switch`)
  const what = on.map(name).join(' and '), chance = plan.inst ? 'chance to earn the price back' : plan.instant ? 'chance to cover the price' : 'pass chance'
  const rows = periods.map((p, i) => ({ p, r: results[i], doubt: results[i] ? doubts(spanDays(info, p), results[i]!) : [] }))
  const done = rows.every((x) => x.r), say = done ? verdict(rows.filter((x) => !x.doubt.length).map((x) => x.r!), what, chance, on.length > 1) : ''
  return (
    <Panel title="Does it hold up?" subtitle={`The same ${on.length ? 'settings' : 'strategy, plan and size'} in every separate period of this strategy, whatever the period in the sidebar.`}>
      <p role="status" className={'mb-3 text-base font-medium ' + (done ? 'text-neutral-50' : 'text-neutral-400')}>{error ? '' : done ? say : `Working through ${periods.length} periods…`}</p>
      {error && <p role="alert" className="mb-3 text-sm text-red-300">{error}</p>}
      <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-neutral-400">
        {on.length > 0 && <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-full border border-neutral-300" />Plain: {on.length > 1 ? 'no switches' : on[0] === 'stop' ? 'no own daily limit' : on[0] === 'cut' ? 'winners not cut' : 'switch off'}</li>}
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-neutral-400" />{on.length ? 'As set now' : t.Good}</li>
        <li className="flex items-center gap-1.5"><span className="h-3 border-l-2 border-neutral-500" />Coin flip</li>
        <li>Green or red: {RULE.points} points or more {on.length ? 'better or worse than plain' : 'above or below the coin flip'}</li>
      </ul>
      <div className="@container max-w-[80rem] text-xs">
        <div className={COLS + ' border-b border-neutral-700 pb-1 text-neutral-400'}>
          <span>Period</span>
          <span className="relative block h-4">{[0, 25, 50, 75, 100].map((v) => <span key={v} className="absolute bottom-0" style={{ left: `${v}%`, transform: `translateX(-${v}%)` }}>{v}%</span>)}</span>
          <span className="text-right">{t.Good}{on.length ? <><br />set / plain</> : ''}</span>
          <span className="text-right">Days to pass{on.length ? <><br />set / plain</> : ''}</span>
          <span className="text-right">Coin flip</span>
          <span className="text-right">Start days</span>
        </div>
        {rows.map(({ p, r, doubt }) => <Line key={p.id} name={p.name} r={r} doubt={doubt} compare={on.length > 0} good={t.Good} />)}
      </div>
      <p className="mt-2 max-w-[100ch] text-xs text-neutral-500">Not counted: periods under a year, under {RULE.days} start days (no figures shown), with {pc(RULE.est)} or more of the trades on estimated prices, or with {pc(RULE.open)} or more of the accounts still open. Differences under {RULE.points} points are noise, as neighbouring start days share most trades. Days to pass are medians of trading days.</p>
    </Panel>
  )
}

function Line({ name, r, doubt, compare, good }: { name: string; r?: Result; doubt: string[]; compare: boolean; good: string }) {
  const now = r?.now, plain = r?.plain, shown = !!(r && now && plain && r.n >= RULE.days), faint = doubt.length > 0
  // The name of an estimated period already says so.
  const why = doubt.filter((d) => shown && !name.includes(d)).join(', ')
  const s = !shown || faint ? 0 : compare ? side(now.pass, plain.pass) : side(now.pass, now.flip)
  const color = s > 0 ? COLORS.up : s < 0 ? COLORS.down : COLORS.hist, at = (v: number) => ({ left: `${v * 100}%` })
  const full = (x: Side) => `${pc(x.pass, 1)} ${good.toLowerCase()}, ${Number.isFinite(x.days) ? `median ${days(x.days)} days` : 'none did'}, coin flip ${pc(x.flip, 1)}, ${pc(x.open)} still open`
  const lines = !r ? ['Working…'] : !shown ? [`Only ${r.n} start days: too few for any figure.`] : [compare ? `As set now: ${full(now)}` : full(now), compare ? `Plain: ${full(plain)}` : '', faint ? `Does not count: ${doubt.join(', ')}.` : ''].filter(Boolean)
  const pair = (a: string, b: string) => <>{a}{compare && <span className="text-neutral-500"> / {b}</span>}</>
  return (
    <div tabIndex={0} role="img" aria-label={`${name}. ${lines.join(' ')}`} className={COLS + ' group relative min-h-9 border-b border-neutral-800 py-1 hover:bg-neutral-800 focus-visible:bg-neutral-800 ' + (faint ? 'text-neutral-500' : 'text-neutral-200')}>
      <span className="min-w-0">
        <span className="block">{name}</span>
        {faint && <span className="block text-neutral-500">{shown ? why && `not counted: ${why}` : `too few start days (${r!.n})`}</span>}
      </span>
      <span className="relative block h-6">
        {[0, 25, 50, 75, 100].map((v) => <span key={v} className="absolute inset-y-0 w-px bg-neutral-800 group-hover:bg-neutral-700" style={at(v / 100)} />)}
        <span className="absolute inset-x-0 top-1/2 h-px bg-neutral-800 group-hover:bg-neutral-700" />
        {shown && <span className={'absolute inset-0 ' + (faint ? 'opacity-45' : '')}>
          <span className="absolute inset-y-1 w-0.5 -translate-x-1/2 bg-neutral-500" style={at(now.flip)} />
          {compare && <span className="absolute top-1/2 h-0.5 -translate-y-1/2" style={{ left: `${Math.min(now.pass, plain.pass) * 100}%`, width: `${Math.abs(now.pass - plain.pass) * 100}%`, background: color }} />}
          {compare && <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-neutral-300" style={at(plain.pass)} />}
          <span className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ ...at(now.pass), background: color }} />
        </span>}
      </span>
      <span className="text-right whitespace-nowrap">{shown ? pair(pc(now.pass), pc(plain.pass)) : r ? '—' : '…'}</span>
      <span className="text-right whitespace-nowrap">{shown ? pair(days(now.days), days(plain.days)) : r ? '—' : '…'}</span>
      <span className="text-right">{shown ? pc(now.flip) : r ? '—' : '…'}</span>
      <span className="text-right">{r ? r.n.toLocaleString('en-US') : '…'}</span>
      <span aria-hidden="true" className="pointer-events-none absolute bottom-full left-0 z-10 hidden rounded-md border border-neutral-700 bg-neutral-900 px-2.5 py-1.5 text-neutral-100 group-hover:block group-focus-visible:block">
        {name}
        {lines.map((l) => <span key={l} className="block text-neutral-400">{l}</span>)}
      </span>
    </div>
  )
}
