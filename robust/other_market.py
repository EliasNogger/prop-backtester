"""S&P test: the same rules on the S&P 500 future (ES). The S&P gets the same minutes as NQ and its prices are multiplied by one number per contract, so that they stand
at NQ's level and a setting in points means about the same. Every strategy runs with its own settings, and once more with its point settings made smaller by the ratio
of the daily ranges. Started by run_all.py; only redoes what has changed. Usage: other_market.py [--only id,id] [--workers 3]"""
import os, json, hashlib, argparse, pathlib, importlib, traceback
import numpy as np, pandas as pd, base as B, checks_run as C, entries_run as E

OUT = B.H / 'results/other'; CACHE = B.CACHE / 'es_market'; SOURCE = B.ROOT / 'data/es.parquet'
FROM = str((pd.Timestamp(B.YEARS['first']) + pd.DateOffset(months=4)).date())      # the first months only warm the averages up
STRETCHES = ((f"{B.YEARS['first'][:4]} to 2019", '2000-01-01'), ('2020 to 2022', '2020-01-01'), (f'2023 to {pd.Timestamp(B.REAL_END):%b %Y}', '2023-01-01'))
CUTS = np.array([B.stamp(d, '00:00') for _, d in STRETCHES[1:]])
# The limits of the verdict, fixed before any result was seen. Never move them. On the strategy's own settings, over all the common dates, after costs:
# "works": profit factor at least 1.05 and at least a third of NQ's excess over 1.00 left. "not": under 1.00. Otherwise "weak". Under FEW trades: no verdict.
WORKS, THIRD, FEW = 1.05, 1 / 3, 30
FULL = .9      # a day with fewer of NQ's minutes in the S&P file is left out on both markets

class Both(Exception): pass

