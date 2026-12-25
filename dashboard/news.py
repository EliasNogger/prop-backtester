"""Trades near big US news, for the firms' news rules. Reads news/events.json and minute prices, writes cache/news/<strategy>.json.
Usage: python dashboard/news.py"""
import json, pathlib
import numpy as np, pyarrow.parquet as pq, pyarrow.compute as pc

HERE = pathlib.Path(__file__).resolve().parent; CACHE = HERE / 'cache'; OUT = CACHE / 'news'; EVENTS = HERE / 'news' / 'events.json'
PRICES = HERE.parent / 'data' / 'prices.parquet'
BEFORE, AFTER = 2, 5        # the widest windows any firm uses: flat 2 minutes before, smaller size until 5 minutes after

def minutes(d, h):
    """Minutes since 1970 on the New York clock. An evening trade belongs to the next trading day, so its own date is a day earlier."""
    h = np.array([int(x[:2]) * 60 + int(x[3:5]) for x in h]); return np.array(d, 'datetime64[D]').astype(int) * 1440 + h - np.where(h >= 1080, 1440, 0)
def stale():
    if not EVENTS.exists(): return False
    src = [EVENTS, pathlib.Path(__file__), CACHE / 'catalog.json']; new = max(f.stat().st_mtime for f in src); ids = [s['id'] for s in json.loads((CACHE / 'catalog.json').read_text('utf8'))['strategies']]
    return any(not (OUT / f'{i}.json').exists() or (OUT / f'{i}.json').stat().st_mtime < new for i in ids)
def build():
    ev = json.loads(EVENTS.read_text('utf8'))['events']; EV = np.array([np.datetime64(d, 'D').astype(int) * 1440 + int(h[:2]) * 60 + int(h[3:]) for d, h, _ in ev]); i = np.argsort(EV, kind='stable'); EV = EV[i]; K = [ev[j][2] for j in i]
    T = pq.read_table(PRICES, columns=['ts_et', 'open', 'high', 'low', 'close']); t = pc.local_timestamp(T['ts_et']).to_numpy().astype('datetime64[m]').astype(np.int64); o, h, l, c = (T[x].to_numpy() for x in ('open', 'high', 'low', 'close')); j = np.argsort(t, kind='stable'); t, o, h, l, c = t[j], o[j], h[j], l[j], c[j]
    OUT.mkdir(parents=True, exist_ok=True); seen = dict(trades=0, near=0, odd=0)
    for s in json.loads((CACHE / 'catalog.json').read_text('utf8'))['strategies']:
        g = json.loads((CACHE / f"{s['id']}.json").read_text('utf8')); C = {k: n for n, k in enumerate(g['cols'])}; R = g['rows']; col = lambda k: [r[C[k]] for r in R]
        a, b = minutes(col('d'), col('et')), minutes(col('xd'), col('xt')); lo, hi = np.searchsorted(EV, a - AFTER, 'right'), np.searchsorted(EV, b + BEFORE, 'right'); res = {}; seen['trades'] += len(R)
        for n in np.flatnonzero(hi > lo):
            r = R[n]; p0 = np.searchsorted(t, a[n]); hits = []
            # The price in the file against the price in the log: another contract around a switch is shifted by the difference.
            near = p0 < len(t) and l[p0] - 5 <= r[C['ep']] <= h[p0] + 5; shift = 0 if near or p0 >= len(t) else r[C['ep']] - o[p0]; seen['odd'] += not near
            for e in range(lo[n], hi[n]):
                x = [K[e], int(a[n] - EV[e]), int(b[n] - EV[e])]
                for m in (1, 2):
                    cut = None
                    if x[1] < -m and x[2] >= -m:
                        p1 = np.searchsorted(t, EV[e] - m)
                        if p1 > p0:
                            price = o[p1] if p1 < len(t) and t[p1] == EV[e] - m else c[p1 - 1]; L, H = l[p0:p1].min(), h[p0:p1].max(); cut = [round(float(v + shift), 2) for v in ((price, L, H) if r[C['s']] > 0 else (price, H, L))]
                    x.append(cut)
                hits.append(x)
            res['|'.join(f'{v:.12g}' if isinstance(v, float) else str(v) for v in (r[C[k]] for k in ('d', 'et', 'xt', 's', 'ep', 'xp')))] = hits; seen['near'] += 1
        f = OUT / f"{s['id']}.json"; f.with_suffix('.tmp').write_text(json.dumps(res, separators=(',', ':')), 'utf8'); f.with_suffix('.tmp').replace(f)
    return seen
if __name__ == '__main__': print(build())
