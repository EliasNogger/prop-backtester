# prop-backtester: guide for Claude

A local dashboard that runs the trades of finished backtests through prop firm rules. It simulates only: nothing here may ever place an order. Read this file first; it covers the whole project.

**The three strategies "Hypothetical A, B, C" are made up, on made-up prices. They are only there for the visuals. Never present their numbers as results, and never tune anything on them.**

**No real prices are included.** People need their own 1-minute history (see "Add prices"). Say so when someone wants real candles or robustness checks of their own strategy, and never add price data to git.

## Commands

Python is `.venv\Scripts\python` on Windows and `.venv/bin/python` elsewhere.

| | |
|---|---|
| Start, installs what is missing | `start.bat` or `sh start.sh` |
| Server only | `python -X utf8 dashboard/server.py` (`PORT=8150`, `NO_ROBUST=1` to skip the long checks) |
| Work on the pages | `npm run dev` in `dashboard/web`, with the server running (`SERVER=http://127.0.0.1:8150` for another port) |
| Check | in `dashboard/web`: `npx tsc -b`, `npm run lint`, `npx vitest run`, `npm run build` |
| After changing a strategy, prices or `years.json` | `python tools/update.py`, then restart the server |
| Example data again | `python tools/make_example.py` (`--prices` only the prices, `--new` over what is there) |

The server serves `dashboard/web/dist`: after changing a page run `npm run build` and reload.

## Map

| Folder | What |
|---|---|
| `design/strategies/<id>/` | One strategy: `info.js`, `trades.js` and, when every trade has a stop path, `stops.js`. `list.js` is the menu. `compare.js`, `plans*.js` are made by `tools/update.py` |
| `design/*.js` | The first calculation engine, plain JavaScript run in Node and in the browser. `log.js` reads a log, `funded.js` has Topstep 50K and Vest and the evaluation and payout rules, `stages.js` the Stage plan, `build_*.js` make the files above |
| `design/markets/nq.js` | One row per trading day, made by `tools/import_prices.py` |
| `dashboard/server.py` | FastAPI: all addresses under `/api`, saved runs, your own accounts, starts the background work |
| `dashboard/desk.py` | Trades as accounts, days and figures. `measure.py` has the statistics, `features.py` the market conditions, `tags.py`/`ways.py` group trades by them, `news.py` marks releases, `late_exits.py` works out what exits a few minutes late would have done |
| `dashboard/plans.py`, `plans/*.json` | The researched rules of all other firms, turned into one shape |
| `dashboard/web/src/` | The pages. React 19, Recharts, Tailwind 4. `nav.ts` lists them, `pages/` has one file each, `app.ts` the settings and types |
| `dashboard/web/src/prop.ts` and the workers | The prop account engine the pages use. `propsim/` is LuxAlgo's simulator, used as a second opinion: leave its code as it is |
| `robust/` | The robustness checks with Numba. `rules/*.py` holds strategies as code, `base.py` the ground, `checks_run.py` the runs, `checks_report.py` the verdicts |
| `chart/` | The page in the Chart frame: `lite.html` (Lightweight Charts), `tradingview.html` (only used with a library of your own in `charting_library/`) |
| `years.json` | First and last day all figures use. Python, Node and the pages read it |

Made while running and not in git: `data/`, `dashboard/cache/`, `robust/cache/`, `robust/results/`, `dashboard/runs.json`, `dashboard/my_accounts.json`.

## A strategy's files

`trades.js`: `var LOG={cols:[...],rows:[[...]]}`, one row per trade of **one NQ**, New York time.

| Column | Meaning |
|---|---|
| `n`, `d`, `s` | number from 1, trading day `2024-05-31`, 1 long or -1 short |
| `et`, `ep`, `xt`, `xp` | entry time and price, exit time and price |
| `xd` | exit day, only needed when trades are held overnight |
| `why` | exit reason in words: `stop`, `target`, `time`, `trailing exit`, ... |
| `p` | result in points, after costs when `cost.included` is true |
| `mae`, `mfe` | worst (negative) and best open result in points, before costs |
| `sl`, `tp` | starting stop and target. `stops.js` has the stop every 5 minutes for trailing stops: `var STOPS={"1":[price,...]}` |
| `w`, `cx`, `est` | share of the size, chart shift, 1 when on estimated prices. Rarely needed |

