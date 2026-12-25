// The answer card: one strategy with its settings, its four figures, how far to trust them, and what can be done with it.
import type { RefObject } from 'react'
import { pc, tone, wholeDays, type Plan } from '../app'
import { LINK } from '../all-parts'
import type { Found, Goal, Split } from '../best-core'
import { cash } from '../prop-terms'
import { listSizes, NAMES, of100, peak, span, trust, wording } from './best-math'

export type Item = { x: Found; name: string; settings: string; misses: string[] }
const MAIN = 'rounded-md border border-neutral-100 bg-neutral-100 px-3 py-1 font-medium text-neutral-950 hover:bg-neutral-200 disabled:cursor-default disabled:border-neutral-700 disabled:bg-transparent disabled:text-neutral-300'
const PLAIN = 'rounded-md border border-neutral-700 px-3 py-1 text-neutral-100 hover:bg-neutral-800'


export function Card(props: {
  item: Item; plan: Plan; goal: Goal; split: Split; /** The names of the sizes one step below and above. */ sizes: string[]; instant: boolean; searching: boolean
  /** The user opened this one; it is not the named best. */ own: boolean
  /** "Set in the sidebar" with its period, when this choice is what the sidebar holds. */ inUse: string | null
  label: string; onUse: () => void; onBack?: () => void; onTrack: () => void; onGo: (page: 'evaluation' | 'payouts' | 'chart') => void
  headRef: RefObject<HTMLDivElement | null>
}) {
  const { item: { x, name, settings, misses }, plan, goal, instant, searching, own, inUse, label, onUse, onBack, onTrack, onGo, headRef, sizes, split } = props, names = NAMES[split], $ = cash(plan), near = peak(x, goal), w = wording(instant), cal = x.judge.cal
  // Quieter while the search runs: the figures may still be replaced.
  const big = 'leading-tight font-medium tracking-tight tabular-nums ' + (searching ? 'text-2xl ' : 'text-3xl ')
  const color = (c: string) => (searching ? 'text-neutral-300' : c || 'text-neutral-50')
  // One figure can be missing where two sizes are next door; then it cannot be said which of the two it is.
  const beside = sizes.length > x.near.length ? `At one of the sizes next to it, ${listSizes(sizes, 'or')},` : `At ${listSizes(sizes)},`
  return (
    <div className="mt-2">
      <div ref={headRef} tabIndex={-1} className="scroll-m-24 rounded">
        <p className="text-sm font-medium text-neutral-100">{label}</p>
        <p className="mt-1 text-3xl leading-tight font-semibold tracking-tight text-neutral-50">{name}</p>
        <p className="text-base text-neutral-200">{settings}</p>
      </div>
      {misses.length > 0 && <p className="mt-2 text-sm text-neutral-100"><span className="text-red-300">Does not meet the rule:</span> {misses.join('; ')}.</p>}
      <dl className="mt-4 grid grid-cols-4 gap-x-5 border-t border-neutral-800 pt-3 text-xs text-neutral-400">
        <div className="min-w-0">
          <dt>{w.chance}</dt>
          <dd className="flex flex-wrap items-baseline gap-x-2"><span className={big + color('')}>{pc(x.judge.pass)}</span>{x.flip && <span className="text-sm">coin flip {pc(x.flip.pass)}</span>}</dd>
          <dd>{names.pick}: <span className="text-neutral-200">{pc(x.pick.pass)}</span></dd>
        </div>
        <div className="min-w-0">
          <dt>{w.days}, median</dt>
          <dd className={big + color('')}>{wholeDays(x.judge.days)}</dd>
          <dd>trading days{cal != null && `, ${wholeDays(cal)} on the calendar`}</dd>
          <dd>{names.pick}: <span className="text-neutral-200">{wholeDays(x.pick.days)}</span></dd>
        </div>
        <div className="min-w-0">
          <dt>Usual 12 months, after fees</dt>
          <dd className={big + color(tone(x.judge.mid))}>{$(x.judge.mid)}</dd>
          <dd>1 in 10 were under <span className="text-neutral-200">{$(x.judge.lo)}</span></dd>
          <dd>{names.pick}: <span className="text-neutral-200">{$(x.pick.mid)}</span></dd>
        </div>
        <div className="min-w-0">
          <dt>12 months that lose money</dt>
          <dd className={big + color('')}>{of100(x.judge.lost)}<span className="text-sm font-normal text-neutral-400"> of 100</span></dd>
          <dd>stretches of 12 months</dd>
          <dd>{names.pick}: <span className="text-neutral-200">{of100(x.pick.lost)} of 100</span></dd>
        </div>
      </dl>
      <p className="mt-4 max-w-[75ch] text-sm text-neutral-100">{trust(goal, instant)}</p>
      {near ? (
        <p className="mt-3 max-w-[75ch] border-l-2 border-neutral-300 pl-3 text-sm text-neutral-100">
          {beside} {goal === 'pass' ? <>it {instant ? 'earned the price back' : 'passed'} {span(near, pc)} of the time</> : <>it earned {span(near, $)} in a usual 12 months</>}. The result falls off sharply right beside this size, so part of it may be luck.
        </p>
      ) : x.near.length > 0 && <p className="mt-3 text-xs text-neutral-400">{beside} all else the same, {goal === 'pass' ? <>the {w.flip} was <span className="text-neutral-200">{span(x.near.map((v) => v.pass), pc)}</span></> : <>a usual 12 months made <span className="text-neutral-200">{span(x.near.map((v) => v.mid), $)}</span></>}.</p>}
      <p className="mt-2 max-w-[90ch] text-xs text-neutral-400">Large figures: {names.judge}. Small: {names.pick}, where the settings were picked. Both decide which strategy stands first, so expect less than this from here on.</p>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <button type="button" disabled={inUse !== null} onClick={onUse} className={MAIN}>{inUse !== null ? 'In use' : searching && !own ? 'Use this so far' : 'Use this'}</button>
        {onBack && <button type="button" onClick={onBack} className={PLAIN}>Back to the best</button>}
        {inUse !== null && <>
          <span className="text-neutral-200">{inUse}</span>
          {(['evaluation', 'payouts', 'chart'] as const).map((p) => <button key={p} type="button" className={LINK + ' text-neutral-100'} onClick={() => onGo(p)}>{p[0].toUpperCase() + p.slice(1)}</button>)}
        </>}
        <button type="button" onClick={onTrack} className={LINK + ' text-neutral-100'}>Track as my account</button>
      </div>
    </div>
  )
}
