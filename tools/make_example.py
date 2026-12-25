"""Makes the example data: made-up prices, and the trade logs of the three placeholder strategies on them. Nothing in here is real, and the results mean nothing.
The prices get slow trends on purpose, so that the placeholders make money and every page has something to show.
Usage: python tools/make_example.py            prices and logs
       python tools/make_example.py --prices   only the prices (the logs are in the repository already)
It never overwrites prices you imported yourself."""
import json, pathlib, re, sys
import numpy as np, pandas as pd
ROOT = pathlib.Path(__file__).resolve().parents[1]; sys.path[:0] = [str(ROOT / 'robust'), str(ROOT / 'robust/rules'), str(ROOT / 'dashboard')]
FROM, LAST = '2018-01-02', json.loads((ROOT / 'years.json').read_text('utf8'))['last']; FILE = ROOT / 'data/prices.parquet'; MADE = ROOT / 'data/made-up'; NAMES = {'placeholder-a': 'Hypothetical A', 'placeholder-b': 'Hypothetical B', 'placeholder-c': 'Hypothetical C'}
NOTE = 'Made up: a placeholder that is only here to show how the pages look. No real strategy, no real trades, no real prices.'

def prices():
    from features import NYSE
    rng = np.random.default_rng(2018); off = NYSE().holidays(FROM, LAST); days = pd.bdate_range(FROM, LAST).difference(off); n = len(days); M = 1380; at = np.arange(M)
    # How lively each minute is: quiet at night, a peak at 09:30 (minute 930 after 18:00), another before 16:00.
    shape = .35 + .25 * np.exp(-((at - 540) / 90.) ** 2) + 1.5 * np.exp(-np.maximum(at - 930, 0) / 45.) * (at >= 930) + .75 * ((at >= 930) & (at < 1320)) + .7 * np.exp(-((at - 1310) / 25.) ** 2); shape /= np.sqrt((shape ** 2).mean() * M)
    v = np.empty(n); x = 0.
    for i in range(n): x = .97 * x + rng.normal(0, .13); v[i] = .0105 * np.exp(x)
    trend = np.empty(n * M); z = 0.; e = rng.normal(0, 1, n * M); a = np.exp(-1 / 700.)
    for i in range(n * M): z = a * z + (1 - a * a) ** .5 * e[i]; trend[i] = z
    vol = (v[:, None] * shape).ravel(); step = vol * (rng.standard_t(5, n * M) / 1.29 + .028 * trend) + .10 / 252 / M; close = 6500 * np.exp(np.cumsum(step)); open_ = np.r_[6500., close[:-1]]
    con = pd.Series(days).dt.to_period('Q'); q = (con != con.shift()).cumsum().to_numpy() - 1; lift = np.repeat(1.008 ** q, M); close, open_ = close * lift, open_ * lift      # a new contract stands a little higher, as in the real market
    hi, lo = np.maximum(open_, close) * (1 + vol * np.abs(rng.normal(0, .5, n * M))), np.minimum(open_, close) * (1 - vol * np.abs(rng.normal(0, .5, n * M))); r = lambda y: np.round(y * 4) / 4
    o, c = r(open_), r(close); ts = (np.repeat((days - pd.Timedelta(hours=6)).to_numpy(), M) + np.tile(at, n).astype('timedelta64[m]')); code = np.repeat([f"{'HMUZ'[p.quarter - 1]}{p.year % 100}" for p in con], M)
    d = pd.DataFrame(dict(ts_et=pd.DatetimeIndex(ts).tz_localize('America/New_York', ambiguous=True, nonexistent='shift_forward'), tday=np.repeat(days.to_numpy(), M).astype('datetime64[ms]'), contract=pd.Categorical(code), open=o, high=np.maximum(r(hi), np.maximum(o, c)), low=np.minimum(r(lo), np.minimum(o, c)), close=c, volume=np.maximum(1, rng.poisson(np.tile(shape / shape.mean() * 300, n))).astype('int64'), real=True))
    FILE.parent.mkdir(exist_ok=True); d.to_parquet(FILE); MADE.write_text(NOTE, 'utf8'); from import_prices import market; market(d, 'Made-up prices'); print(f'{len(d):,} made-up minutes, {FROM} to {LAST}')

