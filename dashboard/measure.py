"""Figures of a daily account: return, risk, drawdown, monthly table, slippage sweep, simulated futures and the correction for the number of ideas tried.
Written for this project from the published formulas; the sources stand next to each one. Returns are shares of the balance (0.01 = 1%)."""
import time
import numpy as np
from scipy.stats import kurtosis, norm, skew

YEAR = 252
num = lambda x: None if x is None or not np.isfinite(x) else float(x)
def plain(x):
    """Numbers and dates as JSON knows them. What is not a number becomes null."""
    if isinstance(x, dict): return {str(k): plain(v) for k, v in x.items()}
    if isinstance(x, (list, tuple, np.ndarray)): return [plain(v) for v in x]
    if isinstance(x, np.generic): x = x.item()
    if isinstance(x, float): return x if np.isfinite(x) else None
    return x if x is None or isinstance(x, (bool, int, str)) else str(x)

def sharpe(r):
    """Average over swings, per year. None when nothing moves."""
    s = r.std(ddof=1) if len(r) > 1 else 0.; return float(r.mean() / s * YEAR ** .5) if s > 1e-12 else None
def sharpe_range(r):
    """95% range of the Sharpe ratio for returns that are not normal: Mertens (2002), after Lo (2002)."""
    s = sharpe(r)
    if s is None or len(r) < 3: return None
    d = s / YEAR ** .5; e = 1.96 * ((1 + d * d / 2 - skew(r) * d + (kurtosis(r) / 4) * d * d) / len(r)) ** .5 * YEAR ** .5; return [s - e, s + e]
def drops(r): c = np.cumprod(1 + r); return c / np.maximum(np.maximum.accumulate(c), 1) - 1
def figures(r, market, held, gross, trades=None):
    """Everything the Result panel shows about one stretch of days. trades: (results, days held), None for holding the market itself."""
    n = len(r); end = float(np.prod(1 + r)); down = float(np.sqrt(np.mean(np.minimum(r, 0) ** 2))); both = r.std() > 1e-12 and market.std() > 1e-12
    out = dict(n_days=n, total_return=end - 1, cagr=end ** (YEAR / n) - 1 if end > 0 else -1., ann_vol=num(r.std(ddof=1) * YEAR ** .5) if n > 1 else None, sharpe=sharpe(r), sharpe_ci95=sharpe_range(r), sortino=float(r.mean() / down * YEAR ** .5) if down > 1e-12 else None,
        max_drawdown=float(drops(r).min()), beta_spy=float(np.cov(r, market)[0, 1] / market.var(ddof=1)) if both else None, corr_spy=float(np.corrcoef(r, market)[0, 1]) if both else None, pct_days_in_market=float(held.mean()), avg_gross_exposure=float(gross.mean()),
        n_closed_trades=None, n_open_trades=None, win_rate=None, avg_holding_days=None, ann_turnover=None, ann_cost_drag=None)
    if trades is not None: p, k = trades; out |= dict(n_closed_trades=len(p), n_open_trades=0, win_rate=float((p > 0).mean()) if len(p) else None, avg_holding_days=float(k.mean()) if len(p) else None)
    return out
def rolling(r, m, w=YEAR):
    """Sharpe and beta over the past year, None until there is one."""
    a = np.full(len(r), np.nan); b = a.copy()
    if len(r) >= w:
        S = lambda x: np.convolve(x, np.ones(w), 'valid') / w; ar, am = S(r), S(m); vr = np.maximum(S(r * r) - ar ** 2, 0); vm = np.maximum(S(m * m) - am ** 2, 0)
        with np.errstate(all='ignore'): a[w - 1:] = np.where(vr > 1e-18, ar / np.sqrt(vr * w / (w - 1)) * YEAR ** .5, np.nan); b[w - 1:] = np.where(vm > 1e-18, (S(r * m) - ar * am) / vm, np.nan)
    return a, b
def sweep(gross, unit, grid):
    """Sharpe at every slippage. gross: daily results without slippage, unit: what one tick a side takes off each day. Zero: where the average day earns nothing."""
    g, u = gross.mean(), unit.mean(); return [sharpe(gross - c * unit) for c in grid], float(g / u) if u > 1e-15 and g > 0 else None
