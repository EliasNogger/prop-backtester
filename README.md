# prop-backtester

Would your strategy pass a prop firm's evaluation, and would it earn anything afterwards? This dashboard takes the trades of a backtest you already have and runs them through the rules of real prop accounts: every possible starting day, thousands of random orders, the funded stage and the payouts.

It runs on your own computer, sends your trades nowhere and never places an order.

![The Overview page with a made-up placeholder](docs/overview.png)

![The Chart page: made-up candles, the trades and the account below them](docs/chart.png)

> [!IMPORTANT]
> **The three strategies in here are hypothetical placeholders.** "Hypothetical A, B and C" are made-up trades on made-up prices. They exist only so the pages have something to show. They are profitable because the made-up prices were given trends. They are not real strategies, not real results and not something to trade.

> [!NOTE]
> **You need your own historical data.** No real NQ prices are included, because they are usually licensed. Bring your own 1-minute history: see [Your own historical data](#your-own-historical-data).

## Start

You need [Python](https://www.python.org) 3.12 or newer and [Node.js](https://nodejs.org) 22 or newer.

```
git clone https://github.com/EliasNogger/prop-backtester
cd prop-backtester
.\start.bat      # Windows
sh start.sh      # macOS and Linux
```

The first start installs the packages, makes the example prices and builds the pages. After that the dashboard opens at http://127.0.0.1:8140, or the next free number when that one is taken. The Robustness pages fill in while a calculation runs in the background; set `NO_ROBUST=1` to leave it out.

## What it does

| Part | What you see |
|---|---|
| **Overview, Chart** | The result as a $100,000 account or as a prop account, and every trade on the candles with its stop, trailing stop, target and exit reason |
| **$100,000 account** | Performance against holding NQ, statistics, all trades, market conditions, a filter tester, Monte Carlo and a full report |
| **Prop account** | Pass chance from every starting day, median days to pass, stress tests, payouts and income over a year, sizes, a plan with a size per stage, several accounts at once, a plan finder, and your own accounts |
| **Robustness** | Other settings, shuffled and noisy prices, late entries, market changes, walk-forward, random entries, a second market and a look-ahead test |
| **All strategies** | Today, a comparison with correlations, and a forward test |

The rules cover Topstep, Lucid Trading, MyFundedFutures, FundedNext Futures, FTMO Futures, TradeDay, Alpha Futures, Take Profit Trader and Vest: drawdown type, daily limits, consistency, minimum days, scaling, news, inactivity, prices, resets and payouts. **They were collected in December 2026. Firms change their rules often, so check with the firm before you pay for anything.**

## Your own trades

```
.venv\Scripts\python tools/import_trades.py trades.csv --id my-strategy --name "My strategy"
.venv\Scripts\python tools/update.py
```

(`.venv/bin/python` on macOS and Linux.) The csv needs `date, side, entry_time, entry_price, exit_time, exit_price` in New York time, for one NQ contract. `reason, points, stop, target, mae, mfe, exit_date` are used when they are there. Without `stop` some sizes can't be chosen, and without `mae` a prop account can only be checked at the close of each trade.

The Robustness pages need your rules, not only your trades: see [CLAUDE.md](CLAUDE.md), "Add rules".

## Your own historical data

The candles you see at first are made up. To see your trades on real candles, and for market conditions, the comparison with holding NQ and the Robustness pages, you need 1-minute NQ prices that cover the same years as your trades. You can get them from a market data provider, or export them from your trading platform if it allows that.

| The csv needs | |
|---|---|
| a time column | `time`, `date`, `datetime`, `timestamp` or `ts`: the **start** of each minute |
| `open`, `high`, `low`, `close` | |
| `volume`, `contract` | optional. With `contract` (such as NQH26) the switch to the next contract is not mistaken for a price move |

```
.venv\Scripts\python tools/import_prices.py prices.csv --tz America/New_York
```

`--tz` is the clock your file uses. Then:

1. Set the first and last day in `years.json`.
2. Take the placeholders out of `design/strategies/list.js` and delete `robust/rules/example.py`: they belong to the made-up prices.
3. Run `.venv\Scripts\python tools/update.py` and start the dashboard again.

The S&P test on the Robustness pages needs S&P 500 futures prices too: the same command with `--es`.

Your prices stay on your computer: `data/` is ignored by git. Keep it that way, because most data licences don't allow sharing them.

## With Claude

Open the folder in [Claude Code](https://claude.com/claude-code). [CLAUDE.md](CLAUDE.md) tells it how everything fits together, so you can ask things like "add my strategy from this csv" or "add this prop plan".

## Good to know

- A backtest is not a promise. Pass chances assume the future looks like the log.
- When the order inside a trade isn't known, the worst open loss is taken to come before the best open profit.
- Only NQ and MNQ are tested.
- The chart is made with [Lightweight Charts™](https://www.tradingview.com/lightweight-charts/) by TradingView. If you have your own licence for TradingView's Advanced Charts, put the library in `charting_library/` and the Chart page uses it.
- This is not financial advice, and the project has no connection to any of the firms.

## Licence

[MIT](LICENSE). Parts by others are listed in [THIRD_PARTY.md](THIRD_PARTY.md).
