// Saved runs: a list, one to load, up to four next to each other.
import { Fragment, useCallback, useEffect, useState, type ReactNode } from 'react'
import { cutFor, cutText, hasNews, hasSale, pc, planFor, sizeName, tone, usd, useApp, type Settings } from '../app'
import { api, useAsync } from '../api'
import { BUTTON, CELL, HEAD, LINK, TABLE } from '../all-parts'
import { PathsChart } from '../components/PathsChart'
import { INPUT } from '../components/fields'
import { AsyncNotice, ErrorBox, Muted, Panel } from '../components/ui'
import { cash, priceText, twoPays } from '../all-data'
import { everyStart, loadDays, rulesOf } from '../prop'
import { saveRun, type RunResults, type SavedRun } from '../runs'
import { failure, type Async } from '../state'

const MOST = 4
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const num = (v: number | null | undefined, d = 2) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(d).replace('-', '−'))
const colour = (v: number | null | undefined, text: string) => <span className={tone(v)}>{text}</span>

/** Settings in words, in the order of the sidebar. */
function useWords() {
  const { catalog } = useApp()
  return (s: Settings): [string, string][] => {
    const info = catalog.strategies.find((x) => x.id === s.s), found = catalog.firms.find((x) => x.id === s.plan), plan = found && planFor(found, s), ticks = Number(s.slip) + (info?.cost.ticks ?? 1), r = plan && rulesOf(plan, s.pay, s.fee), cut = plan && info && cutFor(plan, info)
    return [
      ['Strategy', info?.name ?? `${s.s}, no longer in the menu`], ['Period', info?.periods.find((p) => p.id === s.per)?.name ?? s.per], ['Size', sizeName(s.sz, info?.inst.micro, info?.inst.code)],
      ['Slippage', `${ticks} tick${ticks === 1 ? '' : 's'} a side`], ['$100k risk', s.risk === '0' ? 'the size above' : `${s.risk}% a trade`], ['Prop account', plan?.name ?? s.plan], ['Own daily limit', s.stop === '0' ? 'none' : usd(Number(s.stop))], ['Cut winners', s.cut === '1' && cut && !cut.why ? `at ${cutText(cut.levels)} a day` : 'off'], ['Quiet weeks', s.keep === '1' ? 'one tiny trade' : 'account closes'],
      ['Big news', found && !hasNews(found) ? 'no rule' : s.news === '0' ? 'ignored' : 'rules followed'], ['Prices', s.deal === '1' && found && hasSale(found) ? 'sale of 24 December 2026' : 'list'],
      ['Payout rules', plan && !twoPays(plan) ? 'the only ones' : s.pay === 'c' ? 'consistency' : 'standard'], ['Fees', r ? priceText(r) : plan?.inst ? `${cash(plan.fee)} once` : s.fee === 's' ? '$49 a month, $149 activation' : '$95 a month'],
    ]
  }
}
const RESULTS: { group: string; rows: [string, (r: RunResults) => ReactNode][] }[] = [
  { group: 'Prop account', rows: [
    ['Pass, or price earned back', (r) => pc(r.pass)], ['Coin flip', (r) => pc(r.flip)], ['Failed', (r) => pc(r.fail)], ['Median trading days', (r) => num(r.days, 0)],
    ['First payout, standard', (r) => pc(r.standard?.first)], ['First payout, consistency', (r) => pc(r.consistency?.first)],
    ['12 months, standard', (r) => colour(r.standard?.year, usd(r.standard?.year))], ['12 months, consistency', (r) => colour(r.consistency?.year, usd(r.consistency?.year))],
    ['Bad year, standard', (r) => colour(r.standard?.low, usd(r.standard?.low))], ['Bad year, consistency', (r) => colour(r.consistency?.low, usd(r.consistency?.low))],
  ] },
  { group: '$100,000 account', rows: [
    ['Final balance', (r) => usd(r.final)], ['Profit factor', (r) => num(r.pf)], ['Sharpe', (r) => num(r.sharpe)], ['Deepest drop, by trade', (r) => pc(r.drawdown, 1)], ['Trades a year', (r) => num(r.tpy, 0)],
  ] },
]

