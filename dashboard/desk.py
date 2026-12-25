"""The trades of a strategy as accounts, days and figures. No trading rules in here: the trades come from read_logs.cjs."""
import sys, json, time, pathlib, subprocess, functools, contextlib
import numpy as np, pandas as pd
import measure, news, plans, ways

HERE = pathlib.Path(__file__).resolve().parent; ROOT = HERE.parent; CACHE = HERE / 'cache'; DESIGN = ROOT / 'design'

ACCOUNT = 100_000.0; LEVERAGE = 10          # the normal account, and the most position value per dollar in it
TICKS = (0., 1., 2., 3., 4., 6., 8., 10.)   # slippage per side in the cost sweep
READY = (ROOT / 'data/ready').exists()     # a copy with everything worked out already: nothing is renewed

@contextlib.contextmanager
def alone(what='refresh'):
    """Only one server at a time may renew the cache; the others wait for it. The lock ends with the process that holds it."""
    CACHE.mkdir(exist_ok=True)
    if sys.platform != 'win32':
        import fcntl
        with open(CACHE / f'{what}.lock', 'a+b') as f:
            fcntl.flock(f, fcntl.LOCK_EX)
            try: yield
            finally: fcntl.flock(f, fcntl.LOCK_UN)
        return
    import msvcrt
    with open(CACHE / f'{what}.lock', 'a+b') as f:
        while True:
            try: f.seek(0); msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1); break
            except OSError: time.sleep(.5)
        try: yield
        finally: f.seek(0); msvcrt.locking(f.fileno(), msvcrt.LK_UNLCK, 1)
def refresh():
    """Reads the logs again when a strategy, or the reader, has changed."""
    if READY: return
    with alone(): renew()
def renew():
    out = CACHE / 'catalog.json'
    src = [HERE / 'read_logs.cjs', DESIGN / 'log.js', DESIGN / 'funded.js', *(DESIGN / 'strategies').rglob('*.js')]
    if not out.exists() or max(f.stat().st_mtime for f in src) > out.stat().st_mtime:
        subprocess.run(['node', str(HERE / 'read_logs.cjs'), str(DESIGN), str(CACHE)], check=True, timeout=120)
        for f in list(globals().values()):
            if hasattr(f, 'cache_clear'): f.cache_clear()
    for m in (news, ways):
        if news.PRICES.exists() and m.stale(): subprocess.run([sys.executable, '-X', 'utf8', m.__file__], check=True, timeout=300)
@functools.cache
def catalog():
    """The strategies, and every account: Topstep 50K and Vest from design/funded.js, then the researched ones (plans.py)."""
    c = json.loads((CACHE / 'catalog.json').read_text('utf8'))
    for s in c['strategies']: s['facts']['beyond'] = beyond(s['id']) if s['facts']['hasStop'] else 0
    return c | dict(firms=sorted(c['firms'] + plans.load(), key=lambda p: ORDER.index(p['firm'])))
ORDER = ['Topstep', 'MFFU', 'Lucid', 'FundedNext', 'FTMO', 'TradeDay', 'Alpha Futures', 'Take Profit Trader', 'Vest', 'Vest Instant']
@functools.cache
def meta(): return {s['id']: s for s in catalog()['strategies']}
@functools.cache
def beyond(s):
    """Share of trades that lost over 1.25 times what the distance to their starting stop allows, costs included. High when the stop is acted on late."""
    T = rows(s); u = next(x['unit'] for x in json.loads((CACHE / 'catalog.json').read_text('utf8'))['strategies'] if x['id'] == s)
    return round(float((-T.p > 1.25 * (T.loss + u['cost'])).mean()), 4)
def trades(s):
    if s not in meta(): raise ValueError('unknown strategy')
    return rows(s)
@functools.cache
def rows(s):
    g = json.loads((CACHE / f'{s}.json').read_text('utf8')); return pd.DataFrame(g['rows'], columns=g['cols'])
def period(s, per):
    P = {p['id']: p for p in meta()[s]['periods']}; return P.get(per) or P[meta()[s]['start']]
