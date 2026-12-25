// The pass chance as a range: the same strategy with its settings moved a little, and entered late.
import { useMemo, type ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis } from 'recharts'
import { day, pc, sizeName, tone, useApp, wholeDays } from '../app'
import { niceAxis, valueAxis } from '../components/chart'
import { cash } from '../prop-terms'
import { RulesLine, useTerms } from '../components/prop-parts'
import { ChartTitle, ErrorBox, Key, Panel, Stat } from '../components/ui'
import { minutes, useRange } from '../range'
import { spread, type Result } from '../range-core'
import { bins, count } from '../robust-charts'
import { AXIS_TICK, COLORS, TOOLTIP_STYLE } from '../theme'

const points = (v: number) => `${Math.abs(v)} ${Math.abs(v) === 1 ? 'point' : 'points'}`
/** How the plan's success is said: "it usually passes", "9 of 10 versions pass less often". */
const useWords = () => {
  const { plan } = useApp(), t = useTerms()
  return plan.inst ? { one: 'earns the price back', many: 'earn the price back', days: 'to earn it back' }
    : t.instant ? { one: 'covers the price', many: 'cover the price', days: 'to cover the price' } : { one: 'passes', many: 'pass', days: 'to pass' }
}

/** One quiet line for the Evaluation page. It keeps its room while working, so nothing moves. */
export function RangeLine() {
  const { go, info, set } = useApp(), { range, late, versions, finished } = useRange(), words = useWords()
  const all = finished ? spread(versions, (r) => r.pass) : null, two = late.find((r) => minutes(r) === 2)
  const bad = !!range && (!!range.error || !!range.missing || (finished && !all))
  return (
    <p className="mt-3 min-h-10 text-sm text-neutral-400 min-[1280px]:min-h-5">
      {bad ? null : !all ? 'Checking slightly different versions…' : (
        <>
          With slightly different settings it usually {words.one} <span className="text-neutral-100">{pc(all.lo)} to {pc(all.hi)}</span>{two && <>, and <span className="text-neutral-100">{pc(two.pass)}</span> when entered 2 minutes late</>}{set.sz.startsWith('R') && ` (versions at ${sizeName(range!.sz, info.inst.micro, info.inst.code)})`}.{' '}
          <button type="button" className="text-neutral-200 underline underline-offset-4 hover:text-neutral-50" onClick={() => go('pass-range')} title={`The pass chance as a range for ${info.name}`}>Pass range</button>
        </>
      )}
    </p>
  )
}

