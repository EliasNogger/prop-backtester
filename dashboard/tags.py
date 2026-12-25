"""What kind of market each trade was opened in, only with what was known at that minute: cache/tags/<strategy>.json, one value per log row.
A session counts as one when the stock market was open that day: short futures sessions on US holidays are not "the day before".
exp   range since 18:00 up to the entry, against the median of the 20 sessions before at the same minute (from 18:30)
pd    price against the high and low of the New York session before: 1 above, 0 between, -1 below. Not known on the day of a contract switch
on    price against the high and low from 18:00 to 09:29: 1, 0, -1. Known from 09:30 to 16:59
vwap  price against the average traded price since 18:00, in %
cache/tags/levels.npz: the same levels per trading day for the chart, VWAP every 5 minutes; between(a, z) reads them.
cache/tags/days.json: per strategy and day the trades and what they won and lost, 1 micro contract after the log's costs (1 tick a side).
Daily readings (VIX, trend, volatility, gap) are in cache/features.json, made by features.py. refresh() renews everything.
Usage: python dashboard/tags.py [--refresh]"""
import datetime, json, os, pathlib, subprocess, sys, threading, time, urllib.request, zoneinfo
import numpy as np, pyarrow.parquet as pq, pyarrow.compute as pc

HERE = pathlib.Path(__file__).resolve().parent; ROOT = HERE.parent; CACHE = HERE / 'cache'; OUT = CACHE / 'tags'; VIX = HERE / 'vix/VIX_History.csv'
PRICES = ROOT / 'data/prices.parquet'; SOURCE = 'https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv'
M = 1380; NY, END = 930, 1320      # minutes after 18:00: a trading day until 17:00, 09:30 and 16:00

def minute(h): h = np.array([int(x[:2]) * 60 + int(x[3:5]) for x in h]); return np.where(h >= 1080, h - 1080, h + 360)
def day(d): return np.array(d, 'datetime64[D]').astype(np.int64)
def write(f, v): t = f.with_suffix('.tmp'); t.write_text(json.dumps(v, separators=(',', ':')), 'utf8'); os.replace(t, f)
def catalog(): return json.loads((CACHE / 'catalog.json').read_text('utf8'))['strategies']
def stale():
    new = max(f.stat().st_mtime for f in (pathlib.Path(__file__), PRICES, CACHE / 'catalog.json')); F = [OUT / 'days.json', OUT / 'levels.npz', *(OUT / f"{s['id']}.json" for s in catalog())]
    return any(not f.exists() or f.stat().st_mtime < new for f in F)

def prices():
    """Per trading day and minute. before[k]: known when minute k begins."""
    T = pq.read_table(PRICES, columns=['ts_et', 'tday', 'contract', 'open', 'high', 'low', 'close', 'volume']); t = pc.local_timestamp(T['ts_et']).to_numpy().astype('datetime64[m]').astype(np.int64); d = T['tday'].to_numpy().astype('datetime64[D]').astype(np.int64)
    k = t - (d * 1440 - 360); keep = (k >= 0) & (k < M); D, i = np.unique(d[keep], return_inverse=True); k = k[keep]; g = lambda c: T[c].to_numpy()[keep]
    def grid(v, empty=np.nan): a = np.full((len(D), M), empty); a[i, k] = v; return a
    o, h, l, c, v = (g(x) for x in ('open', 'high', 'low', 'close', 'volume')); H, L, V = grid(h), grid(l), grid(v, 0.); PV = grid((h + l + c) / 3 * v, 0.)
    names = np.array([str(x) for x in T['contract'].combine_chunks().dictionary.to_pylist()]) if hasattr(T['contract'].combine_chunks(), 'dictionary') else None
    code = np.empty(len(D), object); code[i] = names[T['contract'].combine_chunks().indices.to_numpy()[keep]]
    hi, lo = np.fmax.accumulate(H, 1), np.fmin.accumulate(L, 1); late = lambda a: np.concatenate([np.full((len(D), 1), np.nan), a[:, :-1]], 1); hi, lo = late(hi), late(lo)
    with np.errstate(all='ignore'): vwap = late(np.cumsum(PV, 1) / np.cumsum(V, 1))
    return dict(D=D, code=code, O=grid(o), H=H, L=L, hi=hi, lo=lo, vwap=vwap)
