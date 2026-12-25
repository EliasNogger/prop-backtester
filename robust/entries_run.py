"""Random entries: does the entry rule add anything, or does the money come from the exits and from NQ rising?
Works from the logs and the prices, so for every strategy. Real and random entries get the same simple exits: the trade's starting stop and target distance where the log
has them, and out at the strategy's usual latest exit. 1 tick of slippage, the usual commission, the stop wins inside a minute, a target needs a tick more than a touch,
never two trades open at once. Started by run_all.py; only redoes what has changed. Usage: entries_run.py [--only id,id] [--workers 3]"""
import os, json, time, hashlib, argparse, pathlib, traceback, multiprocessing as mp
import numpy as np, pandas as pd, base as B

OUT = B.H / 'results/entries'; N = 1000
STRETCHES = ((f"{B.YEARS['first'][:4]} to 2019", '2000-01-01'), ('2020 to 2022', '2020-01-01'), (f'2023 to {pd.Timestamp(B.REAL_END):%b %Y}', '2023-01-01'))
CUTS = np.array([B.stamp(d, '00:00') for _, d in STRETCHES[1:]])
# The limits of the verdict, fixed before any result was seen. Never move them.
# Judged on the average result per trade, against 1,000 draws.
# Version A as first set keeps the side, which the rules chose from what happened before the real entry: a random entry earlier that day knows it in advance.
# "day" has no such fault: the same time, side and exits on a day after, which the choice of side cannot have known. Same limits. ADDS: beats more than 95% over all years and more than half in two of the three stretches. NONE: beats under 80%.
# No verdict ("cannot"): under FEW trades; other time: a random draw lands on the real minute more often than not; side: under 5% of the trades on one of the sides.
ADDS, NONE, FEW, SAME, ONE_SIDE = .95, .80, 30, .5, .05
DAYS = 60        # how far away the "other day" may be
INSIDE = .5      # points: a fill further than this from the minute's open was made inside the minute, so the real entry takes the next open

@B.cached
def _one(o, h, l, c, rk, i, x, atopen, side, D, T):
    """One trade from the open of bar i, out at bar x at the latest. Points after costs, and the first bar the next trade may start on."""
    s = .25 * side; entry = o[i] + s; stop = entry - side * D; target = entry + side * T
    for j in range(i, x + 1):
        if j > i and rk[j] != 1: entry *= rk[j]; stop *= rk[j]; target *= rk[j]
        if j == x and atopen and j > i: return (o[j] - s - entry) * side - B.FEE, j
        if (l[j] <= stop) if side > 0 else (h[j] >= stop):      # a NaN distance never triggers
            return ((min(o[j], stop) if side > 0 else max(o[j], stop)) - s - entry) * side - B.FEE, j + 1
        if (h[j] >= target + .25) if side > 0 else (l[j] <= target - .25): return (target - entry) * side - B.FEE, j + 1
    return (c[x] - s - entry) * side - B.FEE, x + 1

@B.cached
def _given(o, h, l, c, rk, bar, x, atopen, side, D, T, pts):
    """The real entries in time order. NaN: not taken, the one before was still open."""
    busy = 0
    for k in range(len(bar)):
        pts[k] = np.nan
        if bar[k] >= busy: pts[k], busy = _one(o, h, l, c, rk, bar[k], x[k], atopen[k], side[k], D[k], T[k])

@B.cached
def _times(o, h, l, c, rk, q, first, last, x, atopen, side, D, T, ses, pool, pool_ses, seed, out):
    """Version A: the same day and side, the entry minute from the strategy's entry times on other days. first, last: the bars of the trade's day; x: its latest exit."""
    np.random.seed(seed); n = len(side); P = len(pool); draw = np.empty(n, np.int64)
    for r in range(len(out)):
        busy = 0; a = 0
        while a < n:
            z = a
            while z < n and ses[z] == ses[a]: z += 1
            for k in range(a, z):
                for _ in range(30):
                    p = np.random.randint(P)
                    if pool_ses[p] != ses[a]: break
                draw[k] = pool[p]
            draw[a:z].sort()
            for k in range(a, z):
                out[r, k] = np.nan; m = draw[k]
                for attempt in range(30):
                    i = first[k] + np.searchsorted(q[first[k]:last[k] + 1], m)
                    if i <= last[k] and i >= busy and i < x[k]:
                        out[r, k], busy = _one(o, h, l, c, rk, i, x[k], atopen[k], side[k], D[k], T[k]); break
                    m = pool[np.random.randint(P)]
            a = z