def chosen(q):
    """Trades and period of a request."""
    s = q['s']; p = period(s, q.get('per')); T = trades(s)
    if not p.get('all'): T = T[(T.d >= p['from']) & (T.d <= p['to'])]
    if q.get('from'): T = T[T.d >= q['from']]
    if q.get('to'): T = T[T.d <= q['to']]
    if len(T) < 5: raise ValueError('there are too few trades in this period')
    return T.reset_index(drop=True), p

closes = None                                # daily NQ closes by trading day, set by the server
def account(q):
    """The normal live account, trade by trade: a fixed size, a dollar risk, or a percent of the balance. Costs are in every result."""
    T, p = chosen(q); m = meta()[q['s']]; u = m['unit']; up, slip = u['up'], int(q.get('slip') or 0); sz, rk = str(q.get('sz') or m['size']), float(q.get('risk') or 0) / 100
    mx = 0 if sz[0] == 'N' and not rk else u['mx']; T = T.assign(p=T.p - mx * T.w, al=T.al - mx * T.w)       # micros cost more commission than the same size in full contracts
    P = (T.p - slip * u['slip'] * T.sp).to_numpy(float) * up; M = (T.al - slip * u['slip'] * T.sp).to_numpy(float) * up
    plan = up * (T.loss.to_numpy(float) + u['cost'] + mx + u['slip'] * slip); W = up * T.ep.to_numpy(float); micro = bool(m['inst'].get('micro'))
    if (rk or sz[0] == 'R') and not m['facts']['hasStop']: raise ValueError('risk per trade needs a stop for every trade, and this log does not have them')
    fixed = 10 * float(sz[1:]) if sz[0] == 'N' else None if sz[0] == 'R' else float(sz); b = ACCOUNT; n = np.zeros(len(T)); out = np.zeros(len(T)); start = np.zeros(len(T)); broke = None
    for i in range(len(T)):
        start[i] = b
        k = min(np.floor(b * rk / plan[i] + 1e-9), np.floor(LEVERAGE * b / W[i])) if rk else np.floor(float(sz[1:]) / plan[i] + 1e-9) if fixed is None else fixed
        if not micro: k -= k % 10
        if not k > 0: continue                # also when this trade has no stop in the log
        n[i] = k
        if b + k * min(M[i], P[i]) <= 0: out[i] = -b; b = 0; broke = T.d[i]; break
        out[i] = k * P[i]; b += out[i]
    T = T.assign(q=n, pnl=out, before=start); skipped = int((n[:len(T) if broke is None else i + 1] == 0).sum()); T = T[T.q > 0].reset_index(drop=True)
    if len(T) < 5: raise ValueError('at this size almost no trade fits. Choose a larger size or risk')
    return T, p, dict(final=b, broke=broke, skipped=skipped, slip=slip, sz=sz, risk=rk * 100, micro=micro)

