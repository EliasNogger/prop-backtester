"""When to stop using a strategy, fixed before its forward results are in. Writes stop_rules.json once: a strategy that is in there is never worked out again.
Same method as the range on the Forward test page (design/build_compare.js): years of 252 trading days put together from blocks of 10 real days in a row, January 2023 to the last day in years.json, 1 MNQ after costs.
Usage: python dashboard/stop_rules.py"""
import json, pathlib, re, time
import numpy as np
HERE = pathlib.Path(__file__).resolve().parent; CACHE = HERE / 'cache'; OUT = HERE / 'stop_rules.json'; FROM, TO = '2023-01-01', json.loads((HERE.parent / 'years.json').read_text('utf8'))['last']; YEAR, BLOCK, N = 252, 10, 5000
STOP, WATCH = .95, .80
def years(u, seed):
    """Drop from the highest result so far on every day, longest stretch without a new high, per made-up year."""
    r = np.random.default_rng(seed); at = r.integers(0, len(u), (N, -(-YEAR // BLOCK))); i = ((at[:, :, None] + np.arange(BLOCK)) % len(u)).reshape(N, -1)[:, :YEAR]; c = np.cumsum(u[i], 1); top = np.maximum(np.maximum.accumulate(c, 1), 0)
    since = np.zeros(N, int); long = np.zeros(N, int)
    for k in range(YEAR): since = np.where(c[:, k] >= top[:, k] - 1e-9, 0, since + 1); long = np.maximum(long, since)
    return top - c, long
def rule(rows, days):
    ix = {d: k for k, d in enumerate(days)}; u = np.zeros(len(days)); n = 0
    for d, p in rows:
        while d not in ix and d <= TO: d = str(np.datetime64(d) + np.timedelta64(1, 'D'))      # a trade on a day without a session counts for the next one
        if d in ix: u[ix[d]] += p * 2; n += 1
    if n < 30: return dict(trades=n)
    drop, long = years(u, 5); worst = drop.max(1); stop, watch = (float(np.ceil(np.quantile(worst, q))) for q in (STOP, WATCH)); gone = years(u - u.sum() / len(u), 6)[0]; hit = gone >= stop
    return dict(trades=n, stop=stop, watch=watch, usual=round(float(np.median(worst))), quiet=int(np.quantile(long, STOP)), real=round(float((np.maximum(np.maximum.accumulate(np.cumsum(u)), 0) - np.cumsum(u)).max())), alarm=round(float((worst >= stop).mean()), 3), caught=round(float(hit.any(1).mean()), 3))
def build():
    old = json.loads(OUT.read_text('utf8')) if OUT.exists() else dict(method=dict(start=FROM, end=TO, year=YEAR, block=BLOCK, years=N, stop=STOP, watch=WATCH), rules={}); ids = [s['id'] for s in json.loads((CACHE / 'catalog.json').read_text('utf8'))['strategies']]; new = [i for i in ids if i not in old['rules']]
    if not new: return 0
    src = (HERE.parent / 'design/markets/nq.js').read_text('utf8'); body = src[src.index('MARKET'):]; days = sorted({d for d in re.findall(r'\["(\d{4}-\d\d-\d\d)"', body) if FROM <= d <= TO})
    for i in new:
        g = json.loads((CACHE / f'{i}.json').read_text('utf8')); d, p = g['cols'].index('d'), g['cols'].index('p'); rows = [(r[d], r[p]) for r in g['rows'] if FROM <= r[d] <= TO]; old['rules'][i] = dict(made=time.strftime('%Y-%m-%d'), **rule(rows, days))
    t = OUT.with_suffix('.tmp'); t.write_text(json.dumps(old, indent=1), 'utf8'); t.replace(OUT); return len(new)
if __name__ == '__main__': print(build(), 'new')
