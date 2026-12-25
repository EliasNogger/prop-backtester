export const NAV = [
  { title: '', pages: [{ id: 'overview', name: 'Overview' }, { id: 'chart', name: 'Chart' }] },
  { title: '$100,000 account', pages: [{ id: 'performance', name: 'Performance' }, { id: 'statistics', name: 'Statistics' }, { id: 'trades', name: 'Trades' }, { id: 'markets', name: 'Market conditions' }, { id: 'filters', name: 'Filter tester' }, { id: 'monte-carlo', name: 'Monte Carlo' }, { id: 'report', name: 'Full report' }] },
  { title: 'Prop account', pages: [{ id: 'my-accounts', name: 'My accounts' }, { id: 'best', name: 'Best strategy' }, { id: 'finder', name: 'Plan finder' }, { id: 'evaluation', name: 'Evaluation' }, { id: 'pass-range', name: 'Pass range' }, { id: 'stress', name: 'Stress test' }, { id: 'payouts', name: 'Payouts' }, { id: 'sizes', name: 'Sizes' }, { id: 'stages', name: 'Stage plan' }, { id: 'accounts', name: 'Several accounts' }] },
  { title: 'Robustness', pages: [{ id: 'scoreboard', name: 'Scoreboard' }, { id: 'other-settings', name: 'Other settings' }, { id: 'luck', name: 'Luck' }, { id: 'noise', name: 'Noise and late entries' }, { id: 'regimes', name: 'Market changes' }, { id: 'walk-forward', name: 'Walk-forward' }, { id: 'random-entries', name: 'Random entries' }, { id: 'sp-test', name: 'S&P test' }, { id: 'look-ahead', name: 'Look-ahead test' }] },
  { title: 'All strategies', pages: [{ id: 'today', name: 'Today' }, { id: 'compare', name: 'Compare' }, { id: 'forward', name: 'Forward test' }] },
  { title: 'Records', pages: [{ id: 'runs', name: 'Saved runs' }, { id: 'rules', name: 'Rules and log' }] },
]
/** The pages with the robustness checks, which always look at the same years. */
export const isRobust = (page: string) => NAV.find((g) => g.title === 'Robustness')!.pages.some((p) => p.id === page)
/** The pages that only make sense for a prop account. */
export const isProp = (page: string) => NAV.find((g) => g.title === 'Prop account')!.pages.some((p) => p.id === page)