@B.cached
def _days(o, h, l, c, rk, q, start, end, flat, day, minute, hold, side, D, T, seed, out):
    """Version "other day": the same time, side and exits, on one of the next DAYS trading days (the last days of the prices: one of the days before).
    start, end, flat: first bar, last bar and usual exit bar of every trading day; day: the trade's own."""
    np.random.seed(seed); n = len(side); nd = len(start); bar = np.empty(n, np.int64); x = np.empty(n, np.int64); atopen = np.empty(n, np.bool_)
    for r in range(len(out)):
        for k in range(n):
            out[r, k] = np.nan; bar[k] = len(o); x[k] = 0; atopen[k] = False
            for attempt in range(10):
                step = np.random.randint(1, DAYS + 1); d = day[k] + step if day[k] + step < nd else day[k] - step
                i = start[d] + np.searchsorted(q[start[d]:end[d] + 1], minute[k])
                if i > end[d]: continue
                far = min(d + hold[k], nd - 1); bar[k] = i; x[k] = min(flat[far], end[far]); atopen[k] = flat[far] <= end[far]
                if x[k] < i: x[k] = end[d]; atopen[k] = False
                break
        busy = 0
        for k in np.argsort(bar, kind='mergesort'):
            if bar[k] < len(o) and bar[k] >= busy: out[r, k], busy = _one(o, h, l, c, rk, bar[k], x[k], atopen[k], side[k], D[k], T[k])

@B.cached
def _sides(o, h, l, c, rk, bar, x, atopen, D, T, longs, seed, out):
    """Version B: the same day and time, the side drawn with the strategy's own share of longs."""
    np.random.seed(seed)
    for r in range(len(out)):
        busy = 0
        for k in range(len(bar)):
            side = 1 if np.random.random() < longs else -1; out[r, k] = np.nan
            if bar[k] >= busy: out[r, k], busy = _one(o, h, l, c, rk, bar[k], x[k], atopen[k], side, D[k], T[k])

def stats(P, part):
    """P: draws x trades, NaN = not taken. Per draw and for all years and each stretch: average, profit factor, trades."""
    got = [np.ones(len(part), bool)] + [part == i for i in range(3)]; v = np.nan_to_num(P); n = np.stack([(~np.isnan(P[:, g])).sum(1) for g in got], 1)
    won = np.stack([np.maximum(v[:, g], 0).sum(1) for g in got], 1); lost = np.stack([np.maximum(-v[:, g], 0).sum(1) for g in got], 1)
    with np.errstate(all='ignore'): return (won - lost) / n, won / lost, n

def beat(real, draws):
    """Share of the draws that did worse, a tie counting half. NaN where there is nothing to compare."""
    out = []
    for i in range(4):
        d = draws[:, i][~np.isnan(draws[:, i])]; out.append(float(np.mean(d < real[i] - 1e-9) + .5 * np.mean(np.abs(d - real[i]) <= 1e-9)) if len(d) and not np.isnan(real[i]) else np.nan)
    return out

def verdict(b, n, cannot):
    if cannot or n[0] < FEW or np.isnan(b[0]): return 'cannot'
    if b[0] > ADDS and sum(n[i] >= FEW and b[i] > .5 for i in (1, 2, 3)) >= 2: return 'adds'
    return 'none' if b[0] < NONE else 'unclear'

