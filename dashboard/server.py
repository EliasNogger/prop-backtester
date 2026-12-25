"""The dashboard. Local only, places no trades.
Usage: python dashboard/server.py      then open http://127.0.0.1:8140"""
import json, os, re, pathlib, signal, subprocess, sys, threading, time, uuid, datetime
import desk, measure
import server_bridge as bridge, stop_rules, opposite, tags, late_exits
from typing import Literal
import numpy as np, pandas as pd, polars as pl, plotly, uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, HTMLResponse, FileResponse, Response
from fastapi.middleware.gzip import GZipMiddleware
from jquantstats import Data
from jquantstats._stats import _drawdown as dd_, _basic_core as core_
from jquantstats._stats._basic import _BasicStatsMixin, columnwise_stat

HERE = desk.HERE; WEB = HERE / 'web' / 'dist'; PORT = int(os.environ.get('PORT', 8140)); RUNS = HERE / 'runs.json'; lock = threading.Lock()
desk.refresh(); desk.closes = bridge.closes(json.loads((desk.CACHE / 'days.json').read_text('utf8')))
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None); app.add_middleware(GZipMiddleware, minimum_size=2000, compresslevel=1)

@app.middleware('http')
async def local(request: Request, go):
    if request.headers.get('host', '').split(':')[0] not in ('127.0.0.1', 'localhost') or request.headers.get('sec-fetch-site', 'none') not in ('none', 'same-origin'): return JSONResponse(dict(detail='local only'), 403)
    r = await go(request); r.headers.setdefault('cache-control', 'no-store'); return r
@app.exception_handler(ValueError)
async def plain(_, e): return JSONResponse(dict(detail=str(e)), 422)
@app.exception_handler(Exception)
async def broken(_, e): return JSONResponse(dict(detail=f'the local server had a problem: {type(e).__name__}: {e}'), 500)

memo = {}
def once(kind, f, q):
    k = kind + json.dumps(q, sort_keys=True)
    if k not in memo:
        if len(memo) > 60: memo.pop(next(iter(memo)))
        memo[k] = json.dumps(f(q), separators=(',', ':')).encode()
    return Response(memo[k], media_type='application/json')
@app.get('/api/catalog')
def catalog(): return desk.catalog()
@app.get('/api/trades')
def trades(s: str): desk.trades(s); return FileResponse(desk.CACHE / f'{s}.json', media_type='application/json')
@app.get('/api/pf')
def factors(): return desk.factors()
def made(name):
    f = desk.CACHE / f'{name}.json'
    return FileResponse(f, media_type='application/json') if f.exists() else JSONResponse(dict(detail=f'{name} has not been made yet'), 404)
@app.get('/api/news')
def news(s: str): desk.trades(s); return made(f'news/{s}') if desk.news.EVENTS.exists() else {}
@app.get('/api/ways')
def ways_(s: str): desk.trades(s); return made(f'ways/{s}')
@app.get('/api/late')
def late(s: str): desk.trades(s); return made(f'late/{s}')
@app.get('/api/features')
def features(): return made('features')
@app.get('/api/tags')
def tags_(s: str): desk.trades(s); return made(f'tags/{s}')
@app.get('/api/levels')
def levels(a: str, z: str):
    """Previous day, overnight range and VWAP for the chart, at most 45 trading days."""
    return tags.between(a, z) if (desk.CACHE / 'tags/levels.npz').exists() else JSONResponse(dict(detail='the levels are still being made'), 404)
def renew():
    if desk.READY or not tags.PRICES.exists(): return
    try:
        with desk.alone('readings'): print('readings:', tags.refresh(), flush=True)
    except Exception as e: print('readings not renewed:', repr(e), flush=True)
def renew_late():
    if desk.READY or not tags.PRICES.exists(): return
    try:
        with desk.alone('late'): late_exits.refresh()
    except Exception as e: print('late exits not made:', repr(e), flush=True)
@app.get('/api/today')
def today():
    """Readings for the first day without saved prices, and every strategy's results per day. A visit also renews them, at most every 3 hours."""
    if time.time() - tags.asked > 3 * 3600 and not tags.lock.locked(): threading.Thread(target=renew, daemon=True).start()
    f = desk.CACHE / 'features.json'; d = desk.CACHE / 'tags/days.json'
    if not f.exists() or not d.exists(): return JSONResponse(dict(detail='the readings are still being made'), 404)
    return dict(next=json.loads(f.read_text('utf8'))['next'], days=json.loads(d.read_text('utf8')))
