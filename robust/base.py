"""Shared ground for the robustness checks: prices, shuffled and noisy prices, settings, and the comparison with the dashboard's logs. How to add rules: CLAUDE.md."""
import os, sys, json, pathlib
from collections import namedtuple
from dataclasses import dataclass, field
import numpy as np, pandas as pd, numba as nb
H = pathlib.Path(__file__).resolve().parent; ROOT = H.parent; RULES = H / 'rules'; CACHE = H / 'cache'; LOGS = H.parent / 'dashboard/cache'
FEE = 3.78 / 20                      # points per NQ round trip, as on the dashboard. Slippage is in the trades already
TICK = .25; DAY = 1440
# One bar a minute, front contract, real prices. t: minutes since 1970, New York clock. con: contract number. rk, rj: new / old and new - old price at the first bar of a new contract, else 1 and 0
Market = namedtuple('Market', 't o h l c v con rk rj')
Trades = namedtuple('Trades', 'entry exit side pts')     # minutes, minutes, +1/-1, points for 1 NQ with slippage and without commission
cached = lambda f: nb.njit(cache=True, fastmath=False)(f)

def prices():
    """The dashboard's prices, once as plain arrays on disk, so that all workers share the same memory."""
    P = CACHE / 'prices'; src = ROOT / 'data/prices.parquet'
    if not (P / 'done').exists() or (P / 'done').stat().st_mtime < src.stat().st_mtime:
        P.mkdir(parents=True, exist_ok=True); NY = 'America/New_York'; d = pd.read_parquet(src)
        d = d.assign(t=d.ts_et.dt.tz_localize(None)).sort_values('ts_et', kind='stable').drop_duplicates('t').reset_index(drop=True); con = pd.factorize(d.contract.astype(str))[0].astype(np.int32)
        t = (d.t.astype('datetime64[s]').astype('int64') // 60).to_numpy(); o, h, l, c = (d[k].to_numpy(float) for k in ('open', 'high', 'low', 'close')); rk, rj = np.ones(len(t)), np.zeros(len(t))
        i = np.flatnonzero(con[1:] != con[:-1]) + 1; rk[i] = o[i] / c[i - 1]; rj[i] = o[i] - c[i - 1]
        for k, a in dict(t=t, o=o, h=h, l=l, c=c, v=d.volume.to_numpy(float), con=con, rk=rk, rj=rj, real=d.real.to_numpy()).items(): np.save(P / f'{k}.npy', a)
        (P / 'done').write_text('')
    return Market(*(np.asarray(np.load(P / f'{k}.npy', mmap_mode='r')) for k in Market._fields))

YEARS = json.loads((ROOT / 'years.json').read_text('utf8')); REAL_END = YEARS['last']     # the checks stop here
def checked(m):
    """What the checks run on: the years in years.json."""
    n = int(np.searchsorted(m.t, int(pd.Timestamp(REAL_END + ' 18:00').timestamp() // 60))); return Market(*(k[:n] for k in m))

# ---- shuffled prices ----
# neurotrader888/mcpt (MIT), bar_permute.py: the inside of each bar and the step from the last close to the open are shuffled apart. Three changes for prices with a daily rhythm:
# a minute only trades places with the same minute of another day in the same quarter, moves are measured in the day's own volatility, and every quarter starts and ends at its real price.
BLOCK = 63
def shared_plan(m):
    """plan() of the real prices, on disk like the prices, so that workers share it."""
    F = CACHE / 'plan'; new = max((CACHE / 'prices/done').stat().st_mtime, pathlib.Path(__file__).stat().st_mtime); K = 'day sd order start block ro rh rl rc size rows step roll'.split()
    if not (F / 'done').exists() or (F / 'done').stat().st_mtime < new:
        F.mkdir(exist_ok=True); p = plan(m); p['size'] = bar_size(m, p); p['order'] = p['order'].astype(np.int32); p['rows'], p['step'] = _rows(p['ro'], p['rh'], p['rl'], p['rc'], p['sd'], m.v); p['roll'] = np.log(m.rk); [np.save(F / f'{k}.npy', p[k]) for k in K]; (F / 'done').write_text('')
    return {k: np.asarray(np.load(F / f'{k}.npy', mmap_mode='r')) for k in K}
def plan(m):
    """What does not change between shuffles: groups of equal minutes per quarter, and the volatility of every day."""
    s = (m.t + 360) // DAY; day = np.r_[0, np.cumsum(s[1:] != s[:-1])]; o, c = np.log(m.o), np.log(m.c); ro = np.r_[0, o[1:] - c[:-1]] - np.log(m.rk); rc = c - o
    n = np.bincount(day); sd = np.sqrt(np.bincount(day, ro ** 2 + rc ** 2) / n); ok = n > 300; sd = np.where(ok, sd, np.nan); sd = pd.Series(sd).ffill().bfill().to_numpy()
    q = day // BLOCK; key = q * DAY + m.t % DAY; order = np.argsort(key, kind='stable'); start = np.flatnonzero(np.r_[True, np.diff(key[order]) > 0, True])
    return dict(day=day, sd=sd[day], order=order, start=start, block=np.flatnonzero(np.r_[True, np.diff(q) > 0, True]), ro=ro, rh=np.log(m.h) - o, rl=np.log(m.l) - o, rc=rc)
@cached
def _swap(order, start, seed):
    np.random.seed(seed); a, b = order.copy(), order.copy(); A, B = np.empty_like(order), np.empty_like(order)
    for g in range(len(start) - 1):
        i, j = start[g], start[g + 1]; np.random.shuffle(a[i:j]); np.random.shuffle(b[i:j])
        for x in range(i, j): A[order[x]] = a[x]; B[order[x]] = b[x]
    return A, B
@cached
def _rows(ro, rh, rl, rc, sd, v):
    """What a shuffle needs of one bar side by side in memory, so that it is fetched in one go, and the step to its open in the day's own volatility."""
    n = len(ro); z = np.empty((n, 6)); u = np.empty(n)
    for i in range(n): z[i, 0], z[i, 1], z[i, 2], z[i, 3], z[i, 4], z[i, 5] = rc[i], rh[i], rl[i], sd[i], v[i], rc[i] / sd[i]; u[i] = ro[i] / sd[i]
    return z, u
@cached
def _build(first, A, B, Z, U, sd, roll, block, real_end):
    n = len(A); o, h, l, c, w = np.empty(n), np.empty(n), np.empty(n), np.empty(n), np.empty(n); p = first
    for b in range(len(block) - 1):
        i, j = block[b], block[b + 1]; s = 0.; r = 0.
        for x in range(i, j): o[x] = y = U[B[x]] * sd[x]; s += y + Z[A[x], 5] * sd[x]; r += roll[x]
        fix = (real_end[b] - p - r - s) / (j - i)
        for x in range(i, j): z = Z[A[x]]; k = sd[x] / z[3]; q = p + roll[x] + o[x] + fix; e = q + z[0] * k; o[x], c[x], h[x], l[x], w[x] = q, e, q + z[1] * k, q + z[2] * k, z[4]; p = e
    r4 = lambda x: np.round(np.exp(x) * 4) / 4
    for x in range(n): q, e = r4(o[x]), r4(c[x]); o[x], c[x], h[x], l[x] = q, e, max(r4(h[x]), q, e), min(r4(l[x]), q, e)
    return o, h, l, c, w
def shuffled(m, P, seed):
    A, B = _swap(P['order'], P['start'], seed); o, h, l, c, v = _build(np.log(m.o[0]), A, B, P['rows'], P['step'], P['sd'], P['roll'], P['block'], np.log(m.c[P['block'][1:] - 1]))
    return Market(m.t, o, h, l, c, v, m.con, m.rk, _jump(m, o))
def _jump(m, o):
    i = np.flatnonzero(m.rj); j = np.zeros(len(o)); j[i] = o[i] * (1 - 1 / m.rk[i]); return j

# ---- noisy prices (Build Alpha's noise test) ----
@cached
def _noise(o, h, l, c, size, level, seed):
    np.random.seed(seed); n = len(o); a = np.empty(n), np.empty(n), np.empty(n), np.empty(n); r = lambda x: np.round(x * 4) / 4
    for i in range(n):
        k = level * size[i]; q = r(o[i] + np.random.uniform(-k, k)); e = r(c[i] + np.random.uniform(-k, k)); a[0][i], a[3][i] = q, e
        a[1][i] = max(r(h[i] + np.random.uniform(-k, k)), q, e); a[2][i] = min(r(l[i] + np.random.uniform(-k, k)), q, e)
    return a
def bar_size(m, P):
    """The usual high - low of this minute: its day's average, times how lively this minute of the day is."""
    r = (m.h - m.l) / m.c; s = m.t % DAY; day = P['day']; d = np.bincount(day, r) / np.bincount(day); w = np.bincount(s, r / np.maximum(d[day], 1e-9), DAY) / np.maximum(np.bincount(s, minlength=DAY), 1); return d[day] * w[s] * m.c
def noisy(m, size, level, seed):
    """Every price moved at random by at most `level` times the usual size of a one-minute bar."""
    o, h, l, c = _noise(m.o, m.h, m.l, m.c, size, level, seed); return m._replace(o=o, h=h, l=l, c=c)

# ---- settings ----
@dataclass
class P:
    """One number in the rules. A change of u (-0.5 to 0.5) gives value + u * span, on a grid of `step`, kept inside lo..hi. span: normally the value itself."""
    key: str; label: str; value: float; span: float = None; step: float = None; lo: float = -1e18; hi: float = 1e18; unit: str = ''      # unit: '', 'min of day', 'points', '%', 'bars', 'days', 'x'
    def at(s, u):
        x = s.value + u * (abs(s.value) if s.span is None else s.span)
        if s.step: x = s.value + round((x - s.value) / s.step) * s.step
        return float(min(max(x, s.lo), s.hi))
@dataclass
class Strat:
    """run(market, settings, slip, delay) -> Trades, sorted by entry. slip: ticks per side on market and stop orders. delay: minutes every market entry is late."""
    id: str; params: list; run: callable; w: float = 1.; note: str = ''; parts: tuple = ()
    def own(s): return {p.key: p.value for p in s.params}
    def draw(s, rng, reach): return {p.key: p.at(u) for p, u in zip(s.params, rng.uniform(-reach, reach, len(s.params)))}

def calm():
    """Below normal: your own programs go first."""
    if os.name == 'nt': import ctypes; ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x4000)
    else: os.nice(10)
def stamp(day, clock): return (pd.to_datetime(day + ' ' + clock) - pd.Timestamp(0)) // pd.Timedelta(minutes=1)
def log(s):
    g = json.loads((LOGS / f'{s}.json').read_text('utf8')); T = pd.DataFrame(g['rows'], columns=g['cols']); at = lambda d, h: stamp(d, h) - DAY * (h >= '18:00')      # an evening trade is logged under the next trading day
    return T.assign(e=at(T.d, T.et), x=at(T.xd, T.xt))
def verify(st, m, show=5):
    """The strategy's own settings against its log on the dashboard: which trades are equal, and which are not."""
    L = log(st.id); T = st.run(m, st.own(), 1, 0); R = pd.DataFrame(dict(e=T.entry, xr=T.exit, sr=T.side, pr=T.pts - FEE)); L = L.assign(k=L.groupby(['e', 's']).cumcount()); R = R.assign(s=R.sr, k=R.groupby(['e', 'sr']).cumcount())
    J = L[['e', 'x', 's', 'p', 'k', 'est']].merge(R, on=['e', 's', 'k'], how='outer', indicator=True); both = J[J._merge == 'both']; same = (both.x == both.xr) & ((both.p - both.pr).abs() < .02); pf = lambda v: v[v > 0].sum() / -v[v < 0].sum()
    print(f'{st.id}: log {len(L)}, here {len(R)}, equal {int(same.sum())} ({same.sum() / max(len(L), len(R)):.2%}), only log {(J._merge == "left_only").sum()}, only here {(J._merge == "right_only").sum()}, different exit {int((~same).sum())} | PF log {pf(L.p):.4f} here {pf(R.pr):.4f} | net {L.p.sum():.0f} / {R.pr.sum():.0f}')
    bad = pd.concat([J[J._merge != 'both'], both[~same]]).sort_values('e').head(show)
    if show and len(bad): print(bad.assign(e=pd.to_datetime(bad.e * 60, unit='s')).to_string(index=False))
    return same.sum() / max(len(L), len(R))
