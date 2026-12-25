// Market conditions: the chosen strategy by kind of market, and which others earned where it sat out or lost.
import { LAST_TEXT } from '../last-day'
import { useEffect, useMemo, useState } from 'react'
import { pc, usd, useApp, type StrategyInfo } from '../app'
import { INPUT } from '../components/fields'
import RegimeHistory from '../components/RegimeHistory'
import TagRanges from '../components/TagRanges'
import { AsyncNotice, Panel } from '../components/ui'
import { dollars, inPeriod, span, stats, type Market, type Trade } from '../filter-core'
import { loadTrades, none, pf, sizeNote, TABLE, TD, TH, useData } from '../filter-parts'
import { FEW, tag, TAGS, type Tag, type TagId } from '../tags'

type Sized = Trade & { v: number }
/** day: whether a whole day is of this kind. Left out for what is only known at the entry. */
type Group = { name: string; day?: (d: string) => boolean; trade: (t: Trade) => boolean }
type Line = { name: string; n: number; share: number | null; days: number; won: number | null; pf: number | null; avg: number | null; net: number; known: boolean }
type Part = { title?: string; note?: string; groups: Group[]; lines: Line[] }

const SECTIONS: { title: string; sub: string; ids: TagId[] }[] = [
  { title: 'Trend and volatility', sub: 'Known before the day starts.', ids: ['trend', 'adx', 'vix', 'vol', 'grow'] },
  { title: 'Price at the entry', sub: 'Uses prices up to the minute of the entry. A dash under days traded: the kind can change during a day.', ids: ['exp', 'pd', 'on', 'vwap', 'gap'] },
]
const CLOCKS: [string, string, string][] = [['Before 09:30', '00:00', '09:30'], ['09:30 to 10:59', '09:30', '11:00'], ['11:00 to 12:59', '11:00', '13:00'], ['13:00 to 14:59', '13:00', '15:00'], ['15:00 to 17:59', '15:00', '18:00'], ['From 18:00', '18:00', '24:00']]

function groupsOf(m: Market, x: Tag): Group[] {
  // The gap is one value for the whole day, readable from 09:30.
  const at = x.day ?? (x.id === 'gap' ? (mk: Market, d: string) => x.trade(mk, { d, et: '09:30', tag: { exp: null, pd: null, on: null, vwap: null } }) : null)
  return x.groups.map(({ name }, i) => ({ name, day: at ? (d: string) => at(m, d) === i : undefined, trade: (t: Trade) => x.trade(m, t) === i }))
}
function measure(g: Group, trades: Sized[], sessions: string[], range: [string, string]): Line {
  const mine = trades.filter(g.trade), days = g.day ? sessions.filter(g.day) : [], traded = new Set(mine.map((t) => t.d))
  const s = stats(mine, range)
  return { name: g.name, n: s.n, days: days.length, share: days.length ? days.filter((d) => traded.has(d)).length / days.length : null, won: s.won, pf: s.pf, avg: s.avg, net: s.net, known: true }
}
/** The groups and, where some trades fit none, a line for those. */
function part(groups: Group[], trades: Sized[], sessions: string[], range: [string, string], title?: string, note?: string): Part {
  const lines = groups.map((g) => measure(g, trades, sessions, range))
  const other = (t: Trade) => !groups.some((g) => g.trade(t))
  if (trades.some(other)) lines.push({ ...measure({ name: 'Not known', trade: other }, trades, sessions, range), known: false })
  return { title, note, groups, lines }
}