def prepare(L, m):
    """What the log says, on the bars of m. L: columns e, x (minutes), s, ep, loss, tp."""
    t = m.t; L = L[L.e <= t[-1]].sort_values('e', kind='stable'); total = len(L)
    e = L.e.to_numpy(np.int64); i = np.minimum(np.searchsorted(t, e), len(t) - 1); side = L.s.to_numpy(np.int64); ep = L.ep.to_numpy(float)
    have = t[i] == e; inside = have & (np.abs(ep - m.o[i]) > INSIDE); i = np.where(inside, i + 1, i); keep = have & (i < len(t))
    L, i, side, ep, inside, e = L[keep], i[keep], side[keep], ep[keep], inside[keep], e[keep]
    D = L.loss.to_numpy(float); D = np.where(D > 0, D, np.nan); T = (L.tp.to_numpy(float) - ep) * side; T = np.where(T > 0, T, np.nan)
    ses = (t + 360) // B.DAY; q = (t + 360) % B.DAY; start = np.flatnonzero(np.r_[True, np.diff(ses) > 0]); end = np.r_[start[1:], len(t)] - 1
    out_q = (L.x.to_numpy(np.int64) + 360) % B.DAY; latest = int(np.ceil(np.quantile(out_q, .995) / 5) * 5) if len(L) else B.DAY
    held = np.searchsorted(ses[start], (L.x.to_numpy(np.int64) + 360) // B.DAY) - np.searchsorted(ses[start], (e + 360) // B.DAY)
    # A trade held overnight was let go because of what happened after its entry, so every one of them gets the same, usual number of nights.
    nights = int(np.median(held[held > 0])) if (held > 0).any() else 0; hold = np.where(held > 0, nights, 0)
    day = np.searchsorted(ses[start], ses[i]); last_day = np.minimum(day + hold, len(start) - 1); flat = np.array([a + np.searchsorted(q[a:z + 1], latest) for a, z in zip(start, end)])
    x = np.minimum(flat[last_day], end[last_day]); atopen = flat[last_day] <= end[last_day]
    late = x < i; x = np.where(late, end[day], x); atopen = atopen & ~late
    return dict(e=e, i=i.astype(np.int64), side=side, D=D, T=T, x=x.astype(np.int64), atopen=atopen, ses=ses[i], first=start[day].astype(np.int64), last=end[day].astype(np.int64), start=start.astype(np.int64), end=end.astype(np.int64), flat=flat.astype(np.int64), day=day.astype(np.int64), hold=hold.astype(np.int64),
        minute=q[i].astype(np.int64), q=np.asarray(q, np.int64), latest=latest, nights=nights, overnight=int((held > 0).sum()), inside=int(inside.sum()), missing=int(total - len(L)), total=total)

def judge(L, m, draws=N, seed=11):
    p = prepare(L, m); n = len(p['i']); o, h, l, c, rk = (np.asarray(v) for v in (m.o, m.h, m.l, m.c, m.rk)); args = (o, h, l, c, rk)
    real = np.empty((1, n)); _given(*args, p['i'], p['x'], p['atopen'], p['side'], p['D'], p['T'], real[0])
    part = np.searchsorted(CUTS, p['e'], 'right'); avg, pf, cnt = (v[0] for v in stats(real, part))
    longs = float(np.mean(p['side'] > 0)) if n else np.nan
    # the chance that a drawn entry is the very minute of the real one
    share = np.bincount(p['minute'], minlength=B.DAY) / max(n, 1); same = float(share[p['minute']].mean()) if n else np.nan; order = np.argsort(p['minute'], kind='stable')
    out = {}
    for key, cannot in (('a', not same <= SAME), ('day', False), ('b', not min(longs, 1 - longs) >= ONE_SIDE)):
        P = np.empty((draws, n))
        if key == 'a': _times(*args, p['q'], p['first'], p['last'], p['x'], p['atopen'], p['side'], p['D'], p['T'], p['ses'], p['minute'][order], p['ses'][order], seed, P)
        elif key == 'day': _days(*args, p['q'], p['start'], p['end'], p['flat'], p['day'], p['minute'], p['hold'], p['side'], p['D'], p['T'], seed + 2, P)
        else: _sides(*args, p['i'], p['x'], p['atopen'], p['D'], p['T'], longs, seed + 1, P)
        a, f, k = stats(P, part); b = beat(avg, a); v = verdict(b, cnt, cannot); values = a[:, 0][~np.isnan(a[:, 0])]
        out[key] = dict(verdict=v, beat=b, avg=[np.median(a[:, i][~np.isnan(a[:, i])]) if (~np.isnan(a[:, i])).any() else np.nan for i in range(4)],
            pf=float(np.median(f[:, 0][np.isfinite(f[:, 0])])) if np.isfinite(f[:, 0]).any() else np.nan, trades=float(np.median(k[:, 0])), values=values if v != 'cannot' else [])
    taken = ~np.isnan(real[0])
    return dict(real=dict(avg=avg, pf=pf[0], n=cnt), **out, listed=p['total'], missing=p['missing'], skipped=int((~taken).sum()), inside=p['inside'], nostop=int(np.isnan(p['D']).sum()), target=int((~np.isnan(p['T'])).sum()),
        overnight=p['overnight'], nights=p['nights'], latest=f"{(p['latest'] - 360) % B.DAY // 60:02d}:{p['latest'] % 60:02d}", longs=longs, same=same)

# ---- files ----
def clean(x):
    if isinstance(x, dict): return {k: clean(v) for k, v in x.items()}
    if isinstance(x, (list, tuple, np.ndarray)): return [clean(v) for v in x]
    if isinstance(x, (float, np.floating)): return round(float(x), 4) if np.isfinite(x) else None
    return x.item() if isinstance(x, np.generic) else x
def write(f, x): t = f.with_suffix('.tmp'); t.write_text(json.dumps(clean(x), separators=(',', ':'), allow_nan=False), 'utf8'); os.replace(t, f)
def catalog(): return [s['id'] for s in json.loads((B.LOGS / 'catalog.json').read_text('utf8'))['strategies']]
def stamp_of(id):
    h = hashlib.sha256(pathlib.Path(__file__).read_bytes().replace(b'\r', b'')); h.update((B.LOGS / f'{id}.json').read_bytes()); h.update(str((B.CACHE / 'prices/done').stat().st_mtime).encode()); return h.hexdigest()[:16]
def done(f, key):
    if not f.exists(): return False
    with open(f, encoding='utf8') as h: return f'"print":"{key}"' in h.read(120)

M = {}
def start():
    import ctypes; ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x4000)
    M['m'] = B.checked(B.prices())
