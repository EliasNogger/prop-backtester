Copied from LuxAlgo/prop-firm-sim, packages/core/src, version 1.3.0 (MIT, see LICENSE).

Changed for this project, each marked "Added for this project" in the code:
- engine/trades.ts: a trade source can give the worst open result of a trade (`lastTradeLow`).
- engine/attempt.ts, engine/funded.ts: that open loss is checked against the loss rules before the trade closes.
- engine/simulate.ts: a trade source of our own can be passed in (whole real trading days, see src/prop.ts).
- engine/trades.ts, engine/attempt.ts: a source can ask for whole days (`wholeDay`), so no trade of the log is left out after the target.
- engine/rules.ts: `withdrawn` and `fixFloor`, for payouts that lift the floor or do not count against the trail.
- engine/trades.ts, attempt.ts, funded.ts: `lastTradeHigh`, so a floor that follows the balance during the day also follows open profit.
- spec/challenge.ts, engine/rules.ts: `onlyBelowInitial`, a daily limit that only stops the day while the account stays at or above its initial balance (Take Profit Trader, EOD).
- spec/challenge.ts, spec/result.ts, engine/trades.ts, attempt.ts, funded.ts, journey.ts, aggregate.ts: `inactivity`, an account closes after too long a pause between two days with a trade; a source tells the pause with `lastPause`.
- engine/trades.ts, attempt.ts, funded.ts: `lastTradeWay`, the order of highs and lows inside a trade, so a dip after a new high is checked against the floor that high has raised.