/** What the one change between two runs did, or a warning that more than one thing changed. */
function Changed({ a, b }: { a: SavedRun; b: SavedRun }) {
  const { catalog } = useApp(), words = useWords(), x = words(a.settings), y = words(b.settings), diff = x.flatMap(([k, v], i) => (v === y[i][1] || (a.settings.plan !== b.settings.plan && (k === 'Payout rules' || k === 'Fees')) ? [] : [k.replace(/^[A-Z](?![A-Z])/, (c) => c.toLowerCase())]))
  const move = (what: string, p: string, q: string) => (p === '—' || q === '—' ? `${what} cannot be compared, because one of them has no result` : p === q ? `${what} stayed at ${p}` : `${what} went from ${p} to ${q}`)
  const A = a.results, B = b.results, [fa, fb] = [a, b].map((r) => { const p = catalog.firms.find((f) => f.id === r.settings.plan); return !!(p?.inst || p?.instant) })
  return (
    <p className="max-w-[100ch] text-neutral-200">
      {!diff.length ? 'These two runs use the same settings.' : diff.length > 1 ? `${diff.length} settings differ (${diff.join(', ')}), so you can't tell which one caused the change.`
        : diff[0] === '$100k risk' ? `Only the risk per trade on the $100,000 account differs: ${move('the final balance', usd(A.final), usd(B.final))}. The prop results do not use it.`
        : `Only the ${diff[0]} differs: ${move(fa !== fb ? 'the chance to pass or earn the price back' : fa ? 'the chance to earn the price back' : 'the pass chance', pc(A.pass), pc(B.pass))}, and ${move('the usual 12 months', usd(A[a.settings.pay === 'c' ? 'consistency' : 'standard']?.year), usd(B[b.settings.pay === 'c' ? 'consistency' : 'standard']?.year))}.`}
    </p>
  )
}
function Paths({ run }: { run: SavedRun }) {
  const { catalog } = useApp(), plan = catalog.firms.find((f) => f.id === run.settings.plan), known = !!plan && catalog.strategies.some((s) => s.id === run.settings.s)
  const state = useAsync(known ? `runs|paths|${JSON.stringify(run.settings)}` : null, async () => { const d = await loadDays(run.settings); return d.length ? everyStart(d, planFor(plan!, run.settings)) : [] })
  return (
    <figure className="min-w-0">
      <figcaption className="mb-1 truncate text-xs text-neutral-300" title={run.name}>{run.name}</figcaption>
      {!known ? <Muted>This strategy or plan is no longer here.</Muted> : state.status !== 'done' ? <AsyncNotice state={state} what="every evaluation" errorTitle="These evaluations could not be run" /> : state.data.length < 5 ? <Muted>Almost no trade fits this size.</Muted> : <PathsChart starts={state.data} goal={(plan.rounds ?? 1) > 1 ? rulesOf(plan, 's', 's')!.steps[0].target : plan.goal} loss={plan.loss} height={210} />}
    </figure>
  )
}