export default function Markets() {
  const { info, set, period } = useApp()
  const { state, data, m } = useData(set.s)
  const made = useMemo(() => {
    if (!data || !m) return null
    const money = dollars(info, set), range = span(info, period)
    const trades = data.trades.filter((t) => inPeriod(period, t.d)).map((t) => ({ ...t, v: money.of(t) }))
    const sessions = m.days.filter((d) => d >= range[0] && d <= range[1])
    const of = (id: TagId) => { const x = tag(id); return part(groupsOf(m, x), trades, sessions, range, x.title, x.note) }
    const sections = SECTIONS.map((s) => ({ ...s, parts: s.ids.map(of) }))
    const clock = part(CLOCKS.map(([name, a, z]) => ({ name, day: () => true, trade: (t: Trade) => t.et >= a && t.et < z })), trades, sessions, range, 'Time of entry', 'New York time.')
    const when = [of('weekday'), { ...clock, lines: clock.lines.filter((l) => l.n) }]
    const years = part([...new Set(sessions.map((d) => d.slice(0, 4)))].map((y) => ({ name: y, day: (d: string) => d.startsWith(y), trade: (t: Trade) => t.d.startsWith(y) })), trades, sessions, range)
    const traded = new Set(trades.map((t) => t.d))
    return { trades, sessions, range, sections, when, years, share: sessions.length ? sessions.filter((d) => traded.has(d)).length / sessions.length : 0 }
  }, [data, m, info, period, set.sz, set.risk, set.slip]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!made || !m) return <div className="p-5"><AsyncNotice state={state} what="the market readings" errorTitle="The market readings could not be loaded" /></div>
  return (
    <div className="mx-auto w-full max-w-[1680px] space-y-4 p-4">
      <p className="max-w-[100ch] text-neutral-400">
        {made.trades.length.toLocaleString('en-US')} trades on {pc(made.share)} of {made.sessions.length.toLocaleString('en-US')} trading days. {sizeNote(info, set)} Groups under {FEW} trades are grey: too few to say anything.
        {made.range[1] > data!.features.oldEnd && ` Days after ${LAST_TEXT} rest partly on estimated prices.`}
      </p>
      <TagRanges m={m} trades={made.trades} />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        {made.sections.map((s) => <Panel key={s.title} title={s.title} subtitle={s.sub}><Groups first="Kind of market" parts={s.parts} /></Panel>)}
      </div>
      <RegimeHistory />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Panel title="Weekday and time" subtitle="When the trade was taken."><Groups first="Kind of trade" parts={made.when} /></Panel>
        <div className="min-w-0 space-y-4">
          <Panel title="By year" subtitle="The same figures, year by year."><Groups first="Year" parts={[made.years]} /></Panel>
          <Pairs m={m} trades={made.trades} range={made.range} />
        </div>
      </div>
      <Others parts={[...made.sections.flatMap((s) => s.parts), made.when[0]]} share={made.share} />
    </div>
  )
}

function Groups({ first, parts }: { first: string; parts: Part[] }) {
  return (
    <div className="overflow-x-auto">
      <table className={TABLE}>
        <thead><tr>
          <th className={TH}>{first}</th><th className={TH}>Trades</th><th className={TH} title="Days of this kind with at least one trade">Days traded</th><th className={TH}>Won</th><th className={TH}>Profit factor</th><th className={TH}>Average</th><th className={TH}>Net</th>
        </tr></thead>
        {parts.map((p, i) => (
          <tbody key={p.title ?? i}>
            {p.title && <tr><th colSpan={7} scope="rowgroup" className={'border-b border-neutral-800 pb-1.5 text-left font-medium text-neutral-100 ' + (i ? 'pt-5' : 'pt-2.5')}>{p.title}<span className="ml-2 text-xs font-normal text-neutral-500">{p.note}</span></th></tr>}
            {p.lines.map((l) => {
              const few = l.n < FEW, sign = (v: number) => (few ? '' : v < 0 ? 'text-red-300' : v > 0 ? 'text-emerald-300' : '')
              return (
                <tr key={l.name} className={few || !l.known ? 'text-neutral-500' : ''}>
                  <td className={TD + ' !whitespace-normal'}>{l.name}{few && l.n > 0 && <span className="ml-1.5 text-xs text-neutral-500">too few</span>}</td>
                  <td className={TD}>{l.n.toLocaleString('en-US')}</td>
                  <td className={TD}>{l.share === null ? none : pc(l.share)}</td>
                  <td className={TD}>{l.won === null ? none : pc(l.won)}</td>
                  <td className={TD}>{few ? (l.pf === null ? none : l.pf.toFixed(2)) : pf(l.pf)}</td>
                  <td className={TD}>{l.avg === null ? none : usd(l.avg, true)}</td>
                  <td className={TD}><span className={sign(l.net)}>{l.n ? usd(l.net, true) : none}</span></td>
                </tr>
              )
            })}
          </tbody>
        ))}
      </table>
    </div>
  )
}