def build():
    """The S&P on NQ's minutes, once on disk. A minute without an S&P trade keeps the last price."""
    done = CACHE / 'done'; new = max(SOURCE.stat().st_mtime, (B.CACHE / 'prices/done').stat().st_mtime, pathlib.Path(__file__).stat().st_mtime)
    if done.exists() and done.stat().st_mtime >= new: return
    CACHE.mkdir(parents=True, exist_ok=True)
    x = pd.read_parquet(SOURCE); x = x.assign(t=x.ts_et.dt.tz_localize(None).astype('datetime64[s]').astype('int64') // 60).sort_values('t', kind='stable').drop_duplicates('t')
    es_t = x.t.to_numpy(); es_con = pd.factorize(x.contract.astype(str))[0].astype(np.int32); m = B.checked(B.prices()); a, z = np.searchsorted(m.t, [es_t[0], es_t[-1] + 1]); n = B.Market(*(np.array(v[a:z]) for v in m))
    j = np.searchsorted(es_t, n.t, 'right') - 1; have = es_t[j] == n.t; con = es_con[j]
    px = {k: np.where(have, x[name].to_numpy(float)[j], x.close.to_numpy(float)[j]) for k, name in zip('ohlc', ('open', 'high', 'low', 'close'))}; v = np.where(have, x.volume.to_numpy(float)[j], 0.)
    factor = np.empty(len(n.t))
    for k in np.unique(con):      # one factor per contract, from its first day, so never from anything later
        at = np.flatnonzero(con == k); first = at[have[at]][:1380]; factor[at] = np.median(n.c[first] / px['c'][first])
    o, h, l, c = (np.round(px[k] * factor * 4) / 4 for k in 'ohlc'); rk, rj = np.ones(len(o)), np.zeros(len(o)); i = np.flatnonzero(con[1:] != con[:-1]) + 1; rk[i] = o[i] / c[i - 1]; rj[i] = o[i] - c[i - 1]
    ses = (n.t + 360) // B.DAY; days, d = np.unique(ses, return_inverse=True); full = np.bincount(d, have) / np.bincount(d) >= FULL
    high = lambda v: np.maximum.reduceat(v, np.r_[0, np.flatnonzero(np.diff(d)) + 1]); low = lambda v: -high(-v)
    use = full & (np.bincount(d) > 600) & (days * B.DAY >= B.stamp(FROM, '00:00')); ratio = float((high(h) - low(l))[use].mean() / (high(n.h) - low(n.l))[use].mean())
    for k, val in dict(t=n.t, o=o, h=h, l=l, c=c, v=v, con=con, rk=rk, rj=rj, factor=factor, bad=days[~full]).items(): np.save(CACHE / f'{k}.npy', val)
    (CACHE / 'meta.json').write_text(json.dumps(dict(ratio=ratio, to=str(np.datetime64(int(n.t[-1]), 'm'))[:10], filled=float(1 - have.mean()), left_out=int((~full).sum()))), 'utf8'); done.write_text('')

def load():
    es = B.Market(*(np.asarray(np.load(CACHE / f'{k}.npy', mmap_mode='r')) for k in B.Market._fields))
    return es, np.load(CACHE / 'factor.npy'), np.load(CACHE / 'bad.npy'), json.loads((CACHE / 'meta.json').read_text('utf8'))

def trades(S, id, m, slip, scale=1.0):
    """A strategy's trades with its own settings; scale multiplies every setting in points."""
    def one(i):
        s = S[i]; own = {p.key: p.value * scale if p.unit == 'points' else p.value for p in s.params}; return s.run(m, own, slip, 0)
    s = S[id]
    if not s.parts: return one(id)
    got = {p: one(p) for p in s.parts}; return importlib.import_module(C.FILE[id]).combine_trades(id, got)

def on_es(S, id, es, factor, scale):
    """One tick of the S&P is its factor in NQ ticks: the rules run once for each whole number of ticks, and every trade is taken from the run of its own contract."""
    ticks = np.maximum(1, np.round(factor)).astype(int); parts = []
    for k in np.unique(ticks):
        T = trades(S, id, es, int(k), scale); own = ticks[np.minimum(np.searchsorted(es.t, T.entry), len(es.t) - 1)] == k; parts.append([v[own] for v in T])
    out = [np.concatenate(v) for v in zip(*parts)]; order = np.argsort(out[0], kind='stable'); return B.Trades(*(v[order] for v in out))

def numbers(T, bad, end):
    """Trades, profit factor and average trade over all common dates and each stretch."""
    keep = (T.entry >= B.stamp(FROM, '00:00')) & (T.entry <= end) & ~np.isin((T.entry + 360) // B.DAY, bad); p = np.asarray(T.pts)[keep] - B.FEE; part = np.searchsorted(CUTS, np.asarray(T.entry)[keep], 'right'); out = []
    for v in [p] + [p[part == i] for i in range(3)]:
        lost = -v[v < 0].sum(); out.append(dict(n=len(v), pf=v[v > 0].sum() / lost if lost else np.nan, avg=v.mean() if len(v) else np.nan))
    return out

def verdict(es, nq):
    if es['n'] < FEW or not np.isfinite(es['pf']): return 'cannot'
    if es['pf'] < 1: return 'not'
    return 'works' if es['pf'] >= WORKS and es['pf'] - 1 >= THIRD * (nq['pf'] - 1) else 'weak'

# ---- files and workers ----
def stamp_of(id, S):
    h = hashlib.sha256(pathlib.Path(__file__).read_bytes().replace(b'\r', b'')); h.update(str(SOURCE.stat().st_mtime).encode()); h.update((C.print_of(S[id], S) if id in S else 'no rules').encode()); return h.hexdigest()[:16]
G = {}
def start():
    E.start(); G['S'] = C.strats(); G['es'], G['factor'], G['bad'], G['meta'] = load()
def judge(id):
    S = G['S']; es, factor, bad, meta = (G[k] for k in ('es', 'factor', 'bad', 'meta')); end = int(es.t[-1])
    if id not in S: return dict(verdict='no', why='Its rules are not in the robustness engine yet, so it cannot be run again.')
    try: on = on_es(S, id, es, factor, 1.0)
    except Both: return dict(verdict='no', why='Its rules also read the other market or Nasdaq option data, so the S&P cannot take NQ\'s place.')
    nq = numbers(trades(S, id, E.M['m'], 1), bad, end); es_own = numbers(on, bad, end); points = any(p.unit == 'points' for i in (S[id].parts or (id,)) for p in S[i].params)
    return dict(verdict=verdict(es_own[0], nq[0]), nq=nq, es=es_own, scaled=numbers(on_es(S, id, es, factor, meta['ratio']), bad, end) if points else None)
def one(id):
    try:
        r = judge(id); row = dict(id=id, verdict=r['verdict'], nq=r['nq'][0]['pf'] if 'nq' in r else None, es=r['es'][0]['pf'] if 'es' in r else None, n=r['es'][0]['n'] if 'es' in r else None,
            scaled=r['scaled'][0]['pf'] if r.get('scaled') else None)
        E.write(OUT / f'{id}.json', dict(print=stamp_of(id, G['S']), id=id, row=row, stretches=[s for s, _ in STRETCHES], since=FROM, **G['meta'], **r)); return id, None
    except Exception: return id, traceback.format_exc()[-1500:]

def main():
    a = argparse.ArgumentParser(); a.add_argument('--only', default=''); a.add_argument('--workers', type=int, default=3); a = a.parse_args()
    if not SOURCE.exists(): print('no S&P prices'); return
    B.checked(B.prices()); build(); S = C.strats(); ids = [i for i in E.catalog() if not a.only or i in a.only.split(',')]
    E.run(OUT, ids, lambda i: not E.done(OUT / f'{i}.json', stamp_of(i, S)), one, start, a.workers)
if __name__ == '__main__': main()