def one(id):
    try:
        key = stamp_of(id); r = judge(B.log(id), M['m']); L = B.log(id); L = L[L.e <= M['m'].t[-1]]; lost = -L.p[L.p < 0].sum()
        r['own'] = dict(avg=L.p.mean(), pf=L.p[L.p > 0].sum() / lost if lost else np.nan)
        row = dict(id=id, a=r['a']['verdict'], day=r['day']['verdict'], b=r['b']['verdict'], n=r['real']['n'][0], avg=r['real']['avg'][0], pf=r['real']['pf'], beatA=r['a']['beat'][0], beatDay=r['day']['beat'][0], beatB=r['b']['beat'][0])
        write(OUT / f'{id}.json', dict(print=key, id=id, row=row, stretches=[s for s, _ in STRETCHES], draws=N, **r)); return id, None
    except Exception: return id, traceback.format_exc()[-1500:]

def run(file, ids, stale, worker, init, workers):
    """One job per strategy that has changed, with the state on disk for the dashboard."""
    file.mkdir(parents=True, exist_ok=True); todo = [i for i in ids if stale(i)]; errors = {}; got = 0
    for f in file.glob('*.json'):
        if f.stem not in ids and f.stem != 'status': f.unlink()
    def status(state): write(file / 'status.json', dict(state=state, done=len(ids) - len(todo) + got, total=len(ids), errors=errors))
    status('running'); t0 = time.time()
    if todo:
        with mp.get_context('spawn').Pool(min(workers, len(todo)), init) as p:
            for id, err in p.imap_unordered(worker, todo):
                got += 1
                if err: errors[id] = err; print(id, err, flush=True)
                status('running')
    status('done'); print(file.name, len(todo), 'done,', len(errors), 'errors,', round(time.time() - t0), 's')

def main():
    a = argparse.ArgumentParser(); a.add_argument('--only', default=''); a.add_argument('--workers', type=int, default=3); a = a.parse_args()
    B.checked(B.prices()); ids = [i for i in catalog() if not a.only or i in a.only.split(',')]
    run(OUT, ids, lambda i: not done(OUT / f'{i}.json', stamp_of(i)), one, start, a.workers)
if __name__ == '__main__': main()
