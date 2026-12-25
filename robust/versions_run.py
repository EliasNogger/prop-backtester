"""Trade lists of slightly different versions of every strategy, for the prop pages: the same versions as the "Other settings" check (settings moved by up to 25%) and late entries.
The dashboard runs them through a plan's rules, so that a pass chance can be shown as a range. Started after checks_run.py; only redoes what has changed.
Usage: versions_run.py [--only id,id] [--workers 2]"""
import sys, os, json, time, argparse, traceback, pathlib, multiprocessing as mp
import numpy as np, pandas as pd, base as B, checks_run as C
OUT = B.CACHE / 'versions'; V = 300; NEAR = .25; LATE = (1, 2, 3, 5, 10, 15); EVENTS = B.H.parent / 'dashboard/news/events.json'; BEFORE, AFTER = 2, 5; SMALL = 15.      # news windows as in dashboard/news.py
G = {}
def start():
    B.calm()
    G['m'] = B.checked(B.prices()); G['S'] = C.strats(); ev = json.loads(EVENTS.read_text('utf8'))['events'] if EVENTS.exists() else []
    e = np.array([B.stamp(d, h) for d, h, _ in ev], np.int64); i = np.argsort(e, kind='stable'); G['ev'] = e[i], [ev[j][2] for j in i]
def stamp_of(s, S): return C.print_of(s, S) + '|' + str(max(pathlib.Path(__file__).stat().st_mtime, EVENTS.stat().st_mtime if EVENTS.exists() else 0, (B.LOGS / f'{s.id}.json').stat().st_mtime))
@B.cached
def _span(h, l, a, b, side, ep, lo, hi):
    """Worst and best open result from the entry minute to the one before the exit."""
    for n in range(len(a)):
        x, y = h[a[n]], l[a[n]]
        for i in range(a[n] + 1, b[n]): x = max(x, h[i]); y = min(y, l[i])
        lo[n], hi[n] = (y - ep[n], x - ep[n]) if side[n] > 0 else (ep[n] - x, ep[n] - y)
@B.cached
def _dip(o, h, l, a, b, side, ep, out):
    """The deepest fall from a new best open result, for floors that rise during a trade: best, lowest after it in quarter points, minutes to that low. As in dashboard/ways.py, but only the deepest."""
    for n in range(len(a)):
        s = side[n]; pk = 0.; top = 0.; most = 0.
        if abs(o[a[n]] - ep[n]) <= .5: pk = max(0., (h[a[n]] - ep[n]) if s > 0 else (ep[n] - l[a[n]]))
        for i in range(a[n] + 1, b[n]):
            low = (l[i] - ep[n]) if s > 0 else (ep[n] - h[i])
            if pk - low > most: most = pk - low; out[n, 0] = round(pk * 4); out[n, 1] = round(low * 4); out[n, 2] = i - a[n]
            pk = max(pk, (h[i] - ep[n]) if s > 0 else (ep[n] - l[i]))
        if most < SMALL: out[n] = 0
def price_in(T, m, L):
    """Entry price: that of the log's trade with the same entry, else the open of the entry minute. Trades has none."""
    a = np.minimum(np.searchsorted(m.t, T.entry), len(m.t) - 1); q = L.reindex(pd.MultiIndex.from_arrays([T.entry, T.side])); own = q.to_numpy(float); return a, np.where(np.isnan(own), m.o[a], own), ~np.isnan(own)
def near(m, E, X, side, ep):
    """What news.py notes per trade: [kind, minutes from the release to the entry, to the exit, prices until 1 and 2 minutes before]."""
    EV, K = G['ev']; t, o, h, l, c = m.t, m.o, m.h, m.l, m.c; lo, hi = np.searchsorted(EV, E - AFTER, 'right'), np.searchsorted(EV, X + BEFORE, 'right'); out = {}
    for n in np.flatnonzero(hi > lo):
        p0 = np.searchsorted(t, E[n]); shift = 0 if l[p0] - 5 <= ep[n] <= h[p0] + 5 else ep[n] - o[p0]; hits = []
        for e in range(lo[n], hi[n]):
            x = [K[e], int(E[n] - EV[e]), int(X[n] - EV[e])]
            for w in (1, 2):
                cut = None
                if x[1] < -w and x[2] >= -w and (p1 := np.searchsorted(t, EV[e] - w)) > p0:
                    q = o[p1] if p1 < len(t) and t[p1] == EV[e] - w else c[p1 - 1]; a, b = l[p0:p1].min(), h[p0:p1].max(); cut = [round(float(v + shift), 2) for v in ((q, a, b) if side[n] > 0 else (q, b, a))]
                x.append(cut)
            hits.append(x)
        out[int(n)] = hits
    return out
def joint(E, X, S, p, ep, w, m):
    """Column low of the logs with shares: the worst account result with everything open counted together, from this entry to the next one, seen from the balance after the trades before it."""
    low = np.zeros(len(E)); day = E // B.DAY; i = 0
    while i < len(E):
        j = i
        while j < len(E) and day[j] == day[i]: j += 1
        z0 = max(X[i:j].max(), E[i:j].max() + 1); a0 = E[i]; k = np.searchsorted(m.t, [a0, z0]); g = m.t[k[0]:k[1]] - a0; hi, lo = (np.full(z0 - a0, np.nan) for _ in '12'); hi[g] = m.h[k[0]:k[1]]; lo[g] = m.l[k[0]:k[1]]; eq = np.zeros(z0 - a0)
        for n in range(i, j):
            e = np.zeros(z0 - a0); a, z = E[n] - a0, X[n] - a0; o = ((lo if S[n] > 0 else hi) - ep[n]) * S[n]; e[a:z] = pd.Series(o[a:z]).ffill().fillna(0); e[z:] = p[n]; eq += e * w
        done = 0.
        for n in range(i, j):
            z = E[n + 1] - a0 if n + 1 < j else z0 - a0; a = E[n] - a0; low[n] = min(0., eq[a:z].min() - done) if z > a else 0.; done += p[n] * w
        i = j
    return low
