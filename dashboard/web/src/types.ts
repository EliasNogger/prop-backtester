// What the server sends back for the $100,000 account (dashboard/desk.py and measure.py). Shares are plain numbers: 0.01 is 1%.
type N = number | null
/** is: the first 70% of the days, oos: the last 30%, full: all of them. */
export type SegmentKey = 'is' | 'oos' | 'full'
type PerSegment<T> = Record<SegmentKey, T | null>

export type Metrics = Record<'total_return' | 'cagr' | 'max_drawdown' | 'pct_days_in_market' | 'avg_gross_exposure' | 'n_days', number>
  & Record<'ann_vol' | 'sharpe' | 'sortino' | 'beta_spy' | 'corr_spy' | 'win_rate' | 'n_closed_trades' | 'n_open_trades' | 'avg_holding_days' | 'ann_turnover' | 'ann_cost_drag', N>
  & { sharpe_ci95: [number, number] | null }
export type Series = { dates: string[]; is_oos: boolean[] } & Record<'equity' | 'benchmark_equity' | 'drawdown' | 'daily_return' | 'rolling_sharpe' | 'rolling_beta', N[]>
type Compounded = { year: number; strategy: number; benchmark: number; partial: boolean }
export type CalendarReturns = { monthly: (Compounded & { month: number })[]; annual: Compounded[] }
/** Slippage in ticks a side, though the names say bps. */
export type CostSensitivity = { cost_bps: number[]; sharpe: PerSegment<N[]>; break_even_bps: Record<SegmentKey, N> }
export type BacktestResponse = {
  resolved: { cost_bps: number; first_evaluated_date: string; split_date: string; end: string; initial_capital: number }
  series: Series; metrics: PerSegment<Metrics>; benchmark_metrics: PerSegment<Metrics>
  cost_sensitivity: CostSensitivity | null; calendar: CalendarReturns
  ruined: boolean; ruin_date: string | null; warnings: string[]
}

type Tails = Record<'var95' | 'var99' | 'cvar95' | 'cvar99', number>
export type ModelResult = Tails & { bands: Record<'p5' | 'p25' | 'p50' | 'p75' | 'p95', number[]>; sample_paths: number[][]; hist_counts: number[]; elapsed_ms: number }
export type MonteCarloResponse = Record<'gbm' | 'bootstrap' | 'stationary', ModelResult> & {
  resolved: Record<'horizon' | 'n_paths' | 'block_len' | 'seed' | 'n_hist' | 'mu_daily' | 'sigma_daily', number> & { zero_drift: boolean; block_len_used: { circular: number; stationary: number } }
  closed_form_gbm: Tails; hist_edges: number[]; elapsed_ms_total: number
}