def run(q):
    """The account day by day, from our own trades."""
    T, p, info = account(q); m = meta()[q['s']]; u = m['unit']; up = u['up']
    a = p.get('begin') or (p['from'] if not p.get('all') else m['first']); a = max(a, m['first'] if p.get('all') else a); z = min(p.get('to') or m['end'], m['end'])
    a, z = max(a, q.get('from') or a), min(z, q.get('to') or z); C = closes; i0 = max(1, C.index.searchsorted(pd.Timestamp(a))); i1 = C.index.searchsorted(pd.Timestamp(z), 'right'); whole = (C.index[i0 - 1].month != C.index[min(i0, len(C) - 1)].month, i1 < len(C) and C.index[i1].month != C.index[i1 - 1].month); C = C.iloc[i0 - 1:i1]
    if len(C) < 40: raise ValueError('this period is too short for a report')
    cal = C.index; at = lambda d: np.minimum(cal.searchsorted(pd.to_datetime(d)), len(cal) - 1); e, x = np.maximum(at(T.d), 1), np.maximum(at(T.xd), 1); N = len(cal)
    add = lambda i, v: np.bincount(i, np.asarray(v, float), N); pnl = add(x, T.pnl); eq = ACCOUNT + np.cumsum(pnl); prev = np.r_[ACCOUNT, eq[:-1]]; stop = N
    if info['broke']: stop = int(np.flatnonzero(eq <= 1e-6)[0]) + 1; prev = np.where(prev > 1e-6, prev, np.inf)
    held = np.zeros(N, bool); gross = np.zeros(N)
    for i, j, v in zip(e, x, up * T.ep * T.q * T.w): held[i:j + 1] = True; gross[i:j + 1] += v
    cost = np.asarray((T.s * (T.xp - T.ep) * T.w - T.p) * up * T.q) + info['slip'] * u['slip'] * T.sp * up * T.q; split = 1 + int(.7 * (N - 1))
    if q.get('split'): split = int(np.clip(cal.searchsorted(pd.Timestamp(q['split'])), 21, N - 10))
    info |= dict(T=T, p=p, e=e, x=x, cost=add(x, cost) / prev, traded=(add(e, up * T.ep * T.q * T.w) + add(x, up * T.xp * T.q * T.w)) / prev, eq=eq, usd=pnl, cal=cal, stop=stop, split=split, r=pnl / prev, m=C.pct_change().fillna(0).to_numpy(), held=held, gross=gross / prev, tick=add(x, u['slip'] * T.sp * up * T.q) / prev, whole=whole); return info

def backtest(q):
    I = run(q); T, p, m = I['T'], I['p'], meta()[q['s']]; stop, split, cal, r, mk = (I[k] for k in ('stop', 'split', 'cal', 'r', 'm')); own = 1 + I['slip']; day = [str(d.date()) for d in cal]; one = np.ones(len(r)); parts = {'is': (1, min(split, stop)), 'oos': (split, stop) if split < stop else None, 'full': (1, stop)}
    M = {}; B = {}; S = {}; Z = {}
    for k, b in parts.items():
        if not b or b[1] <= b[0]: M[k] = B[k] = S[k] = Z[k] = None; continue
        v = slice(*b); i = (I['e'] >= b[0]) & (I['e'] < b[1]); M[k] = measure.figures(r[v], mk[v], I['held'][v], I['gross'][v], ((T.pnl / T.before).to_numpy()[i], (I['x'] - I['e'] + 1)[i])) | dict(ann_turnover=float(I['traded'][v].mean() * 252), ann_cost_drag=float(I['cost'][v].mean() * 252))
        B[k] = measure.figures(mk[v], mk[v], one[v], one[v]); S[k], Z[k] = measure.sweep(r[v] + own * I['tick'][v], I['tick'][v], TICKS)
    a, b = measure.rolling(r[1:stop], mk[1:stop]); eq = I['eq'][:stop]; bench = ACCOUNT * np.cumprod(1 + np.r_[0, mk[1:stop]]); blank = [None]
    out = dict(resolved=dict(cost_bps=own, first_evaluated_date=day[1], split_date=day[split], end=day[-1], initial_capital=ACCOUNT), series=dict(dates=day[:stop], equity=eq, benchmark_equity=bench, drawdown=eq / np.maximum.accumulate(eq) - 1, is_oos=[i >= split for i in range(stop)], rolling_sharpe=blank + a.tolist(), rolling_beta=blank + b.tolist(), daily_return=blank + r[1:stop].tolist()),
        metrics=M, benchmark_metrics=B, cost_sensitivity=None if I['broke'] else dict(cost_bps=TICKS, sharpe=S, break_even_bps=Z), calendar=measure.by_month(cal[1:stop], r[1:stop], mk[1:stop], I['whole'][0], I['whole'][1] and stop == len(cal)), ruined=bool(I['broke']), ruin_date=day[stop - 1] if I['broke'] else None, warnings=[])
    v = T.pnl.to_numpy(); w, l = v[v > 0], v[v <= 0]; days = stop - 1; bal = ACCOUNT + np.cumsum(v); peak = np.maximum.accumulate(np.r_[ACCOUNT, bal])[1:]
    out['account'] = dict(name=m['name'], period=p['name'], final=I['final'], net=v.sum(), broke=I['broke'], skipped=I['skipped'], trades=len(T), tpy=len(T) / days * 252, pf=w.sum() / -l.sum() if l.sum() else None, won=len(w) / len(T), avg=v.mean(), avg_win=w.mean() if len(w) else None, avg_loss=l.mean() if len(l) else None, costs=float((np.asarray((T.s * (T.xp - T.ep) * T.w - T.p) * m['unit']['up'] * T.q) + I['slip'] * m['unit']['slip'] * T.sp * m['unit']['up'] * T.q).sum()), worst_drop=float((bal - peak).min()), worst_drop_pct=float((bal / peak - 1).min()), best_trade=v.max(), worst_trade=v.min(), size=[T.q.min(), T.q.median(), T.q.max()], est=int(T.est.sum()))
    cols = ['n', 'd', 'xd', 'et', 'xt', 's', 'ep', 'xp', 'q', 'pnl', 'before', 'low', 'mfe', 'why', 'est', 'loss', 'w']; out['log'] = dict(cols=cols, rows=[[None if isinstance(x, float) and x != x else x for x in r] for r in T[cols].to_numpy(object).tolist()])
    return measure.plain(out)

