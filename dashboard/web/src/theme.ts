// Colours and common settings of the graphs. Greys only; green and red stay for profit and loss, pass and fail.
const grey = (step: number) => `var(--color-neutral-${step})`, up = 'var(--up)', down = 'var(--down)'
export const COLORS = {
  up, down, long: up, short: down, drawdown: down, var: down,
  strategy: grey(100), fan: grey(100), exit: grey(200), path: grey(300), score: grey(300), beta: grey(300), exposure: grey(300),
  tick: grey(400), hist: grey(400), oos: grey(400), vol: grey(400), entryBand: grey(400),
  benchmark: grey(500), split: grey(500), exitBand: grey(500), betaUsed: grey(500), fixed: grey(500), axis: grey(700), grid: grey(800),
} as const
/** Graphs with this name mark the same day together. */
export const BACKTEST_SYNC_ID = 'account'
export const AXIS_TICK = { fontSize: 12, fill: COLORS.tick }
export const CHART_MARGIN = { left: 0, right: 16, top: 8, bottom: 0 }
export const TOOLTIP_STYLE = {
  contentStyle: { padding: '7px 10px', fontSize: 12, lineHeight: '18px', borderRadius: 6, border: `1px solid ${grey(700)}`, background: grey(900) },
  itemStyle: { color: grey(100), padding: 0 }, labelStyle: { color: grey(400), marginBottom: 2 },
}