export default function PassRange() {
  const { plan, set, info } = useApp(), t = useTerms(), $ = cash(plan), words = useWords()
  const { range, own, late, versions, finished } = useRange()
  const all = useMemo(() => spread(versions, (r) => r.pass), [versions])
  const days = useMemo(() => spread(versions, (r) => r.days), [versions])
  const money = useMemo(() => spread(versions, (r) => r.mid), [versions])
  const notice = range?.error ? <ErrorBox title="The pass range could not be worked out" detail={range.error} />
    : range?.missing ? <Box>The versions of this strategy are still being made in the background.</Box>
      : finished && !range!.log && !versions.length ? <Box>There are too few trades with real prices in this period. The versions stop at {day(range!.end)}.</Box> : null
  if (notice) return <div className="mx-auto w-full max-w-[1680px] space-y-4 p-4"><RulesLine />{notice}</div>

  const log = range?.log ?? null, two = late.find((r) => minutes(r) === 2), size = (sz: string) => sizeName(sz, info.inst.micro, info.inst.code)
  const risk = set.sz.startsWith('R') && !!range?.sz && !range.sz.startsWith('R')
  const gap = two && own ? Math.round((two.pass - own.pass) * 100) : null
  const wait = finished ? '—' : '…', soFar = finished ? '' : ', so far'
  const rows = [...(own ? [{ ...own, at: 0 }] : []), ...late.map((r) => ({ ...r, at: minutes(r) })).sort((a, b) => a.at - b.at)]
  return (
    <div className="mx-auto w-full max-w-[1680px] space-y-4 p-4">
      <RulesLine />
      <div className="text-sm text-neutral-400">
        <p role="status" className="min-h-5">
          {finished ? `${count(versions.length)} versions, each with all settings moved by up to ${pc(range!.near)}.` : range?.done ? `Working through the versions: ${count(range.done)} of ${count(range.total)}. The figures still move a little until all are done.` : 'Starting the versions…'}
        </p>
        <p className="min-h-5 text-xs text-neutral-500">{range?.end && `Real prices only, to ${day(range.end)}, so a figure can differ a little from the Evaluation page where the period goes further.`}</p>
        {risk && <p className="text-xs text-neutral-300">{size(set.sz)} is counted as {size(range.sz)} here, the average size in the log, because the versions have no starting stop to size by. The Evaluation page uses {size(set.sz)} itself.</p>}
      </div>

      <Panel title={`${t.chance}, as a range`} subtitle="The figure for one exact set of settings is one draw. These show how far it moves with slightly different ones.">
        <div className={'grid grid-cols-2 gap-x-6 gap-y-4 transition-opacity lg:grid-cols-4 ' + (finished ? '' : 'opacity-90')}>
          <Stat label="This version" value={log ? pc(log.pass) : wait} sub={`${size(range?.sz ?? set.sz)}${log ? `, ${count(log.n)} trades` : ''}`} />
          <Stat label="Usually" value={all ? `${pc(all.lo)} to ${pc(all.hi)}` : wait} sub={all ? `8 in 10 versions, middle ${pc(all.mid)}${soFar}` : '8 in 10 versions'} />
          <Stat label="2 minutes late" value={two ? pc(two.pass) : wait} sub={gap === null ? 'the same strategy, entered late' : gap ? `${points(gap)} ${gap < 0 ? 'below' : 'above'} on time${risk ? `, at ${size(range!.sz)}` : ''}` : 'the same as on time'} />
          <Stat label={`Median trading days ${words.days}`} value={log ? (log.days === null ? 'none did' : wholeDays(log.days)) : wait} sub={days ? `versions: ${wholeDays(days.lo)}${wholeDays(days.hi) === wholeDays(days.lo) ? '' : ` to ${wholeDays(days.hi)}`}${soFar}` : finished ? `no version ${words.one}` : 'days with a trade'} />
        </div>
        <p className="mt-4 min-h-10 border-t border-neutral-800 pt-3 text-base text-neutral-100 sm:min-h-6">
          {finished && own && all ? verdict(own, versions, words) : <span className="text-neutral-400">The verdict comes when all versions are in.</span>}
        </p>
      </Panel>

      <div className={'grid items-stretch gap-4 transition-opacity xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] ' + (finished ? '' : 'opacity-90')}>
        <Panel title="Where the versions land" subtitle={`${t.chance.replace(/^Chance/, 'The chance')}, version by version.`}>
          <Spread values={versions.map((r) => r.pass)} mine={own?.pass ?? null} lo={all?.lo} hi={all?.hi} />
        </Panel>
        <Panel title="Money" subtitle="Usual 12 months after fees, version by version.">
          {money ? (
            <>
              <Lines rows={[
                ['This version', own?.mid != null ? $(own.mid, true) : '—', tone(own?.mid)],
                ['A low one (1 in 10 is lower)', $(money.lo, true), tone(money.lo)],
                ['The middle version', $(money.mid, true), tone(money.mid)],
                ['A high one (1 in 10 is higher)', $(money.hi, true), tone(money.hi)],
                ['Versions whose usual year loses money', pc(versions.filter((r) => r.mid !== null && r.mid < 0).length / money.n), ''],
              ]} />
              <p className="mt-3 text-xs text-neutral-500">{money.n < versions.length ? `${count(versions.length - money.n)} versions have no full year and are not counted here. ` : ''}A usual year is the middle one of the 12-month stretches in the period{soFar}.</p>
            </>
          ) : (
            <p className="min-h-40 text-sm text-neutral-400">{!versions.length ? 'Working out…' : plan.priced === false ? "The plan's price is not known, so there is no money figure." : "There is no money figure: the plan's price is missing, or the period has no full year."}</p>
          )}
        </Panel>
      </div>

      <Panel title="Entering late" subtitle="This matters when the trades are taken by hand: every entry comes this many minutes after the signal.">
        <div className="grid items-start gap-x-8 gap-y-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="min-w-0 overflow-x-auto">
            <table className="w-full text-sm tabular-nums [&_td]:py-1.5 [&_td]:pl-3 [&_td]:text-right [&_th]:pb-1.5 [&_th]:pl-3 [&_th]:text-right [&_th]:align-bottom [&_th]:font-normal [&_tr>:first-child]:pl-0 [&_tr>:first-child]:text-left">
              <thead className="text-xs text-neutral-400"><tr><th>Minutes late</th><th>{t.chance.startsWith('Chance to') ? t.chance : 'Price covered'}</th><th>Median trading days</th><th>Usual 12 months after fees</th><th>12 months that lose</th></tr></thead>
              <tbody className="text-neutral-100">
                {[0, 1, 2, 3, 5, 10, 15].map((m) => {
                  const r = rows.find((x) => x.at === m)
                  return (
                    <tr key={m} className="border-t border-neutral-800">
                      <td className="text-neutral-400">{m ? m : '0, on time'}</td>
                      <td>{r ? pc(r.pass) : wait}</td>
                      <td>{r ? (r.days === null ? 'none did' : wholeDays(r.days)) : wait}</td>
                      <td className={tone(r?.mid)}>{r ? $(r.mid, true) : wait}</td>
                      <td>{r ? pc(r.lost) : wait}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-neutral-500">
              On time is this version run again by the same rules as the late ones{own && log && Math.abs(own.pass - log.pass) >= 0.005 ? `, so it can differ from "This version" (${pc(log.pass)})` : ''}.
              {finished && rows.some((r) => r.mid === null) ? ' A dash: the price or a full year is missing.' : ''}
            </p>
          </div>
          <Late rows={rows} lo={all?.lo} hi={all?.hi} />
        </div>
      </Panel>
    </div>
  )
}

function Box({ children }: { children: ReactNode }) {
  return <div className="surface rounded-md border border-neutral-800 px-5 py-4 text-neutral-300">{children}</div>
}

function verdict(own: Result, versions: Result[], words: ReturnType<typeof useWords>) {
  const share = (f: (v: number) => boolean) => versions.filter((r) => f(r.pass)).length / versions.length
  const less = share((v) => v < own.pass - 1e-9), more = share((v) => v > own.pass + 1e-9), ten = (v: number) => `${Math.round(v * 10)} of 10 versions`
  if (!less && !more) return `Every version ${words.one} equally often, so this figure does not hang on the exact settings.`
  if (less >= 0.75) return `The number for this version is on the lucky side: ${ten(less)} ${words.many} less often.`
  if (more >= 0.75) return `The number for this version is on the unlucky side: ${ten(more)} ${words.many} more often.`
  return `The number for this version is typical: ${ten(less)} ${words.many} less often, ${ten(more)} more often.`
}

function Lines({ rows }: { rows: [string, string, string][] }) {
  return (
    <dl className="text-sm">
      {rows.map(([k, v, c]) => (
        <div key={k} className="flex items-baseline justify-between gap-4 border-t border-neutral-800 py-2 first:border-t-0">
          <dt className="text-neutral-400">{k}</dt>
          <dd className={'whitespace-nowrap tabular-nums ' + (c || 'text-neutral-100')}>{v}</dd>
        </div>
      ))}
    </dl>
  )
}

/** How many versions have each pass chance, with this version marked and the middle 8 in 10 shaded. */
function Spread({ values, mine, lo, hi }: { values: number[]; mine: number | null; lo?: number; hi?: number }) {
  const { rows, width, domain, ticks } = useMemo(() => {
    const p = [...values, ...(mine === null ? [] : [mine])].map((v) => v * 100), min = p.length ? Math.min(...p) : 0, max = p.length ? Math.max(...p) : 100
    const width = [0.5, 1, 2, 2.5, 5].find((w) => (max - min) / w <= 30) ?? 5
    const from = Math.max(0, Math.floor(min / width - 1) * width), to = Math.min(100, Math.ceil(max / width + 1) * width), n = Math.max(1, Math.round((to - from) / width))
    return {
      width, domain: [from, to], ticks: niceAxis([from, to], 7).ticks.filter((t) => t >= from && t <= to),
      rows: bins(values.map((v) => v * 100), from, to, n).map((c, i) => ({ x: from + (i + 0.5) * width, n: c })),
    }
  }, [values, mine])
  const most = niceAxis([0, Math.max(1, ...rows.map((r) => r.n))], 4)
  return (
    <>
      <ChartTitle legend={<>
        {mine !== null && <Key color="var(--color-neutral-50)" glyph="│">This version, {pc(mine)}</Key>}
        <Key color="var(--color-neutral-700)" glyph="■">Middle 8 in 10</Key>
      </>}>Versions</ChartTitle>
      <ResponsiveContainer width="100%" height={270}>
        <BarChart data={rows} margin={{ top: 8, right: 16, bottom: 18, left: 0 }} barCategoryGap={1}>
          <CartesianGrid vertical={false} stroke={COLORS.grid} />
          <XAxis dataKey="x" type="number" domain={domain} ticks={ticks} interval={0} tick={AXIS_TICK} stroke={COLORS.axis} tickLine={false} tickFormatter={(v: number) => `${v}%`} label={{ value: 'Chance', position: 'bottom', offset: 2, fill: COLORS.tick, fontSize: 12 }} />
          {valueAxis(count, { domain: most.domain, ticks: most.ticks.filter(Number.isInteger), width: 44 })}
          {lo !== undefined && hi !== undefined && <ReferenceArea x1={lo * 100} x2={hi * 100} fill="var(--color-neutral-700)" fillOpacity={0.35} stroke="none" />}
          <Tooltip {...TOOLTIP_STYLE} isAnimationActive={false} cursor={{ fill: 'var(--color-neutral-500)', fillOpacity: 0.2 }} formatter={(v: unknown) => [count(Number(v)), 'Versions']} labelFormatter={(v: unknown) => `${Number(v) - width / 2}% to ${Number(v) + width / 2}%`} />
          <Bar dataKey="n" fill={COLORS.benchmark} isAnimationActive={false} />
          {mine !== null && <ReferenceLine x={mine * 100} stroke="var(--color-neutral-50)" strokeWidth={2} />}
        </BarChart>
      </ResponsiveContainer>
    </>
  )
}

function Late({ rows, lo, hi }: { rows: (Result & { at: number })[]; lo?: number; hi?: number }) {
  const axis = niceAxis([...rows.map((r) => r.pass * 100), ...(lo === undefined || hi === undefined ? [] : [lo * 100, hi * 100])], 4)
  return (
    <div className="min-w-0">
      <ChartTitle legend={<>
        <Key color="var(--color-neutral-50)">Entered late</Key>
        <Key color="var(--color-neutral-700)" glyph="■">Middle 8 in 10 versions</Key>
      </>}>Chance</ChartTitle>
      <ResponsiveContainer width="100%" height={230}>
        <LineChart data={rows.map((r) => ({ x: r.at, y: r.pass * 100 }))} margin={{ top: 8, right: 16, bottom: 18, left: 0 }}>
          <CartesianGrid vertical={false} stroke={COLORS.grid} />
          <XAxis dataKey="x" type="number" domain={[0, 15]} ticks={[0, 1, 2, 3, 5, 10, 15]} interval={0} tick={AXIS_TICK} stroke={COLORS.axis} tickLine={false} label={{ value: 'Minutes late', position: 'bottom', offset: 2, fill: COLORS.tick, fontSize: 12 }} />
          {valueAxis((v) => `${v}%`, { domain: axis.domain, ticks: axis.ticks, width: 44 })}
          {lo !== undefined && hi !== undefined && <ReferenceArea y1={lo * 100} y2={hi * 100} fill="var(--color-neutral-700)" fillOpacity={0.35} stroke="none" />}
          <Tooltip {...TOOLTIP_STYLE} isAnimationActive={false} cursor={{ stroke: COLORS.axis }} formatter={(v: unknown) => [`${Math.round(Number(v))}%`, 'Chance']} labelFormatter={(v: unknown) => (Number(v) ? `${v} ${v === 1 ? 'minute' : 'minutes'} late` : 'On time')} />
          <Line dataKey="y" stroke="var(--color-neutral-50)" strokeWidth={2} dot={{ r: 3, fill: 'var(--color-neutral-50)', stroke: 'none' }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
