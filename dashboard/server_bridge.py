"""Prices, trades for the chart, and files. Prices come from data/prices.parquet (tools/import_prices.py), trades from design/strategies."""
import json, mimetypes, pathlib, re, threading
import numpy as np, pandas as pd

HERE = pathlib.Path(__file__).resolve().parent; ROOT = HERE.parent; STR = ROOT / 'design' / 'strategies'; PRICES = ROOT / 'data' / 'prices.parquet'; NY = 'America/New_York'; MADE_UP = (ROOT / 'data/made-up').exists()
LIB = ROOT / 'charting_library'; LITE = HERE / 'web/node_modules/lightweight-charts/dist/lightweight-charts.standalone.production.js'; LITE_COPY = ROOT / 'chart/lightweight-charts.js'
iso = lambda sec: [x + 'Z' for x in np.datetime_as_string(np.asarray(sec, 'int64').astype('datetime64[s]'), unit='s')]
def js(text, name):
    i = text.index(f'var {name}=') + len(name) + 5; return json.JSONDecoder().raw_decode(re.sub(r'^\{cols:(\[[^\]]*\]),\s*rows:', r'{"cols":\1,"rows":', text[i:]))[0]

# ---- trades for the chart ----
def secs(d, t): return pd.to_datetime(d + ' ' + t).dt.tz_localize(NY, ambiguous=False, nonexistent='shift_forward').dt.tz_convert('UTC').dt.tz_localize(None).to_numpy('datetime64[s]').astype('int64')
REASON = {'target': 'take_profit', 'trailing exit': 'trailing_stop', 'time exit': 'session_end', 'time': 'session_end', 'session close': 'session_end'}
kept = {}
def chart_trades(s):
    if not re.fullmatch(r'[\w-]+', s) or not (STR / s / 'trades.js').exists(): raise ValueError('unknown strategy')
    f = STR / s / 'trades.js'; g = STR / s / 'stops.js'
    if s not in kept or kept[s][0] != f.stat().st_mtime:
        q = js(f.read_text('utf8'), 'LOG'); L = pd.DataFrame(q['rows'], columns=q['cols']); stops = js(g.read_text('utf8'), 'STOPS') if g.exists() else {}
        L['xd'] = L.xd.fillna(L.d) if 'xd' in L else L.d; a, b = iso(secs(L.d, L.et)), iso(secs(L.xd, L.xt)); val = lambda k, i: float(L[k][i]) if k in L and pd.notna(L[k][i]) else None; out = []
        for i in range(len(L)):
            v = stops.get(str(L.n[i])) or ([val('sl', i)] if val('sl', i) is not None else []); path = [[k, x] for k, x in enumerate(v) if x is not None and (k == 0 or x != v[k - 1])] or None; w = L.why[i] if 'why' in L else ''
            why = ('trailing_stop' if path and len(path) > 1 else 'stop_loss') if w == 'stop' else REASON.get(w, 'exit_signal')
            out.append(dict(n=int(L.n[i]), entry_ts=a[i], exit_ts=b[i], entry_price=float(L.ep[i]), exit_price=float(L.xp[i]), direction='long' if L.s[i] > 0 else 'short', exit_reason=why, stops=path, target=val('tp', i), cx=val('cx', i) or 0., est=bool(val('est', i) or 0)))
        kept[s] = f.stat().st_mtime, sorted(out, key=lambda t: (t['exit_ts'], t['n']))
    return kept[s][1]

# ---- prices ----
_t = _local = np.zeros(0, 'int64'); _p = {k: np.zeros(0) for k in ('open', 'high', 'low', 'close', 'volume')}
if PRICES.exists():
    print('reading prices...', flush=True); b = pd.read_parquet(PRICES, columns=['ts_et', *_p]); _t = b.ts_et.dt.tz_convert('UTC').dt.tz_localize(None).to_numpy('datetime64[s]').astype('int64'); _o = np.argsort(_t, kind='stable'); _t = _t[_o]
    _p = {k: b[k].to_numpy(float)[_o] for k in _p}; _local = b.ts_et.dt.tz_localize(None).to_numpy('datetime64[s]').astype('int64')[_o]; del b, _o
def group(key, stamp):
    i = np.r_[0, np.flatnonzero(np.diff(key)) + 1]; e = np.r_[i[1:], len(key)] - 1; return dict(t=stamp[i], o=_p['open'][i], h=np.maximum.reduceat(_p['high'], i), l=np.minimum.reduceat(_p['low'], i), c=_p['close'][e], v=np.add.reduceat(_p['volume'], i))
made = {}; lock = threading.Lock()
def tv(q):
    """Candles of any size, made from the 1-minute prices the first time they are asked for."""
    r, a, z, n = q['res'][0], int(q['from'][0]), int(q['to'][0]), int(q['count'][0])
    if not len(_t): return {k: [] for k in 'tohlcv'}
    with lock:
        if r not in made:
            if r == '1': made[r] = dict(t=_t, **{k[0]: v for k, v in _p.items()})
            elif r in ('1D', 'D'): d = (_local + 6 * 3600) // 86400; made[r] = group(d, d * 86400)
            elif r in ('5', '15', '30', '60', '240'): s = int(r) * 60; made[r] = group(_t // s, _t // s * s)
            else: raise ValueError('unknown candle size')
    x = made[r]; hi = np.searchsorted(x['t'], z); lo = max(0, min(np.searchsorted(x['t'], a), hi - n)); return {k: x[k][lo:hi].tolist() for k in 'tohlcv'} | dict(made=MADE_UP)
def closes(days):
    """The market's close per trading day (18:00 the evening before to 17:00). Without minute prices: the closes of the New York session in the market file."""
    if not len(_t): M = js((ROOT / 'design/markets/nq.js').read_text('utf8'), 'MARKET'); return pd.Series([float(r[2]) for r in M], pd.to_datetime([r[0] for r in M]).as_unit('ns'))
    d = (_local + 6 * 3600) // 86400; i = np.r_[np.flatnonzero(np.diff(d)), len(d) - 1]; s = pd.Series(_p['close'][i], pd.to_datetime(d[i], unit='D').as_unit('ns')); known = pd.to_datetime(days); return s[s.index.isin(known) | (s.index > known[-1]) & (s.index.weekday < 5)]

# ---- files ----
def file(p):
    """/tv/: the chart, with the TradingView library when you put your own copy in charting_library/, else with Lightweight Charts. /old/design/: the calculation page."""
    if p == '/tv/tv.html': base, f = ROOT / 'chart', ROOT / 'chart' / ('tradingview.html' if (LIB / 'charting_library.standalone.js').exists() else 'lite.html')
    elif p == '/tv/lightweight-charts.js': f = LITE if LITE.exists() else LITE_COPY; base = f.parent
    elif p.startswith('/tv/lib/'): base = LIB; f = base / p[8:]
    elif p.startswith('/old/design/'): base = ROOT / 'design'; f = base / p[12:]
    else: return b'not found', 404, {}, 'text/plain'
    f = f.resolve()
    if not f.is_relative_to(base.resolve()) or not f.is_file(): return b'not found', 404, {'cache-control': 'no-store'}, 'text/plain'
    kind = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html'}.get(f.suffix) or mimetypes.guess_type(f.name)[0] or 'application/octet-stream'; return f.read_bytes(), 200, {'cache-control': 'no-store'}, kind
