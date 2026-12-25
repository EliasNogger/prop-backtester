"""On how many days two strategies are in opposite trades at the same time. Nearly every firm forbids that across a trader's own accounts, so the Several accounts page does not suggest such pairs."""
import json, functools
import numpy as np
@functools.lru_cache(4)
def trades(folder, made):
    out = {}
    for s in json.loads((folder / 'catalog.json').read_text('utf8'))['strategies']:
        g = json.loads((folder / f"{s['id']}.json").read_text('utf8')); C = {k: i for i, k in enumerate(g['cols'])}; R = g['rows']; day = lambda k: np.array([r[C[k]] for r in R], 'datetime64[D]').astype(np.int64)
        t = lambda k: (lambda h: h - 1440 * (h >= 1080))(np.array([int(r[C[k]][:2]) * 60 + int(r[C[k]][3:5]) for r in R])); d = day('d'); a, b = d * 1440 + t('et'), day('xd') * 1440 + t('xt'); i = np.argsort(a, kind='stable'); out[s['id']] = d[i], a[i], b[i], np.array([r[C['s']] for r in R])[i]
    return out
def days(folder, first, last):
    T = trades(folder, (folder / 'catalog.json').stat().st_mtime); lo, hi = (int(np.datetime64(x, 'D').astype(np.int64)) for x in (first, last)); ids = list(T); X = []
    for i in ids:
        d, a, b, s = T[i]; k = (d >= lo) & (d <= hi); X.append((d[k], a[k], b[k], s[k]))
    res = []
    for x, (d, a, b, s) in enumerate(X):
        row = []
        for D, A, B_, S in X[:x]:
            # Trades of the other one that start before this one ends and have not ended before it starts. Long ones are few, so the end is checked against the latest end so far.
            if not len(a) or not len(A): row.append(0); continue
            top = np.maximum.accumulate(B_); i = np.searchsorted(top, a, 'right'); j = np.searchsorted(A, b, 'left'); hit = set()
            for n in np.flatnonzero(j > i): q = slice(i[n], j[n]); m = (S[q] != s[n]) & (B_[q] > a[n]); hit.update(np.maximum(D[q][m], d[n]).tolist())
            row.append(len(hit))
        res.append(row)
    return dict(ids=ids, days=res)