def levels(P):
    import warnings; warnings.simplefilter('ignore', RuntimeWarning); D, H, L = P['D'], P['H'], P['L']; n = len(D); R = (P['hi'] - P['lo']).astype(np.float32)
    full = np.isfinite(H[:, NY:END]).sum(1) >= 170                                          # days with a New York session, half days included
    full &= ~np.isin(D, day(json.loads((CACHE / 'features.json').read_text('utf8'))['holidays']))
    ses = np.flatnonzero(full); usual = np.full((n, M), np.nan, np.float32); pdh = np.full(n, np.nan); pdl = pdh.copy(); sH, sL = np.nanmax(H[:, NY:END], 1), np.nanmin(L[:, NY:END], 1)
    for i in range(n):
        j = np.searchsorted(ses, i); w = ses[max(0, j - 20):j]
        if len(w) == 20: usual[i] = np.where(np.isfinite(R[w]).sum(0) >= 15, np.nanmedian(R[w], 0), np.nan)
        if j and P['code'][ses[j - 1]] == P['code'][i] and D[i] - D[ses[j - 1]] <= 5: pdh[i], pdl[i] = sH[ses[j - 1]], sL[ses[j - 1]]
    some = np.isfinite(H[:, :NY]).sum(1) >= 120
    return dict(R=R, usual=usual, night=some, pdh=pdh, pdl=pdl, onh=np.where(some, np.nanmax(H[:, :NY], 1), np.nan), onl=np.where(some, np.nanmin(L[:, :NY], 1), np.nan))
def tag(P, X, d, k, ep):
    """d: day numbers, k: entry minutes, ep: entry prices of the log."""
    i = np.searchsorted(P['D'], d); ok = i < len(P['D']); i = np.where(ok, i, 0); ok &= (P['D'][i] == d) & (k >= 0) & (k < M); k = np.where(ok, k, 0); at = lambda a: np.where(ok, a[i, k], np.nan); of = lambda a: np.where(ok, a[i], np.nan)
    near = (at(P['L']) - 5 <= ep) & (ep <= at(P['H']) + 5); p = np.where(near, ep, at(P['O']))          # another contract in the log around a switch: the price in the file
    side = lambda h, l: np.where(np.isfinite(p) & np.isfinite(h), np.where(p > h, 1., np.where(p < l, -1., 0.)), np.nan); ny = (k >= NY); whole = ~ny | X['night'][i]      # a night without prices: the range and VWAP since 18:00 are not known either
    with np.errstate(all='ignore'): e = at(X['R']) / at(X['usual']); v = (p / at(P['vwap']) - 1) * 100
    return dict(exp=np.where((k >= 30) & whole & np.isfinite(e), e, np.nan), pd=side(of(X['pdh']), of(X['pdl'])), on=np.where(ny, side(of(X['onh']), of(X['onl'])), np.nan), vwap=np.where(whole, v, np.nan)), ok & ~near & np.isfinite(at(P['O']))