// Kept while the pages are switched.
let lastPair: [TagId, TagId] = ['trend', 'vix']
/** Two tags at once, as a grid. No ranking and nothing to apply. */
function Pairs({ m, trades, range }: { m: Market; trades: Sized[]; range: [string, string] }) {
  const [pair, setPair] = useState(lastPair)
  const [a, b] = [tag(pair[0]), tag(pair[1])]
  const cells = useMemo(() => {
    const got: Sized[][][] = a.groups.map(() => b.groups.map(() => []))
    let unknown = 0
    for (const t of trades) {
      const i = a.trade(m, t), j = b.trade(m, t)
      if (i === null || j === null) unknown++
      else got[i][j].push(t)
    }
    return { got: got.map((r) => r.map((c) => stats(c, range))), unknown }
  }, [m, trades, range, a, b])
  const pick = (k: 0 | 1, label: string) => (
    <label className="block">
      <span className="mb-1 block text-xs text-neutral-400">{label}</span>
      <select className={INPUT + ' !w-60'} value={pair[k]} onChange={(e) => { const next: [TagId, TagId] = [...pair]; next[k] = e.target.value as TagId; setPair((lastPair = next)) }}>
        {TAGS.map((x) => <option key={x.id} value={x.id} disabled={x.id === pair[1 - k]}>{x.title}</option>)}
      </select>
    </label>
  )
  return (
    <Panel title="Two at once" subtitle={`Profit factor, with the number of trades under it. Under ${FEW} trades: the number only.`}>
      <div className="flex flex-wrap gap-3">{pick(0, 'Rows')}{pick(1, 'Columns')}</div>
      <div className="mt-3 overflow-x-auto">
        <table className={TABLE}>
          <thead><tr><th className={TH}>{a.title}</th>{b.groups.map((g) => <th key={g.name} className={TH}>{g.name}</th>)}</tr></thead>
          <tbody>
            {a.groups.map((g, i) => (
              <tr key={g.name}>
                <td className={TD + ' !whitespace-normal'}>{g.name}</td>
                {cells.got[i].map((s, j) => (
                  <td key={b.groups[j].name} className={TD}>
                    {s.n < FEW ? <span className="text-neutral-500">{s.n.toLocaleString('en-US')}<span className="block text-xs">too few</span></span>
                      : <>{pf(s.pf)}<span className="block text-xs text-neutral-500">{s.n.toLocaleString('en-US')}</span></>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-neutral-500">
        There are {a.groups.length * b.groups.length} cells here, and with that many to look at, some look good by luck.
        {cells.unknown > 0 && ` ${cells.unknown.toLocaleString('en-US')} trades are left out: one of the two was not known at the entry.`}
      </p>
    </Panel>
  )
}

type Found = { info: StrategyInfo; trades: (Trade & { v: number })[] }
/** Every other strategy's trades, read one after the other. */
function useOthers(list: StrategyInfo[], slip: string) {
  const [got, setGot] = useState<{ key: string; found: Found[]; done: number; failed: number }>({ key: '', found: [], done: 0, failed: 0 })
  const key = `${slip}|${list.map((s) => s.id).join()}`
  useEffect(() => {
    let live = true
    void (async () => {
      const found: Found[] = []
      let done = 0, failed = 0
      for (const s of list) {
        try {
          const money = dollars(s, { sz: 'N1', risk: '0', slip })
          found.push({ info: s, trades: (await loadTrades(s.id)).map((t) => ({ ...t, v: money.of(t) })) })
        } catch { failed++ }
        if (!live) return
        done++
        if (done % 8 === 0 || done === list.length) setGot({ key, found: [...found], done, failed })
      }
    })()
    return () => { live = false }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return got.key === key ? got : { key, found: [], done: 0, failed: 0 }
}

function Others({ parts, share }: { parts: Part[]; share: number }) {
  const { catalog, info, set, period, change } = useApp()
  // Its own family, and pairs holding one of it, would only show the same trades again.
  const list = useMemo(() => {
    const own = new Set(catalog.strategies.filter((s) => s.group === info.group).map((s) => s.id))
    return catalog.strategies.filter((s) => !own.has(s.id) && !s.pair?.some((p) => own.has(p)))
  }, [catalog, info])
  const others = useOthers(list, set.slip)
  // Sits out: trades far less often than usual there. Loses: enough trades and less won than lost.
  // Only kinds that hold for a whole day, since sitting out is counted in days.
  const weak = parts.flatMap((t) => t.groups.filter((g) => g.day).flatMap((g) => {
    const l = t.lines.find((x) => x.name === g.name)!
    const why = l.days < 60 ? '' : l.n < FEW || l.share! < share / 2 ? 'sits out' : l.pf !== null && l.pf < 1 ? 'loses' : ''
    return why ? [{ title: t.title!, g, l, why }] : []
  }))
  const finished = others.done === list.length
  const rows = useMemo(() => {
    const range = span(info, period)
    return weak.map((w) => {
      // The best of every family, so one idea in six versions fills one place only.
      const best = new Map<string, { info: StrategyInfo; pf: number; n: number }>()
      for (const o of others.found) {
        const s = stats(o.trades.filter((t) => inPeriod(period, t.d) && w.g.trade(t)), range)
        if (s.n >= FEW && s.pf !== null && s.pf > 1 && s.pf > (best.get(o.info.group)?.pf ?? 0)) best.set(o.info.group, { info: o.info, pf: s.pf, n: s.n })
      }
      return { ...w, best: [...best.values()].sort((a, b) => b.pf - a.pf).slice(0, 3) }
    })
  }, [others, parts, period, info]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Panel title="Who earned where this one did not" subtitle="Kinds of day where this strategy sits out (trades under half as often as usual, or too little to judge) or loses, and the best other strategies there in the same years.">
      {!weak.length ? <p className="text-neutral-400">None: it traded and made money in every kind of day above.</p> : (
        <div className="overflow-x-auto">
          <table className={TABLE}>
            <thead><tr><th className={TH}>Market</th><th className={TH}>This one</th><th className={TH + ' !text-left'}>Others, profit factor and trades</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.title + r.g.name}>
                  <td className={TD + ' !whitespace-normal'}><span className="block text-xs text-neutral-500">{r.title}</span>{r.g.name}</td>
                  <td className={TD}>{r.why}<span className="block text-xs text-neutral-500">{r.why === 'loses' ? `profit factor ${r.l.pf!.toFixed(2)}` : r.l.n < FEW ? `${r.l.n} trades` : `on ${pc(r.l.share)} of days`}</span></td>
                  <td className={TD + ' !text-left !whitespace-normal'}>
                    {r.best.map((b) => (
                      <span key={b.info.id} className="flex max-w-lg items-baseline justify-between gap-3">
                        <button type="button" className="min-w-0 text-left underline decoration-neutral-600 underline-offset-2 hover:decoration-neutral-200" onClick={() => change({ s: b.info.id })}>{b.info.name}</button>
                        <span className="whitespace-nowrap text-neutral-400">{b.pf.toFixed(2)} <span className="text-xs text-neutral-500">{b.n.toLocaleString('en-US')}</span></span>
                      </span>
                    ))}
                    {!r.best.length && <span className="text-neutral-500">{finished ? 'none with 30 trades made money here' : '…'}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-neutral-500">
        {!finished && `Reading ${others.done} of ${list.length} strategies… `}{others.failed > 0 && `${others.failed} strategies could not be read. `}
        This is a look back and no proof: with {list.length} strategies to pick from, some do well in any corner by luck. One per family is shown.
      </p>
    </Panel>
  )
}
