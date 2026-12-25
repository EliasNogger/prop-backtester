// One account in a line of text: its dates, how long it took and why it went on.
import { day, pc, usd } from './app'
import type { goalLine } from './goal-line'
import type { Start } from './prop'

const WHY = { floor: 'it hit the loss floor', daily: 'it hit the daily loss limit', time: 'it ran out of time', idle: 'too long without a trade' }
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** good: what the plan calls a pass. dateOf: the date of the account's i-th trading day. cuts: what a day is stopped at with "Cut winners" on, none when off. */
export function accountLine(s: Start, { target, stages }: ReturnType<typeof goalLine>, good: string, dateOf: (i: number) => string, cuts: number[] = []) {
  const d0 = dateOf(1), d1 = s.d1 > d0 ? s.d1 : d0, calendar = (Date.parse(d1) - Date.parse(d0)) / 864e5 + 1
  const from = day(d0).slice(0, d0.slice(0, 4) === d1.slice(0, 4) ? -5 : undefined)
  const out = [`${d0 === d1 ? day(d0) : `${from} to ${day(d1)}`}: ${many(s.days, 'trading day')}, ${calendar} on the calendar.`]
  for (const [k, g] of stages.entries()) {
    const round = stages.length > 1 || s.rounds ? `Round ${k + 1}: ` : '', need = target[g.to] ?? g.goal
    const big = g.best && g.share ? `the best day (${usd(g.best.size, true)}) was more than ${pc(g.share)} of the profit` : ''
    const few = `at least ${g.minDays} trading days are needed`
    if (g.reached !== null) {
      const first = `${round}${usd(g.goal)} reached on day ${g.reached}`
      if (g.passed === g.reached) out.push(`${first} and ${good} at once.`)
      else {
        const why = g.held === 'consistency' || g.held === 'both' ? `, but ${big}, so it needed ${usd(need)}.${g.held === 'both' ? ` Also ${few}.` : ''}` : g.held === 'minimum' ? `, but ${few}.` : '.'
        out.push(first + why)
        if (g.passed !== null) out.push(`${good[0].toUpperCase()}${good.slice(1)} on day ${g.passed}.`)
      }
    }
    if (g.passed !== null) continue
    const head = g.reached === null ? round : ''
    if (s.end === 'fail') out.push(`${head}${head ? 'failed' : 'Failed'} on day ${s.days}: ${WHY[s.why ?? 'floor']}.`)
    else {
      const has = g.to > g.from ? s.path[g.to] : 0, raised = g.reached === null && need > g.goal ? `, raised from ${usd(g.goal)} because ${big}` : ''
      out.push(`${head}${head ? 'still' : 'Still'} open at the end of the data: ${usd(has)} of ${usd(need)}${raised}.`)
    }
  }
  // A day that was stopped made exactly the amount.
  const cut = stages.flatMap((g) => s.path.flatMap((v, i) => (i > g.from && i <= g.to && cuts.some((c) => Math.abs(v - (i === g.from + 1 ? 0 : s.path[i - 1]) - c) < 0.01) ? [i] : [])))
  if (cut.length) out.push(`Winner cut on day${cut.length > 1 ? 's' : ''} ${cut.length > 6 ? `${cut.slice(0, 6).join(', ')} and ${cut.length - 6} more` : cut.join(', ')}: the box above keeps the strategy's whole trade, its label has the account's result.`)
  return out.join(' ')
}
