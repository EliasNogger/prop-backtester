// Plain functions behind the Scoreboard, Market changes and Walk-forward pages: no numbers are made here, only picked and put into words.
import { CHECKS, type BoardRow, type Check, type Status } from './robust'

export const NONE = '–'
export const num2 = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? NONE : v.toFixed(2).replace('-', '−'))

export type Filter = 'all' | 'holds' | 'fails'
/** Holds everywhere: all six checks are there and hold. Fails something: any one fails. */
export function passes(row: BoardRow | undefined, filter: Filter) {
  if (filter === 'all') return true
  if (!row) return false
  return filter === 'holds' ? CHECKS.every((c) => row.verdicts[c.id] === 'holds') : CHECKS.some((c) => row.verdicts[c.id] === 'fails')
}

/** The catalog's strategies in their families, inside each the highest profit factor first, the ones without one last. */
export function families<S extends { id: string; group: string }>(groups: readonly string[], list: readonly S[], rows: ReadonlyMap<string, BoardRow>, filter: Filter) {
  const pf = (s: S) => rows.get(s.id)?.pf ?? -Infinity
  return groups.map((name) => ({ name, list: list.filter((s) => s.group === name && passes(rows.get(s.id), filter)).sort((a, b) => (pf(b) === pf(a) ? 0 : pf(b) - pf(a))) })).filter((g) => g.list.length)
}

const k = (v: number) => `${v < 0 ? '−' : ''}$${Math.abs(v) >= 1000 ? `${(Math.abs(v) / 1000).toFixed(1)}k` : Math.round(Math.abs(v))}`
/** Out of 100 shuffled markets, how many did as well. The chance counts the real market as one more, so it is taken off again. */
export function asGood(chance: number, done: number) {
  const beat = Math.max(0, Math.round(chance * (done + 1) - 1)), per = (100 * beat) / done
  return beat === 0 ? '0' : per < 0.1 ? 'under 0.1' : per < 10 ? String(Number(per.toFixed(1))) : String(Math.round(per))
}
const share = (v: number) => {
  const n = Math.round(100 * v)
  return `${n === 100 && v < 1 ? 99 : n === 0 && v > 0 ? 1 : (n === 80 && v < 0.8) || (n === 50 && v < 0.5) ? n - 1 : n}%`
}
/** The key number of one check, its unit in a few words, and the longer text shown on pointing at it. null: there is no number. */
export function keyNumber(check: Check, r: BoardRow): { value: string; unit: string; tip: string; loss?: boolean } | null {
  if (check === 'settings') return r.share === null ? null : { value: share(r.share), unit: 'of versions', tip: `${share(r.share)} of the changed versions made money in all three stretches of years` }
  if (check === 'shuffle') return r.chance === null || !r.shuffled ? null : { value: asGood(r.chance, r.shuffled), unit: 'of 100', tip: `Of 100 shuffled markets, ${asGood(r.chance, r.shuffled)} did as well (${r.shuffled.toLocaleString('en-US')} tried)` }
  if (check === 'noise') return r.kept === null ? null : { value: `${Math.round(100 * r.kept)}%`.replace('-', '−'), unit: 'edge kept', tip: `The middle noisy run kept ${Math.round(100 * r.kept)}% of the edge${r.money === null ? '' : `; ${share(r.money)} of runs made money`}` }
  if (check === 'late') return r.late === null || r.slip === null ? null : { value: num2(Math.min(r.late, r.slip)), unit: 'PF', loss: Math.min(r.late, r.slip) < 1, tip: `Profit factor ${num2(r.late)} entering 2 minutes late, ${num2(r.slip)} with 2 ticks of slippage a side. The lower one is shown.` }
  if (check === 'regime') return r.worst === null ? null : { value: num2(r.worst), unit: 'PF', loss: r.worst < 1, tip: `Lowest middle profit factor when one kind of day becomes two thirds of all days: ${num2(r.worst)}` }
  return r.walk === null || r.fixed === null ? null : { value: k(r.walk), unit: `vs ${k(r.fixed)}`, loss: r.walk < 0, tip: `Walk-forward made ${k(r.walk)}, the fixed settings ${k(r.fixed)} over the same years, 1 MNQ` }
}
/** Why a check has no number for a strategy that has been checked. */
export const missing = (check: Check, r: BoardRow) => (check === 'noise' && r.verdicts.noise ? 'No profit to keep: profit factor is 1 or less' : 'Not enough data to judge this check')

/** Where the settings check does not hold and the strategy's own settings lost money in some years. Unknown (no list) says nothing. */
export function lostNote(check: Check, r: BoardRow) {
  if (check !== 'settings' || r.verdicts.settings === 'holds' || !r.lost?.length) return null
  const years = r.lost.map((x) => x.replace(' to ', '–')).join(' and ')
  return { short: `lost in ${years}`, tip: `Its own settings lost money in ${years} too, so this is about those years, not about sensitive settings.` }
}

export function duration(seconds: number) {
  const m = Math.max(1, Math.round(seconds / 60))
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`
}
/** The background run in one sentence. */
export function runLine(s: Status) {
  const done = s.done ?? 0, total = s.total ?? 0, part = total > 0 ? Math.min(1, done / total) : null
  const count = part === null ? '' : `${done.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} (${Math.floor(100 * part)}%)`
  const text = s.state === 'running' ? (count ? `Checking: ${count}, ${s.left == null ? 'time left not known yet' : `about ${duration(s.left)} left`}.` : 'Checking: getting ready.')
    : s.state === 'stopped' ? `Paused${count ? ` at ${count}` : ''}.` : s.state === 'done' ? `All checks are finished${count ? `: ${count}` : ''}.` : 'The checks have not been started.'
  const at = s.at ? new Date(s.at) : null
  return { text, part, updated: at && !Number.isNaN(+at) ? at.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '' }
}
/** "made money in 98 of 100 outcomes", never rounded to none or all when it is not. */
export function outOf100(part: number) {
  const n = Math.round(100 * part)
  return n === 100 && part < 1 ? 'more than 99 of 100' : n === 0 && part > 0 ? 'fewer than 1 of 100' : `${n} of 100`
}