@app.post('/api/backtest')
def backtest(q: dict): return once('bt', desk.backtest, q)
@app.post('/api/monte-carlo')
def montecarlo(q: dict): return once('mc', desk.montecarlo, q)
@app.post('/api/luck')
def luck(q: dict): return once('luck', desk.luck, q)

# ---- robustness checks: made in the background by ../robust/checks_run.py, which only redoes what has changed ----
ROBUST = HERE.parent / 'robust'; RESULTS = ROBUST / 'results'; runner = None
def robust_start():
    global runner
    if desk.READY or not tags.PRICES.exists() or runner and runner.poll() is None: return
    log = open(ROBUST / 'run.log', 'w', encoding='utf8'); own = dict(creationflags=subprocess.CREATE_NO_WINDOW | subprocess.BELOW_NORMAL_PRIORITY_CLASS) if os.name == 'nt' else dict(start_new_session=True)
    runner = subprocess.Popen([sys.executable, '-X', 'utf8', str(ROBUST / 'run_all.py')], cwd=ROBUST, stdout=log, stderr=log, **own)
def robust_status():
    f = RESULTS / 'status.json'; s = json.loads(f.read_text('utf8')) if f.exists() else dict(state='none'); live = runner is not None and runner.poll() is None
    return s | dict(state='running' if live and s['state'] != 'done' else 'stopped' if s['state'] == 'running' else s['state'], errors=len(s.get('errors') or {}))
@app.get('/api/robust')
def robust(): f = RESULTS / 'board.json'; return dict(status=robust_status(), board=json.loads(f.read_text('utf8')) if f.exists() else None)
@app.post('/api/robust/{what}')
def robust_switch(what: str):
    if what == 'start': robust_start()
    elif what == 'stop' and runner and runner.poll() is None:
        if os.name == 'nt': subprocess.run(['taskkill', '/T', '/F', '/PID', str(runner.pid)], capture_output=True)
        else: os.killpg(runner.pid, signal.SIGTERM)
    return robust_status()
@app.get('/api/extra/{what}')
def extra(what: Literal['entries', 'other', 'ahead']):
    """Random entries, the S&P test and the look-ahead test (../robust/entries_run.py, other_market.py, look_ahead.py): how far they are, and one line per strategy."""
    F = RESULTS / what; got = {f.stem: json.loads(f.read_text('utf8')) for f in F.glob('*.json')} if F.exists() else {}; s = got.pop('status', None)
    live = runner is not None and runner.poll() is None
    return dict(state=None if s is None else 'stopped' if s['state'] == 'running' and not live else s['state'], done=s and s['done'], total=s and s['total'], errors=len(s['errors']) if s else 0, rows=[v['row'] for v in got.values()])
@app.get('/api/extra/{what}/{s}')
def extra_one(what: Literal['entries', 'other', 'ahead'], s: str):
    desk.trades(s); f = RESULTS / what / f'{s}.json'
    return FileResponse(f, media_type='application/json') if f.exists() else JSONResponse(dict(detail='this strategy has not been worked out yet'), 404)
@app.get('/api/versions/{s}')
def versions(s: str, dips: int = 0):
    """Trades of slightly different versions and late entries, for the pass chance as a range (../robust/versions_run.py)."""
    desk.trades(s); f = ROBUST / 'cache/versions' / f"{s}.{'dips' if dips else 'json'}"; z = f.with_name(f.name + '.gz')
    if z.exists() and not f.exists(): return FileResponse(z, media_type='application/json', headers={'content-encoding': 'gzip'})
    return FileResponse(f, media_type='application/json') if f.exists() else JSONResponse(dict(detail='the versions of this strategy have not been made yet'), 404)
@app.get('/api/stop-rules')
def stops(): stop_rules.build(); return json.loads(stop_rules.OUT.read_text('utf8'))
@app.get('/api/opposite')
def opposite_(first: str, last: str): return opposite.days(desk.CACHE, first, last)
@app.get('/api/accounts')
def accounts(): return FileResponse(HERE / 'plans/accounts.json', media_type='application/json')
@app.get('/api/robust/{s}')
def robust_one(s: str):
    desk.trades(s); f = RESULTS / f'{s}.json'
    return FileResponse(f, media_type='application/json') if f.exists() else JSONResponse(dict(detail='this strategy has not been checked yet'), 404)