function Comparison({ runs }: { runs: SavedRun[] }) {
  const { catalog } = useApp(), one = runs.map((r) => { const p = catalog.firms.find((f) => f.id === r.settings.plan); return !!p && !twoPays(p) })
  const words = useWords(), set = runs.map((r) => words(r.settings))
  const right = CELL + 'text-right'
  return (
    <Panel title={`Comparing ${runs.length}`} subtitle="Settings that differ are bright. The numbers are from the moment of saving, so later changes to costs or strategies are not in them.">
      <div className="space-y-4">
        {runs.length === 2 && <Changed a={runs[0]} b={runs[1]} />}
        <div className="overflow-x-auto">
          <table className={TABLE} aria-label="Run comparison">
            <thead><tr><th className={HEAD} />{runs.map((r) => <th key={r.id} className={HEAD + 'text-right !text-neutral-100'}>{r.name}<span className="block text-neutral-400">{when(r.at)}</span></th>)}</tr></thead>
            <tbody>
              <tr><th colSpan={runs.length + 1} className="px-2 pt-3 pb-1 text-left font-normal text-neutral-400">Settings</th></tr>
              {set[0].map(([k], i) => {
                const same = set.every((s) => s[i][1] === set[0][i][1])
                return <tr key={k}><td className={CELL + 'text-neutral-400'}>{k}</td>{set.map((s, j) => <td key={j} className={right + (same ? ' text-neutral-400' : ' font-semibold text-neutral-50')}>{s[i][1]}</td>)}</tr>
              })}
              {RESULTS.map((g) => (
                <Fragment key={g.group}>
                  <tr><th colSpan={runs.length + 1} className="px-2 pt-3 pb-1 text-left font-normal text-neutral-400">{g.group}</th></tr>
                  {g.rows.map(([k, f]) => <tr key={k}><td className={CELL + 'text-neutral-400'}>{k}</td>{runs.map((r, i) => <td key={r.id} className={right}>{one[i] && k.endsWith('consistency') ? '—' : f(r.results)}</td>)}</tr>)}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <p className="mb-2 text-xs text-neutral-400">Every account that could have been started, by trading day</p>
          <div className="grid gap-4 md:grid-cols-2">{runs.map((r) => <Paths key={r.id} run={r} />)}</div>
        </div>
      </div>
    </Panel>
  )
}

export default function Runs() {
  const app = useApp(), { catalog, info, period, change } = app, words = useWords()
  const [state, setState] = useState<Async<SavedRun[]>>({ status: 'loading' }), [picked, setPicked] = useState<string[]>([]), [asking, setAsking] = useState<string | null>(null)
  const [name, setName] = useState(''), [note, setNote] = useState(''), [error, setError] = useState('')
  const load = useCallback(() => api<SavedRun[]>('/api/runs').then((data) => setState((old) => (old.status === 'done' && JSON.stringify(old.data) === JSON.stringify(data) ? old : { status: 'done', data })), (e: unknown) => setState(failure(e))), [])
  // The sidebar can save a run too, so the list looks again every few seconds.
  useEffect(() => { void load(); const t = setInterval(load, 4000); return () => clearInterval(t) }, [load])
  const runs = state.status === 'done' ? state.data : [], compared = runs.filter((r) => picked.includes(r.id)).sort((a, b) => a.at.localeCompare(b.at))
  const save = async () => {
    setNote('Saving…')
    try { await saveRun(app, name.trim() || undefined); setName(''); setNote('Saved'); await load() } catch (e) { setNote(''); setError(e instanceof Error ? e.message : String(e)) }
  }
  const drop = async (id: string) => {
    setError('')
    try { await api(`/api/runs/${id}`, undefined, 'DELETE'); setPicked((p) => p.filter((x) => x !== id)); setAsking(null); await load() } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }
  // The strategy and account first: the periods and sizes of a run belong to them.
  const open = (s: Settings) => { change({ s: s.s, plan: s.plan, acc: s.acc }); change({ ...s, keep: s.keep ?? '0', deal: s.deal ?? '0', news: s.news ?? '0', cut: s.cut ?? '0' }) }
  return (
    <div className="space-y-4 p-5">
      <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <label htmlFor="run-name" className="text-neutral-400">Save the current settings as</label>
        <input id="run-name" className={INPUT + ' !w-80 !text-xs'} value={name} maxLength={120} placeholder={`${info.name}, ${period.name}`} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className={BUTTON} disabled={note === 'Saving…'}>Save run</button>
        <span role="status" className="text-neutral-400">{note}</span>
      </form>
      {error && <ErrorBox title="That did not work" detail={error} />}
      {state.status !== 'done' ? <AsyncNotice state={state} what="the saved runs" errorTitle="The saved runs could not be loaded" /> : !runs.length ? <Muted>No saved runs yet. They stay on this computer.</Muted> : (
        <div className="max-h-[28rem] surface overflow-auto rounded-md border border-neutral-800">
          <table className={TABLE} aria-label="Saved runs">
            <thead><tr>
              <th className={HEAD + 'text-left'}>Compare</th><th className={HEAD + 'text-left'}>Name</th><th className={HEAD + 'text-left'}>Settings</th><th className={HEAD + 'text-right'}>Pass</th><th className={HEAD + 'text-right'}>Coin flip</th>
              <th className={HEAD + 'text-right'}>First payout<br />standard / consistency</th><th className={HEAD + 'text-right'}>12 months<br />standard / consistency</th><th className={HEAD + 'text-right'}>$100k ends at</th>
            </tr></thead>
            <tbody>{runs.map((r) => {
              const on = picked.includes(r.id), full = !on && picked.length >= MOST, q = r.results, of = catalog.firms.find((p) => p.id === r.settings.plan), one = !!of && !twoPays(of), W = words(r.settings)
              return (
                <tr key={r.id} data-run-id={r.id} className={on ? 'bg-neutral-800' : 'hover:bg-neutral-800/60'}>
                  <td className={CELL}><input type="checkbox" className="size-4 accent-neutral-300" aria-label={`Compare ${r.name}`} checked={on} disabled={full} title={full ? `At most ${MOST} at a time` : undefined} onChange={() => setPicked(on ? picked.filter((x) => x !== r.id) : [...picked, r.id])} /></td>
                  <td className={CELL + 'min-w-52'}>{r.name}
                    {asking === r.id ? <span className="flex items-center gap-2 py-0.5 whitespace-nowrap"><span className="text-neutral-200">Delete for good?</span><button type="button" className={BUTTON + ' !border-red-900 !text-red-300'} onClick={() => void drop(r.id)}>Delete</button><button type="button" autoFocus className={BUTTON} onClick={() => setAsking(null)}>Keep</button></span>
                      : <span className="flex gap-3 whitespace-nowrap text-neutral-400">{when(r.at)}<button type="button" className={LINK} onClick={() => open(r.settings)}>Load</button><button type="button" className={LINK} onClick={() => setAsking(r.id)}>Delete</button></span>}
                  </td>
                  <td className={CELL + 'min-w-44 text-neutral-400'}>{W.filter(([k, v]) => !(k === '$100k risk' && r.settings.risk === '0') && !(k === 'Own daily limit' && v === 'none') && !(k === 'Quiet weeks' && v === 'account closes') && !(one && k === 'Payout rules')).map(([, v]) => v).join(', ')}</td>
                  <td className={CELL + 'text-right'}>{pc(q.pass)}</td><td className={CELL + 'text-right'}>{pc(q.flip)}</td>
                  <td className={CELL + 'text-right whitespace-nowrap'}>{one ? pc(q.standard?.first) : `${pc(q.standard?.first)} / ${pc(q.consistency?.first)}`}</td>
                  <td className={CELL + 'text-right whitespace-nowrap'}>{colour(q.standard?.year, usd(q.standard?.year))}{!one && <> / {colour(q.consistency?.year, usd(q.consistency?.year))}</>}</td>
                  <td className={CELL + 'text-right'}>{usd(q.final)}</td>
                </tr>
              )
            })}</tbody>
          </table>
        </div>
      )}
      {runs.length > 1 && !compared.length && <Muted>Tick two runs to see what changed between them, or up to {MOST} to see them side by side.</Muted>}
      {compared.length > 0 && <Comparison runs={compared} />}
    </div>
  )
}
