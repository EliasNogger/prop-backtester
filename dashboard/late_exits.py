"""What the Stress test page needs from the minute prices: cache/late/<strategy>.json.
hand: trade number -> for 1 to 5 minutes late [move, worst, best] in points, measured from the exit price of the log, in the trade's direction.
      move: price at the open of that minute. worst, best: the furthest it went before. Only exits a person has to do: not a resting stop or target.
      A stop that is only checked every few minutes (stopEvery in info.js) is done by hand too. null: no price for that exit.
near: trade number -> [entry, exit] within 5 minutes of a big release (the kinds of news-rules.js).
Usage: python dashboard/late_exits.py"""
import json, os, pathlib, re
import numpy as np, pyarrow.parquet as pq, pyarrow.compute as pc
import news

HERE = pathlib.Path(__file__).resolve().parent; CACHE = HERE / 'cache'; OUT = CACHE / 'late'; DESIGN = HERE.parent / 'design'
MOST, NEAR, BIG = 5, 5, {'cpi', 'ppi', 'jobs', 'fomc', 'presser'}
RESTING = re.compile(r'stop|target|limit|break.?even', re.I)

def catalog(): return json.loads((CACHE / 'catalog.json').read_text('utf8'))['strategies']
def stale():
    new = max(f.stat().st_mtime for f in (pathlib.Path(__file__), news.PRICES, news.EVENTS, CACHE / 'catalog.json') if f.exists())
    return any(not (OUT / f"{s['id']}.json").exists() or (OUT / f"{s['id']}.json").stat().st_mtime < new for s in catalog())

def build():
    T = pq.read_table(news.PRICES, columns=['ts_et', 'open', 'high', 'low', 'close']); t = pc.local_timestamp(T['ts_et']).to_numpy().astype('datetime64[m]').astype(np.int64)
    j = np.argsort(t, kind='stable'); t = t[j]; o, h, l, c = (T[x].to_numpy()[j] for x in ('open', 'high', 'low', 'close'))
    E = json.loads(news.EVENTS.read_text('utf8'))['events'] if news.EVENTS.exists() else []
    ev = np.sort(np.array([np.datetime64(d, 'D').astype(int) * 1440 + int(m[:2]) * 60 + int(m[3:]) for d, m, k in E if k in BIG], np.int64))
    close = lambda a: len(ev) > 0 and bool(np.searchsorted(ev, a - NEAR) < np.searchsorted(ev, a + NEAR, 'right'))
    OUT.mkdir(parents=True, exist_ok=True); seen = dict(trades=0, hand=0, unpriced=0)
    for s in catalog():
        g = json.loads((CACHE / f"{s['id']}.json").read_text('utf8')); C = {k: n for n, k in enumerate(g['cols'])}; R = g['rows']
        info = DESIGN / 'strategies' / s['id'] / 'info.js'; checked = info.exists() and bool(re.search(r'\bstopEvery\s*:\s*[1-9]', info.read_text('utf8')))
        res = dict(checked=checked, near={}, hand={})
        if s['inst']['code'] not in ('NQ', 'MNQ'): res = dict(missing=f"there are no {s['inst']['code']} prices")
        else:
            timed = [r for r in R if r[C['xt']]]
            a = news.minutes([r[C['d']] for r in timed], [r[C['et']] for r in timed]); b = news.minutes([r[C['xd']] for r in timed], [r[C['xt']] for r in timed])
            for r, x, y in zip(timed, a, b):
                n = r[C['n']]; seen['trades'] += 1; flags = [int(close(x)), int(close(y))]
                if any(flags): res['near'][n] = flags
                why = r[C['why']] or ''
                if not why or (RESTING.search(why) and not (checked and 'stop' in why.lower())) or why == s['cost']['limit']: continue
                p = int(np.searchsorted(t, y)); seen['hand'] += 1
                if p >= len(t) or p == 0 or (t[p] != y and y - t[p - 1] > 5): res['hand'][n] = None; seen['unpriced'] += 1; continue
                # The exit price of the log against the file: around a contract switch the log can use another contract, shifted by the difference.
                xp, side = r[C['xp']], r[C['s']]
                here = any(l[i] - 5 <= xp <= h[i] + 5 for i in (p - 1, p) if abs(int(t[i]) - int(y)) <= 1)
                ref = xp if here else o[p] if t[p] == y else c[p - 1]
                out = []; lo = hi = 0.
                for k in range(1, MOST + 1):
                    q = int(np.searchsorted(t, y + k)); move = side * ((o[q] if q < len(t) and t[q] == y + k else c[q - 1]) - ref)
                    for i in range(p, q):
                        u, v = side * (h[i] - ref), side * (l[i] - ref); hi = max(hi, u, v); lo = min(lo, u, v)
                    out.append([round(float(v), 2) for v in (move, min(lo, move), max(hi, move))])
                res['hand'][n] = out
        f = OUT / f"{s['id']}.json"; f.with_suffix('.tmp').write_text(json.dumps(res, separators=(',', ':')), 'utf8'); os.replace(f.with_suffix('.tmp'), f)
    return seen

def refresh():
    if stale(): build()
if __name__ == '__main__': print(build())
