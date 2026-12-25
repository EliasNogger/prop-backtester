// The plan itself: a strategy, size, daily profit stop and contract limit for every stage.
import { CELL, HEAD, Pick, SELECT, StrategyOptions, TABLE } from '../all-parts'
import { blocked } from '../all-data'
import type { Stage, StagePlan } from '../all-stage'
import { choices, contracts, dayStops, fitted, froms, mosts, risks, stageName, TAKEN_FROM, topRisk, untradable, type Ctx } from './stage-words'
import { Panel } from './ui'

export function Editor(c: Ctx & { onChange: (P: StagePlan) => void }) {
  const { P, plan, old, vest, n, U, size, strategies, onChange } = c
  const info = (id: string) => strategies.find((s) => s.id === id), stops = (id: string) => !!info(id)?.facts.hasStop
  // A strategy without stops cannot follow a risk amount, so then it gets a number of contracts.
  const put = (i: number, part: Partial<Stage>) => onChange({ ...P, st: P.st.map((s, j) => { if (j !== i) return s; const next = { ...s, ...part }; return { ...next, sz: fitted(c, next.sz, next.id) } }) })
  const flagged = [...new Set(P.st.map((s) => s.id))].map(info).filter((s) => s && blocked(s, plan).length)
  const small = [...new Set(P.st.map((s) => s.id))].filter((id) => untradable(c, id))
  const idle = vest && TAKEN_FROM[P.take ?? '1'] * 2000 <= P.from, payouts = choices(c)
  const cell = CELL + 'align-top', wide = P.st.some((s) => s.sz[0] === 'R' && Number(s.sz.slice(1)) > topRisk(c))
  const about = old ? (vest ? 'Balance here means profit above the start. Risk is never more than the room left above the loss floor.' : 'Risk is never more than the room left above the loss floor, with at least 1 micro.')
    : `${n === 3 ? 'Balance here means profit above the start of the funded account. ' : n === 2 ? 'Balance here means profit above the start. ' : ''}Risk is never more than the room left above the loss floor. The plan's own contract limits also count.`
  return (
    <Panel title="Plan" subtitle={about}>
      <div className="overflow-x-auto">
        <table className={TABLE}>
          <thead><tr>{['Stage', 'Strategy', 'Risk or size per trade', 'Stop for the day at a profit of', 'Most contracts'].map((t) => <th key={t} className={HEAD + 'text-left'}>{t}</th>)}</tr></thead>
          <tbody>{P.st.map((s, i) => (
            <tr key={i}>
              <td className={cell + ' max-xl:w-28 max-xl:[&_label]:flex-wrap max-xl:[&_label]:gap-y-0.5'}>
                {i === n - 2 ? <Pick label={n === 2 ? 'Below' : 'Funded, below'} value={String(P.from)} onChange={(v) => onChange({ ...P, from: Number(v) })} options={froms(c, P.from).map((v) => [String(v), U(v)])} /> : <span className="leading-6 text-neutral-400">{stageName(c, i)}</span>}
              </td>
              <td className={cell}><select aria-label={`Strategy, ${stageName(c, i)}`} className={SELECT + ' w-36 xl:w-52'} value={s.id} onChange={(e) => put(i, { id: e.target.value })}><StrategyOptions mark={(id) => (blocked(info(id), plan).length ? ` (not usable on ${plan.firm})` : '')} /></select></td>
              <td className={cell}>
                <select aria-label={`Size, ${stageName(c, i)}`} className={SELECT} value={s.sz} onChange={(e) => put(i, { sz: e.target.value })}>
                  {stops(s.id) && <optgroup label="Risk per trade">{risks(c, s.sz).map((v) => <option key={v} value={v}>{size(v, s.id)}</option>)}</optgroup>}
                  <optgroup label="Contracts">{contracts(c, s.sz, s.id).map((v) => <option key={v} value={v}>{size(v, s.id)}</option>)}</optgroup>
                </select>
                {!stops(s.id) && <span className="ml-2 text-neutral-400">no stops in the log</span>}
              </td>
              <td className={cell}><Pick hidden label={`Daily profit stop, ${stageName(c, i)}`} value={String(s.day)} onChange={(v) => put(i, { day: Number(v) })} options={dayStops(c, s.day).map((v) => [String(v), v ? U(v) : 'never'])} />{i === 0 && s.day > 0 && !vest && !plan.instant && <span className="ml-2 text-neutral-400">or what is still needed</span>}</td>
              <td className={cell}><Pick hidden label={`Most contracts, ${stageName(c, i)}`} value={String(s.most)} onChange={(v) => put(i, { most: Number(v) })} options={mosts(c, s.most).map((v) => [String(v), c.most(v)])} /></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {payouts.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        {payouts.map((x) => <Pick key={x.key} label={x.label} value={x.value} options={x.options} onChange={(v) => onChange({ ...P, [x.key]: x.key === 'ask' ? Number(v) : v })} />)}
      </div>}
      {(idle || wide || flagged.length > 0 || small.length > 0) && <div role="alert" className="mt-3 space-y-1 text-xs text-red-300">
        {idle && <p>Profit is taken out before the balance reaches {U(P.from)}, so the second stage never trades.</p>}
        {wide && <p>A stage risks more per trade than {U(topRisk(c))}, where your own daily limit closes the day. {plan.firm}’s limit ends the account, so choose a smaller risk.</p>}
        {small.map((id) => <p key={id}>{c.name(id)} cannot trade on {plan.name}: the plan only allows micros and this market has none.</p>)}
        {flagged.map((s) => <p key={s!.id}>{s!.name} is not usable on {plan.name}: {blocked(s!, plan).join('; ')}.</p>)}
      </div>}
    </Panel>
  )
}
