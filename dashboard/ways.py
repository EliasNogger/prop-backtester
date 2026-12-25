"""The order of highs and lows inside every trade, for plans whose loss floor rises during a trade: a dip after a new high can end an account even when the trade recovers.
Writes cache/ways/<id>.json: trade number -> [[best open result so far, lowest one after it, minutes from the entry to that low], ...] in points for one contract, before costs.
From one-minute prices: the order inside a minute, and the minute of the exit, are left out, so a few such dips are still missed.
Usage: python dashboard/ways.py"""
import json, pathlib
import numpy as np, pyarrow.parquet as pq, pyarrow.compute as pc
from news import minutes, CACHE, PRICES

OUT = CACHE / 'ways'
SMALL = 8       # points. A smaller dip cannot reach any plan's floor: the test in ways.test.ts checks that against the plans
def way(h, l, side, ep, clean):
    """h, l: the minutes from the entry to the one before the exit. clean: entered at the open, so the entry minute's best price came after the entry."""
    up, dn = (h - ep, l - ep) if side > 0 else (ep - l, ep - h)
    if len(up) < 2: return []
    up = up.copy(); up[0] = up[0] if clean else 0
    pk = np.maximum(np.maximum.accumulate(up)[:-1], 0); lo = dn[1:]; first = np.flatnonzero(np.r_[True, pk[1:] > pk[:-1]]); low = np.minimum.reduceat(lo, first); end = np.r_[first[1:], len(lo)]; out = []
    for n in np.flatnonzero((pk[first] - low >= SMALL) | (low < np.minimum.accumulate(np.r_[0, low[:-1]]))):
        a, b = first[n], end[n]; out.append([round(float(pk[a]), 2), round(float(low[n]), 2), int(a + 1 + np.argmin(lo[a:b]))])
    return out if any(p - q >= SMALL for p, q, _ in out) else []
def prices():
    T = pq.read_table(PRICES, columns=['ts_et', 'open', 'high', 'low']); return (pc.local_timestamp(T['ts_et']).to_numpy().astype('datetime64[m]').astype(np.int64), *(T[x].to_numpy() for x in ('open', 'high', 'low')))
def ids(): return [s['id'] for s in json.loads((CACHE / 'catalog.json').read_text('utf8'))['strategies']]
def stale():
    new = max(pathlib.Path(__file__).stat().st_mtime, (CACHE / 'catalog.json').stat().st_mtime); return any(not (OUT / f'{i}.json').exists() or (OUT / f'{i}.json').stat().st_mtime < new for i in ids())
def build():
    t, o, h, l = prices(); OUT.mkdir(parents=True, exist_ok=True); seen = dict(trades=0, with_dips=0, not_in_prices=0)
    for i in ids():
        g = json.loads((CACHE / f'{i}.json').read_text('utf8')); C = {k: n for n, k in enumerate(g['cols'])}; R = g['rows']; col = lambda k: [r[C[k]] for r in R]
        A, B = np.searchsorted(t, minutes(col('d'), col('et'))), np.searchsorted(t, minutes(col('xd'), col('xt'))); res = {}; seen['trades'] += len(R)
        for r, a, b in zip(R, A, B):
            if b < a + 2: continue
            # The log can stand on another contract around a switch: shifted by the difference, as in news.py.
            ep = r[C['ep']]
            if not l[a] - 5 <= ep <= h[a] + 5: ep = o[a]; seen['not_in_prices'] += 1
            v = way(h[a:b], l[a:b], r[C['s']], ep, abs(o[a] - ep) <= .5)
            if v: res[r[C['n']]] = v
        seen['with_dips'] += len(res); f = OUT / f'{i}.json'; f.with_suffix('.tmp').write_text(json.dumps(res, separators=(',', ':')), 'utf8'); f.with_suffix('.tmp').replace(f)
    return seen
if __name__ == '__main__': print(build())