`info.js`: `var INFO={id,name,inst,cost:{fee,ticks,included,limit},periods:[{id,from,to,name,combo}],start,notes,...}`. `limit` is the exit reason that fills as a limit order, so without slippage. `combo:true` marks a period that joins others. `example:true` shows the "hypothetical" label. **Write `stops:true` exactly like that, without quotes around the key: several readers search for the text.** The period ids `O` (2023 on), `B` (2020-2022), `A` (before 2020) and `T` (all) are the usual ones.

In `list.js`: `STRATS` the menu, `GROUPS` its headings, `NOPROP` strategies that cannot be used on prop accounts, `PAIRS` an id made from two others.

## Tasks

**Add trades.** `python tools/import_trades.py file.csv --id x --name "X"`, then `python tools/update.py`, then restart. If the person's file has other columns, write a small conversion to the columns the tool names; do not change the tool's checks to let bad rows through.

**Add prices.** `python tools/import_prices.py file.csv --tz America/New_York`. Times are the START of each minute. Set `years.json`. Take the placeholders out of `list.js` and delete `robust/rules/example.py`, because they belong to the made-up prices. Never commit `data/`.

**Add rules**, for the Robustness pages. Put a file in `robust/rules/` like `example.py`: `STRATS=[Strat(id, [P(key, label, value, ...)], run)]`, where `run(m, s, slip=1, delay=0)` returns `Trades(entry, exit, side, pts)` in minutes since 1970 New York clock and points with slippage, without commission. Decide only on bars before the entry. The id must be the same as in `list.js`: the engine compares the rules with the log first and says so when they differ. Rules that read a second market need `other(T, rng, only_open)`, see `look_ahead.py`. A strategy without rules only gets the checks that work on its log.

**Add or correct a prop plan.** Edit `dashboard/plans/<firm>.json` after a plan that is there already, with the firm's own page as the source, and look at `plans.py` for what depends on the firm (`FEES`, `idle_of`, `news_rule`). A new file goes in the list in `load()`. Topstep 50K and Vest are in `design/funded.js`. Restart, then check the plan on Evaluation, Payouts and Rules and log.

**Add a page.** A file in `pages/`, its name in `nav.ts`, and the list in `App.tsx`. Use the parts in `components/ui.tsx`, `components/fields.tsx` and `all-parts.tsx`.

**Forward test.** `design/forward/data.js` is empty and says in its comments what goes in.

## Rules that keep the results honest

- 1 tick of slippage a side is in every log. The Slippage setting adds to it.
- A target only counts as filled when the price goes one tick past it.
- When a log does not say which came first, the worst open loss comes before the best open profit.
- A daily limit either ends the day or ends the account, depending on the plan (`daily.hard`). FTMO Pro's is always hard. Do not treat them alike.
- Pick settings on 2020-2023 (or 2020-2022) and judge them on the years after. Prop plans are not picked on years before 2020.
- Every pass chance stands next to a coin flip: the same trades without their average profit.
- `holds()` in `best-core.ts`, the limits in `checks_report.py` and the 95% / 80% lines in `stop_rules.py` were fixed before results were seen. Do not move them to make a strategy look better.
- Nothing may depend on one strategy's id or rules: every page must work for any log.

## Style

- Greys only. Green and red mean profit and loss, or pass and fail, and nothing else.
- Say what a number means in plain words. Show the median days to pass wherever the size can change.
- Loading, empty and failed states are part of every page. Look at a changed page in the browser, in dark and light, before calling it done.

## Common mistakes

- Two servers on one port: use `PORT`.
- Old numbers after a change: the server keeps them in `dashboard/cache`; it renews them when the strategy files are newer, so restart it. `compare.js` and `plans*.js` are only renewed by `tools/update.py`.
- `robust/` runs several processes for a long time. Start the server with `NO_ROBUST=1` while working on pages.
- Never print, commit or send `dashboard/my_accounts.json`, `data/` or a `.env`.