# ---- jquantstats ----
# The library rounds the time in the market up to a full percent (27.1% became 28%). Every other page shows the exact share, so the report does too.
def exposure(self, series): return float((series != 0).sum()) / self.all.height
_BasicStatsMixin.exposure = columnwise_stat(exposure)
# A loss from the very first day is a drop below the starting money. The library's biggest drop left that part out.
dd_._DrawdownMixin.max_drawdown_single_series = staticmethod(lambda s: -float(core_._BasicCoreMixin._drawdown_with_baseline(s).max() or 0))
def data(q):
    d, r, b, *_ = desk.daily(q); d = pl.Series(list(d.date), dtype=pl.Date); return Data.from_returns(returns=pl.DataFrame({'Date': d, 'Strategy': r}), benchmark=pl.DataFrame({'Date': d, 'NQ': b}))
def quant(q):
    """Every figure jquantstats works out, its drawdown table and its regression against NQ."""
    D = data(q); M = D.reports.metrics(mode='full'); S = D.stats; one = lambda f: measure.plain(f)
    dd = {k: v.sort('max_drawdown').head(10).to_dicts() for k, v in S.drawdown_details().items()}; g = S.greeks()
    return one(dict(metrics=M.to_dicts(), drawdowns=[{k: (str(v) if isinstance(v, (datetime.date, datetime.datetime)) else v) for k, v in r.items()} for r in dd['Strategy']], greeks=g))
@app.post('/api/quant')
def quant_(q: dict): return once('qs', quant, q)
SKIN = (HERE / 'report.css')
@app.get('/report')
def report(request: Request):
    q = dict(request.query_params); D = data(q); m = desk.meta()[q['s']]; p = desk.period(q['s'], q.get('per'))
    h = D.reports.full(title=f"{m['name']}, {p['name']}"); h = re.sub(r'<script[^>]*src="https://cdn\.plot\.ly[^>]*>', '<script charset="utf-8" src="/plotly.js">', h)
    return HTMLResponse(h.replace('</style>', SKIN.read_text('utf8') + '</style>', 1))
@app.get('/plotly.js')
def plotlyjs(): return FileResponse(pathlib.Path(plotly.__file__).parent / 'package_data' / 'plotly.min.js', media_type='text/javascript')

# ---- saved runs, on this computer only ----
def runs(): return json.loads(RUNS.read_text('utf8')) if RUNS.exists() else []
def keep(v): t = RUNS.with_suffix('.tmp'); t.write_text(json.dumps(v), 'utf8'); t.replace(RUNS)
@app.get('/api/runs')
def list_runs(): return runs()
@app.post('/api/runs')
def add_run(q: dict):
    with lock: r = dict(id=uuid.uuid4().hex[:12], at=time.strftime('%Y-%m-%dT%H:%M:%S'), name=str(q.get('name') or '')[:120], settings=q.get('settings') or {}, results=q.get('results') or {}); keep([r, *runs()][:500]); return r
@app.delete('/api/runs/{i}')
def drop_run(i: str):
    with lock: keep([r for r in runs() if r['id'] != i]); return dict(ok=True)

# ---- your own accounts, typed in by hand, on this computer only ----
MINE = HERE / 'my_accounts.json'
@app.get('/api/my-accounts')
def my_accounts(): return json.loads(MINE.read_text('utf8')) if MINE.exists() else []
@app.put('/api/my-accounts')
def keep_accounts(q: list[dict]):
    with lock:
        t = MINE.with_suffix('.tmp'); t.write_text(json.dumps(q[:5000]), 'utf8')
        if MINE.exists(): MINE.replace(MINE.with_suffix('.bak'))
        t.replace(MINE); return q[:5000]

# ---- prices, the chart and the calculation page ----
@app.get('/api/tv/bars')
def bars(request: Request): return bridge.tv({k: [v] for k, v in request.query_params.items()})
@app.get('/api/chart-trades')
def chart_trades(s: str): return bridge.chart_trades(s)
@app.get('/tv/{p:path}')
def tv(p: str): return Response(*bridge.file('/tv/' + p))
@app.get('/old/{p:path}')
def old(p: str): return Response(*bridge.file('/old/' + p))
@app.get('/{p:path}')
def web(p: str):
    if p.startswith('api/'): return JSONResponse(dict(detail='not found'), 404)
    f = (WEB / p).resolve(); return FileResponse(f if f.is_relative_to(WEB) and f.is_file() else WEB / 'index.html')
if __name__ == '__main__':
    if not os.environ.get('NO_ROBUST'): robust_start()
    threading.Thread(target=renew, daemon=True).start()
    threading.Thread(target=renew_late, daemon=True).start()
    uvicorn.run(app, host='127.0.0.1', port=PORT, log_level='warning')
