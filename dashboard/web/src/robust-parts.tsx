// Shared by the robustness pages: the verdict in words, and what to show while a check is not there yet.
import { LAST_TEXT } from './last-day'
import type { ReactNode } from 'react'
import { useApp } from './app'
import { AsyncNotice } from './components/ui'
import { CHECKS, lostIn, useRobust, type Check, type Robust, type Verdict } from './robust'

export const WORD: Record<Verdict, string> = { holds: 'Holds', mixed: 'Mixed', fails: 'Fails' }
export const TONE: Record<Verdict, string> = { holds: 'text-emerald-300', mixed: 'text-neutral-200', fails: 'text-red-300' }

/** The question, the answer, and the limits it was judged by. */
export function VerdictLine({ data, check, children }: { data: Robust; check: Check; children?: ReactNode }) {
  const c = CHECKS.find((x) => x.id === check)!, v = data.verdicts[check], lost = check === 'settings' && v !== 'holds' ? lostIn(data) : []
  return (
    <div className="surface rounded-md border border-neutral-800 px-5 py-4">
      <p className="text-neutral-400">{c.asks}</p>
      <p className="mt-1 text-lg font-semibold text-neutral-50">{v ? <span className={TONE[v]}>{WORD[v]}.</span> : <span className="text-neutral-400">Not ready.</span>} {children}</p>
      {lost.length > 0 && <p className="mt-1 max-w-[110ch] text-sm text-neutral-300">With its own settings it also lost money in {lost.join(' and ')}. So this verdict is about those years, not about sensitive settings.</p>}
      <p className="mt-1 max-w-[110ch] text-xs text-neutral-500">{data.rules[check]} These limits were fixed before any strategy was checked. The checks always use all years (to {LAST_TEXT}), 1 tick of slippage and the usual fees, whatever is chosen above.</p>
    </div>
  )
}
/** Loads the chosen strategy and handles: not checked yet, still running, and strategies known only by their log. */
export function RobustPage({ need, children }: { need: Check; children: (data: Robust) => ReactNode }) {
  const { info } = useApp(), state = useRobust()
  if (state.status !== 'done') return <div className="p-5"><AsyncNotice state={state} what="the robustness checks" errorTitle="Not checked yet" /></div>
  const d = state.data, part = d[need]
  if (!part) return (
    <div className="mx-auto w-full max-w-[1680px] p-4">
      <div className="surface rounded-md border border-neutral-800 px-5 py-4 text-neutral-300">
        {d.logonly ? `${info.name} is only known by its trade log. This check has to run its rules again, so the rules must be added to the robustness engine first. "Market changes" works without them.` : 'This check is still waiting in the background run. The Scoreboard shows how far it is.'}
      </div>
    </div>
  )
  return <div className={`mx-auto w-full max-w-[1680px] space-y-4 p-4 ${state.busy ? 'opacity-60' : ''}`}>{children(d)}</div>
}
/** One quiet line for other pages: how the chosen strategy did in the robustness checks, with the way there. */
export function RobustNote() {
  const { go } = useApp(), state = useRobust()
  if (state.status !== 'done' || state.busy) return null
  const d = state.data, had = CHECKS.filter((c) => d.verdicts[c.id]), not = had.filter((c) => d.verdicts[c.id] !== 'holds'), lost = lostIn(d)
  if (!had.length) return null
  return (
    <p className="text-sm text-neutral-400">
      Robustness: <span className="text-neutral-200">holds in {had.length - not.length} of {had.length} checks</span>
      {not.map((c, i) => <span key={c.id}>{i ? ', ' : '. '}{c.name}: <span className={TONE[d.verdicts[c.id]!]}>{WORD[d.verdicts[c.id]!].toLowerCase()}</span>{c.id === 'settings' && lost.length > 0 && ` (it lost in ${lost.join(' and ')})`}</span>)}.{' '}
      <button type="button" className="text-neutral-200 underline underline-offset-4 hover:text-neutral-50" onClick={() => go(not[0]?.page ?? 'scoreboard')}>See the checks</button>
    </p>
  )
}
