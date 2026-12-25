// jquantstats' full table in readable form: which group a figure belongs to, its plain name, how to write it, and what it means.
import { pc } from './app'
import { DASH } from './format'
import { count, num } from './stat-log'

export type Metric = { Metric: string; Strategy: number | null; NQ: number | null }
/** pct: percent points; part: a share of 1; hundredth: 100 times a plain number. */
type Kind = 'pct' | 'part' | 'num' | 'days' | 'count' | 'hundredth'
type Entry = [name: string, label: string, kind: Kind, hint?: string]

const GROUPS: [string, Entry[]][] = [
  ['Return', [
    ['Cumulative Return', 'Total return', 'pct'], ['CAGR', 'A year, compounded', 'pct'], ['Avg. Return', 'Average day, days without a result left out', 'pct'],
    ['Expected Daily', 'Average day', 'pct', 'Geometric average over every day'], ['Expected Monthly', 'Average month', 'pct', 'Geometric average of the calendar months'], ['Expected Yearly', 'Average calendar year', 'pct', 'Geometric average of the calendar years'],
    ['MTD', 'Last calendar month', 'pct', 'From the first of the period’s last month'], ['3M', 'Last 3 months', 'pct'], ['6M', 'Last 6 months', 'pct'], ['YTD', 'Last calendar year', 'pct', 'From January 1 of the period’s last year'], ['1Y', 'Last 12 months', 'pct'],
    ['3Y (ann.)', 'Last 3 years, a year', 'pct'], ['5Y (ann.)', 'Last 5 years, a year', 'pct'], ['All-time (ann.)', 'Whole period, a year', 'pct'],
  ]],
  ['Risk', [
    ['Volatility (ann.)', 'Volatility a year', 'pct'], ['Max Drawdown', 'Deepest drawdown', 'pct'], ['Max DD Duration', 'Longest drawdown', 'days', 'Calendar days'], ['Avg Drawdown', 'Average drawdown', 'pct', 'Average depth of the days below the best point'],
    ['Ulcer Index', 'Ulcer index', 'part', 'Typical depth below the best point, with deep falls counting more'], ['Daily VaR', 'Loss on 1 day in 20', 'pct', 'Value at risk 95%, from a normal curve. The shape section uses the real days instead'], ['Expected Shortfall (cVaR)', 'Average beyond that', 'pct', 'Expected shortfall 95%, from a normal curve'],
    ['Best Day', 'Best day', 'pct'], ['Worst Day', 'Worst day', 'pct'], ['Skew', 'Skew', 'num', 'Above 0: surprises are more often wins'], ['Kurtosis', 'Kurtosis', 'num', '0 is a normal curve; higher means more extreme days'], ['Risk of Ruin', 'Risk of ruin', 'pct', 'jquantstats’ formula, from the share of winning days only. It ignores the size of the losses'],
  ]],
  ['Return for the risk', [
    ['Sharpe', 'Sharpe', 'num'], ['Smart Sharpe', 'Smart Sharpe', 'num', 'Sharpe, lowered when one day’s result is linked to the next'], ['Prob. Sharpe Ratio', 'Chance that the true Sharpe is above 0', 'pct'], ['Sortino', 'Sortino', 'num', 'Like Sharpe, but only losing days count as risk'], ['Sortino / √2', 'Sortino ÷ √2', 'num', 'Puts Sortino on the same scale as Sharpe'],
    ['Smart Sortino', 'Smart Sortino', 'num'], ['Smart Sortino / √2', 'Smart Sortino ÷ √2', 'num'], ['Calmar', 'Calmar', 'num', 'Return a year divided by the deepest drawdown'], ['Omega', 'Omega', 'num', 'All gains divided by all losses, by day'], ['Recovery Factor', 'Recovery factor', 'num', 'Total return divided by the deepest drawdown'],
    ['Ulcer Performance Index', 'Ulcer performance', 'num', 'Total return divided by the ulcer index'], ['Serenity Index', 'Serenity', 'num', 'Return against how deep and how extreme the falls are'], ['Risk-Return Ratio', 'Average day ÷ its spread', 'num'], ['Risk-Adjusted Return', 'Return a year ÷ time in the market', 'pct'], ['Kelly Criterion', 'Kelly share', 'pct', 'What the Kelly formula would put at risk. Not a recommendation'],
  ]],
  ['Winning and losing days', [
    ['Time in Market', 'Days with a result', 'pct'], ['Win Rate', 'Days won', 'pct', 'Of the days with a result'], ['Monthly Win Rate', 'Months won', 'pct'], ['Avg. Win', 'Average winning day', 'pct'], ['Avg. Loss', 'Average losing day', 'pct'], ['Win/Loss Ratio', 'Average win ÷ loss', 'num'], ['Payoff Ratio', 'Payoff ratio', 'num', 'The same as average win ÷ loss'],
    ['Profit Factor', 'Profit factor, by day', 'num'], ['Profit Ratio', 'Profit ratio', 'num'], ['Gain/Pain Ratio', 'Gain ÷ pain, days', 'num', 'Net result divided by the sum of all losing days'], ['Gain/Pain (1M)', 'Gain ÷ pain, months', 'num'], ['Tail Ratio', 'Tail ratio', 'num', 'Big wins ÷ big losses as under Shape, but read between two neighbouring days instead of at one'],
    ['Common Sense Ratio', 'Common sense ratio', 'num', 'Profit factor times big wins ÷ big losses'], ['CPC Index', 'CPC index', 'num', 'Profit factor times days won times average win ÷ loss'], ['Outlier Win Ratio', 'Largest wins ÷ average win', 'num'], ['Outlier Loss Ratio', 'Largest losses ÷ average loss', 'num'], ['Max Consecutive Wins', 'Most winning days in a row', 'count'], ['Max Consecutive Losses', 'Most losing days in a row', 'count'],
  ]],
  ['Against NQ', [['Alpha', 'Alpha a year', 'pct'], ['Beta', 'Beta', 'num'], ['Correlation', 'Correlation', 'hundredth'], ['R²', 'R²', 'part'], ['Treynor Ratio', 'Treynor', 'num', 'Return divided by beta. Says little when beta is near 0']]],
]
const write = (raw: number | null, kind: Kind) => {
  if (raw === null || !Number.isFinite(raw)) return DASH
  const v = Number(raw.toPrecision(10))
  if (kind === 'pct') return pc(v / 100, 2)
  if (kind === 'part') return pc(v, 2)
  if (kind === 'days') return `${count(v)} days`
  return kind === 'count' ? count(v) : num(kind === 'hundredth' ? v / 100 : v, Math.abs(v) >= 1000 ? 0 : 2)
}
export type MetricRow = { name: string; label: string; hint?: string; strategy: string; nq: string }
/** `years`: length of the period. The last 3 months to 5 years are left out when the period is shorter. */
export function metricGroups(metrics: Metric[], years: number): [string, MetricRow[]][] {
  const left = new Map(metrics.map((m) => [m.Metric, m]))
  const out = GROUPS.map(([title, list]): [string, MetricRow[]] => [title, list.flatMap(([name, label, kind, hint]) => {
    const m = left.get(name)
    if (!m) return []
    left.delete(name)
    const long = { '3M': 0.25, '6M': 0.5, '1Y': 1, '3Y (ann.)': 3, '5Y (ann.)': 5 }[name] ?? 0
    return years < long - 0.02 ? [{ name, label, hint: 'The period is shorter', strategy: DASH, nq: DASH }] : [{ name, label, hint, strategy: write(m.Strategy, kind), nq: write(m.NQ, kind) }]
  })])
  if (left.size) out.push(['Other', [...left.values()].map((m) => ({ name: m.Metric, label: m.Metric, strategy: write(m.Strategy, 'num'), nq: write(m.NQ, 'num') }))])
  return out
}