def build():
    OUT.mkdir(parents=True, exist_ok=True); P = prices(); X = levels(P); sums = {}; seen = dict(trades=0, other_price=0, unknown={})
    for s in catalog():
        g = json.loads((CACHE / f"{s['id']}.json").read_text('utf8')); C = {c: n for n, c in enumerate(g['cols'])}; R = g['rows']; col = lambda c: [r[C[c]] for r in R]; u = s['unit']
        T, odd = tag(P, X, day(col('d')), minute(col('et')), np.array(col('ep'), float)); clean = lambda a, n: [None if not np.isfinite(x) else round(float(x), n) if n else int(x) for x in a]
        write(OUT / f"{s['id']}.json", dict(n=col('n'), exp=clean(T['exp'], 3), pd=clean(T['pd'], 0), on=clean(T['on'], 0), vwap=clean(T['vwap'], 4)))
        seen['trades'] += len(R); seen['other_price'] += int(odd.sum())
        for k, a in T.items(): seen['unknown'][k] = seen['unknown'].get(k, 0) + int((~np.isfinite(a)).sum())
        one = {}
        for d, p, w in zip(col('d'), col('p'), col('w')): v = (p - u.get('mx', 0) * w) * u['up']; x = one.setdefault(d, [0, 0., 0.]); x[0] += 1; x[1 if v > 0 else 2] += abs(v)
        sums[s['id']] = [[d, n, round(a, 2), round(b, 2)] for d, (n, a, b) in sorted(one.items())]
    t = OUT / 'levels.tmp.npz'; v = P['vwap'][:, ::5].astype(np.float32); v[~X['night']] = np.nan
    np.savez(t, D=P['D'], vwap=v, **{k: X[k] for k in ('pdh', 'pdl', 'onh', 'onl')}); os.replace(t, OUT / 'levels.npz')
    write(OUT / 'days.json', sums); return seen
def between(a, z, most=45):
    """Levels of the trading days a to z. start: 18:00 in New York the evening before, in seconds. vwap: one value per 5 minutes from there, known when they begin."""
    NEW_YORK = zoneinfo.ZoneInfo('America/New_York')
    with np.load(OUT / 'levels.npz') as f: D = f['D']; i, j = np.searchsorted(D, day([a])[0]), np.searchsorted(D, day([z])[0], 'right'); j = min(j, i + most); X = {k: f[k][i:j] for k in ('pdh', 'pdl', 'onh', 'onl', 'vwap')}
    num = lambda x: None if not np.isfinite(x) else round(float(x), 2); out = []
    for n, d in enumerate(D[i:j]):
        e = datetime.date(1970, 1, 1) + datetime.timedelta(days=int(d) - 1); start = datetime.datetime(e.year, e.month, e.day, 18, tzinfo=NEW_YORK)
        out.append(dict(d=str(e + datetime.timedelta(days=1)), start=int(start.timestamp()), **{k: num(X[k][n]) for k in ('pdh', 'pdl', 'onh', 'onl')}, vwap=[num(x) for x in X['vwap'][n]]))
    return out

# ---- at most every 3 hours: Cboe's file of the VIX, then the readings ----
lock = threading.Lock(); asked = 0.
def fetch():
    """The new file only replaces the old one when it holds everything the old one has."""
    try: new = urllib.request.urlopen(urllib.request.Request(SOURCE, headers={'User-Agent': 'prop-backtester'}), timeout=30).read().decode('ascii')
    except Exception as e: return f'VIX not renewed: {type(e).__name__}'
    old = VIX.read_text('ascii') if VIX.exists() else ''; n = [x.strip() for x in new.strip().splitlines()]; o = [x.strip() for x in old.strip().splitlines()]
    if n[0] != 'DATE,OPEN,HIGH,LOW,CLOSE' or len(n) < len(o) or n[:max(0, len(o) - 5)] != o[:max(0, len(o) - 5)] or not all(x.count(',') == 4 for x in n): return 'VIX not renewed: unexpected file'
    VIX.parent.mkdir(exist_ok=True)
    if n != o: t = VIX.with_suffix('.tmp'); t.write_text('\n'.join(n) + '\n', 'ascii'); os.replace(t, VIX)
    return 'ok'
def refresh(gap=3 * 3600):
    global asked
    with lock:
        said = 'recent'
        if time.time() - asked > gap: asked = time.time(); said = fetch()
        out = CACHE / 'features.json'; src = [VIX, HERE / 'features.py', PRICES]
        if not out.exists() or max(f.stat().st_mtime for f in src if f.exists()) > out.stat().st_mtime: subprocess.run([sys.executable, '-X', 'utf8', str(HERE / 'features.py')], check=True, timeout=300, capture_output=True)
        if stale(): build()
        return said
if __name__ == '__main__': print(refresh(0) if '--refresh' in sys.argv else build())