js = lambda v: re.sub(r'(?<=[{,])"([A-Za-z]\w*)":', r'\1:', json.dumps(v, separators=(',', ':'), ensure_ascii=False))     # keys without quotes, as the readers look for stops:true
def logs():
    import base as B, example as X
    m = B.checked(B.prices()); clock = lambda k: f'{int(k) % 1440 // 60:02d}:{int(k) % 60:02d}'; day = lambda k: str(np.datetime64(int(k), 'm'))[:10]; S = ROOT / 'design/strategies'; y1 = LAST[:4]; name = lambda a: f'{a}–{pd.Timestamp(LAST):%b %Y}'
    sizes = [1, 2, 3, 4, 6, 8]; periods = [dict(id='O', **{'from': '2023-01-01'}, to=LAST, name=name(2023), sizes=sizes), dict(id='B', **{'from': '2020-01-01'}, to='2022-12-31', name='2020–2022', sizes=sizes), dict(id='A', **{'from': FROM}, to='2019-12-31', name='2018–2019', sizes=sizes), dict(id='T', **{'from': FROM}, to=LAST, combo=True, name=name(2018) + ', all years', sizes=sizes)]
    for st in X.STRATS:
        path = np.empty((4_000_000 // 8, 3)); R, w = X.table(m, st.own(), 1, 0, path); path = path[:w]; rows = []; stops = {}; a = np.searchsorted(m.t, R[:, 0]); b = np.searchsorted(m.t, R[:, 1])
        for i, (e, x, s, pts, ep, xp, why, tp) in enumerate(R):
            h, l = (m.h[a[i]:b[i]].max(), m.l[a[i]:b[i]].min()) if b[i] > a[i] else (ep, ep); up, dn = (h - ep, l - ep) if s > 0 else (ep - l, ep - h); move = (xp - ep) * s
            rows.append([i + 1, day(e), int(s), clock(e), ep, clock(x), xp, ('time', 'stop', 'target')[int(why)], round(pts - B.FEE, 4), round(min(dn, move, 0), 2), round(max(up, move, 0), 2)] + ([tp] if tp == tp else []))
        for k, g in pd.DataFrame(path, columns=['k', 'n', 's']).groupby('k'): v = g.s.tolist(); stops[int(k) + 1] = v if len(set(v)) > 1 else v[:1]
        cols = ['n', 'd', 's', 'et', 'ep', 'xt', 'xp', 'why', 'p', 'mae', 'mfe'] + ['tp'] * ('target' in st.own()); D = S / st.id; D.mkdir(parents=True, exist_ok=True); one = lambda v: json.dumps(v, separators=(',', ':'), ensure_ascii=False)
        info = dict(id=st.id, name=NAMES[st.id], example=True, inst=dict(code='NQ', micro='MNQ', point=20, tick=.25, market='nq'), cost=dict(fee=3.78, ticks=1, included=True, limit='target'), periods=periods, start='O', size='3', end=LAST, stops=True, notes=[['Hypothetical', NOTE], ['Rules', 'robust/rules/example.py: one trade a day in the direction of a moving average. They have no value']])
        (D / 'info.js').write_text(f'// {NOTE}\n// Made by tools/make_example.py. What each field means is in CLAUDE.md.\nvar INFO={js(info)};\n', 'utf8'); (D / 'trades.js').write_text(f'// {NOTE}\nvar LOG={{cols:{one(cols)},rows:[{",".join(map(one, rows))}]}};\n', 'utf8'); (D / 'stops.js').write_text(f'// {NOTE}\nvar STOPS={one(stops)};\n', 'utf8')
        p = np.array([r[8] for r in rows]); print(f'{st.id}: {len(p)} trades, profit factor {p[p > 0].sum() / -p[p < 0].sum():.2f}', {y: round(p[[r[1][:4] == y for r in rows]].sum() * 2) for y in sorted({r[1][:4] for r in rows})})
    (S / 'list.js').write_text(f'''// Every strategy in the menu: folder name, shown name. The first one opens by default. Groups in the menu; a strategy without one is shown under Other.\nvar GROUPS=[["Hypothetical placeholders",{one(list(NAMES))}]];\n// Strategies whose log breaks a prop rule (design/check_props.js).\nvar NOPROP=[];\nvar STRATS={one([list(x) for x in NAMES.items()])};\n''', 'utf8')
if __name__ == '__main__':
    sys.path.insert(0, str(ROOT / 'tools'))
    if FILE.exists() and not MADE.exists(): sys.exit('data/prices.parquet holds your own prices, so nothing was changed.')
    if not FILE.exists() or '--new' in sys.argv: prices()
    if '--prices' not in sys.argv: logs()