def by_month(days, r, m, first, last):
    """Compounded per month and year. first, last: whether the first and the last month are whole."""
    M = days.year * 12 + days.month - 1; add = lambda x, i: float(np.prod(1 + x[i]) - 1); K = np.unique(M); months = []; years = []
    for k in K: i = np.flatnonzero(M == k); months.append(dict(year=int(k // 12), month=int(k % 12 + 1), strategy=add(r, i), benchmark=add(m, i), partial=bool(k == K[0] and not first or k == K[-1] and not last)))
    for y in np.unique(days.year): i = np.flatnonzero(days.year == y); mine = [x for x in months if x['year'] == y]; years.append(dict(year=int(y), strategy=add(r, i), benchmark=add(m, i), partial=len(mine) < 12 or any(x['partial'] for x in mine)))
    return dict(monthly=months, annual=years)

# ---- simulated futures ----
def _look(paths, edges, ms):
    q = np.percentile(paths, (5, 25, 50, 75, 95), axis=0); end = paths[:, -1] - 1; lost = np.sort(-end)[::-1]; tail = lambda p: float(lost[:max(1, int(round(len(lost) * p)))].mean())
    return dict(bands=dict(zip(('p5', 'p25', 'p50', 'p75', 'p95'), q.tolist())), sample_paths=paths[:20].tolist(), hist_counts=np.histogram(np.clip(end, edges[0], edges[-1]), edges)[0].tolist(), var95=float(np.quantile(-end, .95)), var99=float(np.quantile(-end, .99)), cvar95=tail(.05), cvar99=tail(.01), elapsed_ms=ms)
def futures(r, horizon, n_paths, block_len, seed, zero_drift):
    """Three ways to draw days that could follow: real days in runs of one length (circular blocks: Politis and Romano 1992), in runs of any length (stationary bootstrap: Politis and Romano 1994), and made-up normal days."""
    t0 = time.perf_counter(); r = np.asarray(r, float); r = np.maximum(r, -.999999); x = np.log1p(r); mu, sd, n = float(x.mean()), float(x.std(ddof=1)), len(x); x = x - mu if zero_drift else x; drift = 0. if zero_drift else mu; rng = np.random.default_rng(seed); L = int(block_len); size = (n_paths, horizon); made = {}
    if n < 20: raise ValueError('this needs at least 20 trading days')
    walk = lambda s: np.exp(np.concatenate([np.zeros((n_paths, 1)), np.cumsum(s, 1)], 1))
    def fixed(): at = rng.integers(0, n, (n_paths, -(-horizon // L))); return x[((at[:, :, None] + np.arange(L)) % n).reshape(n_paths, -1)[:, :horizon]]
    def loose():
        new = rng.random(size) < 1 / L; new[:, 0] = True; at = rng.integers(0, n, size); i = np.where(new, np.arange(horizon), 0); i = np.maximum.accumulate(i, 1); return x[(np.take_along_axis(at, i, 1) + np.arange(horizon) - i) % n]
    for name, f in (('bootstrap', fixed), ('stationary', loose), ('gbm', lambda: rng.normal(drift, sd, size))): t = time.perf_counter(); made[name] = walk(f()), (time.perf_counter() - t) * 1e3
    ends = np.concatenate([p[:, -1] for p, _ in made.values()]) - 1; lo, hi = np.quantile(ends, (.002, .998)); edges = np.linspace(lo, hi if hi > lo else lo + 1e-6, 51); m, s = drift * horizon, sd * horizon ** .5
    def formula(p): z = norm.ppf(p); q = np.exp(m + s * z); mean = np.exp(m + s * s / 2) * norm.cdf(z - s) / p; return 1 - q, 1 - mean
    (v95, c95), (v99, c99) = formula(.05), formula(.01)
    return plain(dict(resolved=dict(horizon=horizon, n_paths=n_paths, block_len=block_len, seed=seed, zero_drift=zero_drift, n_hist=n, mu_daily=mu, sigma_daily=sd, block_len_used=dict(circular=L, stationary=L)), **{k: _look(p, edges, ms) for k, (p, ms) in made.items()},
        closed_form_gbm=dict(var95=v95, var99=v99, cvar95=c95, cvar99=c99), hist_edges=edges, elapsed_ms_total=(time.perf_counter() - t0) * 1e3))

# ---- luck: Bailey and Lopez de Prado, "The Deflated Sharpe Ratio" (2014) ----
def sure(r, than):
    """Chance that the true Sharpe ratio (per day) is above `than`, given how long the record is and how its days are spread."""
    d = r.mean() / r.std(ddof=1); return float(norm.cdf((d - than) * (len(r) - 1) ** .5 / max(1e-12, 1 - skew(r) * d + (kurtosis(r) + 2) / 4 * d * d) ** .5))
def best_by_luck(sharpes):
    """The best Sharpe ratio to expect from this many ideas without any edge."""
    n = len(sharpes)
    if n < 2: return None
    g = float(np.euler_gamma); return float(np.std(sharpes, ddof=1) * ((1 - g) * norm.ppf(1 - 1 / n) + g * norm.ppf(1 - 1 / (n * np.e))))