def daily(q):
    """Daily returns of the account and of holding NQ, for the reports."""
    I = run(q); b = slice(1, I['stop']); return I['cal'][b], I['r'][b], I['m'][b], I
def montecarlo(q):
    _, r, *_ = daily(q); o = dict(horizon=int(q.get('horizon') or 252), n_paths=int(q.get('n_paths') or 10000), block_len=int(q.get('block_len') or 10), seed=int(q.get('seed') or 42), zero_drift=bool(q.get('zero_drift')))
    if not (20 <= o['horizon'] <= 1260 and 1000 <= o['n_paths'] <= 50000 and o['n_paths'] * (o['horizon'] + 1) <= 12_700_000 and 1 <= o['block_len'] <= 250): raise ValueError('choose fewer histories or fewer days')
    return measure.futures(r, **o)

@functools.cache
def _luck(a, z):
    """Every strategy on the same days, 1 MNQ, so the correction for the number of ideas tried has all of them."""
    out = {}
    for s in meta():
        r = _same(s, a, z); sd = 0 if r is None else r.std(ddof=1)
        if sd > 1e-12: out[s] = (r, r.mean() / sd)
    top = measure.best_by_luck([v[1] for v in out.values()]); return {s: dict(sharpe=v[1] * 252 ** .5, psr=measure.sure(v[0], 0.), dsr=None if top is None else measure.sure(v[0], top), days=len(v[0])) for s, v in out.items()}, top
def _same(s, a, z):
    T = trades(s); T = T[(T.d >= a) & (T.d <= z)]; m = meta()[s]
    if len(T) < 30: return None
    C = closes[(closes.index >= pd.Timestamp(max(a, m['first']))) & (closes.index <= pd.Timestamp(min(z, m['end'])))]; i = np.minimum(C.index.searchsorted(pd.to_datetime(T.xd)), len(C) - 1); r = np.bincount(i, T.p * m['unit']['up'], len(C)) / ACCOUNT; return r
def luck(q):
    p = period(q['s'], q.get('per')); m = meta()[q['s']]; a, z = (p.get('from') or m['first'], p.get('to') or m['end']); L, top = _luck(a, z); return measure.plain(dict(tried=len(L), expected_best=None if top is None else top * 252 ** .5, this=L.get(q['s']), all=L, **{'from': a, 'to': z}))
def factors():
    """Profit factor of every strategy over all its real (not estimated) trades."""
    out = {}
    for s in meta(): v = trades(s); v = v.p[v.est == 0]; l = -v[v < 0].sum(); out[s] = float(v[v > 0].sum() / l) if l else None
    return out