def joint_in(id): return next(s['facts']['joint'] for s in json.loads((B.LOGS / 'catalog.json').read_text('utf8'))['strategies'] if s['id'] == id)      # the log has its own column for everything open together
def one(id):
    t0 = time.time(); s = G['S'][id]; m = G['m']; log = json.loads((B.LOGS / f'{id}.json').read_text('utf8')); L = B.log(id); pick = np.round(np.linspace(0, int(NEAR / C.REACH * C.N) - 1, V)).astype(int); D = C.draws(s, C.N)[1][pick]; keys = [p.key for p in s.params]
    ep_of = L.drop_duplicates(['e', 's']).set_index(['e', 's']).ep; end = m.t[-1]; share = joint_in(id); w = float(log['rows'][0][log['cols'].index('w')]) if share else 1.
    runs = [('own', s.own(), 0)] + [(f'late{k}', s.own(), k) for k in LATE] + [(f'v{k}', dict(zip(keys, d)), 0) for k, d in enumerate(D)]; seen = {}; rows = []; lists = {}; guess = total = 0
    for name, q, delay in runs:
        T = s.run(m, q, 1, delay); a, ep, known = price_in(T, m, ep_of); E, X, S = (np.asarray(v, np.int64) for v in T[:3]); guess += (~known).sum(); total += len(E)
        p = np.asarray(T.pts, float) - B.FEE; p = p / w; move = p + B.FEE + .5; b = np.minimum(np.searchsorted(m.t, X), len(m.t) - 1); lo, hi = np.empty(len(E)), np.empty(len(E)); _span(m.h, m.l, a, np.maximum(b, a + 1), S, ep, lo, hi)
        inside = b > a; lo = np.minimum(np.where(inside, lo, 0), np.minimum(move, 0)); hi = np.maximum(np.where(inside, hi, 0), np.maximum(move, 0)); al = joint(E, X, S, p, ep, w, m) if share else lo; lists[name] = k = np.empty(len(E), np.int32)
        for n, r in enumerate(zip(E.tolist(), X.tolist(), S.tolist(), np.round(ep, 2).tolist(), np.round(p, 4).tolist(), np.round(lo, 2).tolist(), np.round(hi, 2).tolist(), np.round(al, 3).tolist())):
            if r not in seen: seen[r] = len(rows); rows.append(r)
            k[n] = seen[r]
    R = np.array(rows); news = near(m, R[:, 0].astype(np.int64), R[:, 1].astype(np.int64), R[:, 2], R[:, 3])
    # Entry order; every version is its trades' places in that list, written as steps, which keeps the file small.
    order = np.lexsort((R[:, 1], R[:, 0])); place = np.empty(len(order), np.int64); place[order] = np.arange(len(order)); steps = lambda k: np.diff(np.sort(place[k]), prepend=0).tolist(); num = lambda v: int(v) if v == int(v) else float(v)
    res = dict(id=id, made=time.strftime('%Y-%m-%d'), print=stamp_of(s, G['S']), end=B.REAL_END, near=NEAR, cols=['in', 'out', 's', 'ep', 'p', 'mae', 'mfe'] + ['low'] * share, w=w, rows=[[num(x) for x in R[i][:8 if share else 7]] for i in order], news={int(place[k]): v for k, v in news.items()}, guessed=round(guess / total, 4),
        runs={k: steps(v) for k, v in lists.items()})
    e = R[order]; a, b = np.searchsorted(m.t, e[:, 0]), np.searchsorted(m.t, e[:, 1]); dip = np.zeros((len(e), 3), np.int32); _dip(np.asarray(m.o), np.asarray(m.h), np.asarray(m.l), a, b, e[:, 2], e[:, 3], dip)
    OUT.mkdir(parents=True, exist_ok=True); C.write(OUT / f'{id}.dips', dip.ravel().tolist()); C.write(OUT / f'{id}.json', res); return dict(id=id, trades=len(rows), listed=total, guessed=res['guessed'], mb=round((OUT / f'{id}.json').stat().st_size / 1e6, 1), s=round(time.time() - t0, 1))
def safe(id):
    try: return one(id)
    except Exception: return dict(id=id, error=traceback.format_exc()[-1500:])
def fresh(id, S):
    f = OUT / f'{id}.json'
    if not f.exists(): return False
    with open(f, encoding='utf8') as h: return f'"print":"{stamp_of(S[id], S)}"' in h.read(300)
def main():
    a = argparse.ArgumentParser(); a.add_argument('--only', default=''); a.add_argument('--workers', type=int, default=2); a = a.parse_args(); S = C.strats(); ids = [i for i in S if (not a.only or i in a.only.split(',')) and not fresh(i, S)]
    if not ids: print('versions: nothing to do'); return
    B.checked(B.prices())
    with mp.get_context('spawn').Pool(min(a.workers, len(ids)), start) as p:
        for r in p.imap_unordered(safe, ids): print(json.dumps(r), flush=True)
if __name__ == '__main__': main()
