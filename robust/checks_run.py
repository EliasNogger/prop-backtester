"""Runs the robustness checks for every strategy and writes results/<id>.json for the dashboard. Started by the dashboard's server; safe to stop at any time, it goes on where it was.
Usage: checks_run.py [--workers 3] [--only id,id] [--runs 1000] [--report]      --report: only work out the results again from the finished runs"""
import sys, os, json, time, hashlib, argparse, importlib, itertools, traceback, threading, multiprocessing as mp
import numpy as np, pandas as pd, base as B
RES = B.H / 'results'; RAW = B.CACHE / 'runs'; STATUS = RES / 'status.json'; MODULES = sorted(f.stem for f in B.RULES.glob('*.py')); N = 1000; REACH = .5
_a, _z = int(B.YEARS['first'][:4]), int(B.REAL_END[:4]) + 1; _y = [_a + round((_z - _a) * k / 3) for k in range(4)]; THIRDS = [(f'{a} to {b - 1}', f'{a}-01-01', f'{b}-01-01') for a, b in zip(_y, _y[1:])]; CUTS = [int(pd.Timestamp(x[2]).timestamp() // 60) for x in THIRDS[:2]]
LATE = (0, 1, 2, 3, 5, 10, 15); SLIP = (0, 1, 2, 3, 4, 6); M0 = _a * 12 + int(B.YEARS['first'][5:7]) - 1; MONTHS = _z * 12 - M0      # to the end of the last year
sys.path.insert(0, str(B.RULES))
FILE = {}
def strats():
    out = {}
    for n in MODULES: new = {s.id: s for s in importlib.import_module(n).STRATS}; FILE.update(dict.fromkeys(new, n)); out |= new
    return out
def print_of(s, S):
    """Changes when the rules, their settings or the prices change."""
    mods = {FILE[i] for i in (s.id, *s.parts)}; h = hashlib.sha256()
    for n in sorted({'base'} | mods): h.update(((B.H if n == 'base' else B.RULES) / f'{n}.py').read_bytes().replace(b'\r', b''))
    h.update(repr([(p.key, p.value, p.span, p.step, p.lo, p.hi) for p in s.params]).encode()); h.update(str((B.CACHE / 'prices/done').stat().st_mtime).encode()); return h.hexdigest()[:16]

# ---- one run in numbers ----
def nine(T):
    """Won, lost (points, after costs) and trades, for the three stretches of years."""
    p = T.pts - B.FEE; k = np.searchsorted(CUTS, T.entry, 'right'); return np.r_[np.bincount(k, np.maximum(p, 0), 3), np.bincount(k, np.maximum(-p, 0), 3), np.bincount(k, minlength=3)].astype(np.float32)
_ym = None
def months(T, m):
    """Points, and percent of the price, per month."""
    global _ym
    if _ym is None: d = pd.DatetimeIndex(np.arange(0, 24000, dtype='datetime64[D]')); _ym = (d.year * 12 + d.month - 1 - M0).to_numpy()
    i = _ym[T.entry // B.DAY]; p = T.pts - B.FEE; c = m.c[np.minimum(np.searchsorted(m.t, T.entry), len(m.t) - 1)]; return np.r_[np.bincount(i, p, MONTHS), np.bincount(i, p / c * 100, MONTHS)].astype(np.float32)

# ---- workers ----
G = {}
def start(ids):
    B.calm()
    G['m'] = B.checked(B.prices()); G['P'] = B.shared_plan(G['m']); G['z'] = G['P']['size']; G['S'] = strats()
def every(m, ids, slip=1, delay=0):
    """Trades of many strategies on one set of prices. Combined ones are put together from their parts."""
    S = G['S']; got = {}; need = {p for i in ids for p in (S[i].parts or ())} | {i for i in ids if not S[i].parts}
    for i in need: got[i] = S[i].run(m, S[i].own(), slip, delay)
    for i in ids:
        if S[i].parts: got[i] = importlib.import_module(FILE[i]).combine_trades(i, got)
    return {i: got[i] for i in ids}
def work(job):
    kind, k, ids = job; m, S = G['m'], G['S']
    try:
        if kind == 'shuffle': return job, {i: nine(T) for i, T in every(B.shuffled(m, G['P'], 7000 + k), ids).items()}, None
        if kind == 'noise': return job, {i: nine(T) for i, T in every(B.noisy(m, G['z'], (k + .5) / N, 9000 + k), ids).items()}, None
        if kind == 'late': return job, {i: nine(T) for i, T in every(m, ids, *((1, LATE[k]) if k < len(LATE) else (SLIP[k - len(LATE)], 0))).items()}, None
        i = ids[0]; s = S[i]; out = []
        for p in k: T = s.run(m, dict(zip([q.key for q in s.params], p)), 1, 0); out.append(np.r_[nine(T), months(T, m)] if kind == 'settings' else nine(T))
        return job, np.array(out, np.float32), None
    except Exception: return job, None, traceback.format_exc()[-1500:]

# ---- settings to try ----
def draws(s, n):
    """n versions. The k-th may move every setting by up to (k + 0.5) / n of the whole reach, so small and large changes are tried equally often."""
    r = np.random.default_rng(11); reach = (np.arange(n) + .5) / n * REACH; return reach, np.array([[p.at(u) for p, u in zip(s.params, r.uniform(-x, x, len(s.params)))] for x in reach])
def sweep(s):
    own = [p.value for p in s.params]; out = []
    for j, p in enumerate(s.params):
        x = sorted({p.at(u) for u in np.linspace(-REACH, REACH, 11)} | {p.value}); out.append((j, x, [own[:j] + [v] + own[j + 1:] for v in x]))
    return out
def maps(s, sw):
    """The two settings that move the profit factor most, on a grid."""
    if len(s.params) < 2: return None
    e = sorted(((np.nanstd([factor(r) for r in rows]), j) for j, x, rows in sw), reverse=True); a, b = sorted(j for _, j in e[:2]); own = [p.value for p in s.params]; g = lambda j: sorted({s.params[j].at(u) for u in np.linspace(-REACH, REACH, 9)} | {s.params[j].value}); X, Y = g(a), g(b)
    return a, b, X, Y, [[x if q == a else y if q == b else v for q, v in enumerate(own)] for y in Y for x in X]
def factor(r, k=None):
    w, l = (r[0:3].sum(), r[3:6].sum()) if k is None else (r[k], r[3 + k]); return float(w / l) if l > 0 else float('nan')
def factors(R): 
    with np.errstate(all='ignore'): return np.where(R[:, 3:6].sum(1) > 0, R[:, :3].sum(1) / R[:, 3:6].sum(1), np.nan), np.where(R[:, 3:6] > 0, R[:, :3] / R[:, 3:6], np.nan)

# ---- the queue ----
def write(f, x): t = f.with_suffix('.tmp'); t.write_text(json.dumps(x, separators=(',', ':'), allow_nan=False), 'utf8'); os.replace(t, f)
def clean(x):
    if isinstance(x, dict): return {k: clean(v) for k, v in x.items()}
    if isinstance(x, (list, tuple, np.ndarray)): return [clean(v) for v in x]
    if isinstance(x, (float, np.floating)): return round(float(x), 4) if np.isfinite(x) else None
    return x.item() if isinstance(x, np.generic) else x
def alive(pid):
    if os.name != 'nt':
        try: os.kill(pid, 0); return True
        except OSError: return False
    import ctypes; h = ctypes.windll.kernel32.OpenProcess(0x1000, 0, pid); c = ctypes.c_ulong(); ok = h and ctypes.windll.kernel32.GetExitCodeProcess(h, ctypes.byref(c)) and c.value == 259; ctypes.windll.kernel32.CloseHandle(h) if h else 0; return bool(ok)
def main():
    a = argparse.ArgumentParser(); a.add_argument('--workers', type=int, default=3); a.add_argument('--only', default=''); a.add_argument('--runs', type=int, default=N); a.add_argument('--report', action='store_true'); a = a.parse_args(); RES.mkdir(exist_ok=True); RAW.mkdir(parents=True, exist_ok=True)
    lock = RAW / 'pid'
    if lock.exists() and alive(int(lock.read_text() or 0)): print('already running'); return
    lock.write_text(str(os.getpid())); m = B.checked(B.prices()); B.shared_plan(m); S = strats(); ids = [i for i in S if not a.only or i in a.only.split(',')]; todo, D, errors = [], {}, {}
    import checks_report as report
    for i in ids:
        f = RAW / f'{i}.npz'; fp = print_of(S[i], S); d = dict(np.load(f)) if f.exists() else {}
        if str(d.get('print')) != fp: d = dict(print=fp, shuffle=np.full((N, 9), np.nan, np.float32), noise=np.full((N, 9), np.nan, np.float32), late=np.full((len(LATE) + len(SLIP), 9), np.nan, np.float32))
        D[i] = d
    miss = lambda kind, k: [i for i in ids if np.isnan(D[i][kind][k, 0])]; same = lambda x: tuple(map(tuple, x))
    if not a.report:
        todo += [('late', k, q) for k in range(len(LATE) + len(SLIP)) if (q := miss('late', k))]
        for i in ids:
            if 'settings' not in D[i]:
                p = draws(S[i], N)[1]; D[i]['_s'] = {}
                todo += [('settings', same(p[x:x + 25]), [i]) for x in range(0, N, 25)] + [('sweep', same(r for _, _, q in sweep(S[i]) for r in q), [i])]
        for k in range(a.runs): todo += [(kind, k, q) for kind in ('shuffle', 'noise') if (q := miss(kind, k))]
        for i in ids:      # two settings together: started after the sweep, so a run that was stopped in between left it out
            if 'sweep' in D[i] and 'settings' in D[i] and 'grid' not in D[i]:
                n = 0; sw = []
                for j, x, _ in sweep(S[i]): sw.append((j, x, D[i]['sweep'][n:n + len(x)])); n += len(x)
                if g := maps(S[i], sw): D[i]['gridof'] = np.array([g[0], g[1]]); todo.append(('grid', same(g[4]), [i]))
    cost = lambda j: len(j[2]) * (2 if j[0] in ('shuffle', 'noise') else 1) if isinstance(j[1], int) else len(j[1]); total = sum(map(cost, todo)); done = 0; t0 = shown = saved = told = time.time()
    code = max((B.H / x).stat().st_mtime for x in ('checks_report.py', 'checks_run.py', 'base.py')); old = lambda i: not (RES / f'{i}.json').exists() or not (RAW / f'{i}.npz').exists() or (RES / f'{i}.json').stat().st_mtime < max(code, (RAW / f'{i}.npz').stat().st_mtime)
    dirty = {i for i in ids if a.report or old(i)}; fresh = set()      # finished ones are left as they are. fresh: results not on disk yet
    def save(i): np.savez(RAW / f'{i}.tmp.npz', **{k: v for k, v in D[i].items() if k[0] != '_'}); os.replace(RAW / f'{i}.tmp.npz', RAW / f'{i}.npz')
    def status(state): write(STATUS, dict(state=state, pid=os.getpid(), done=done, total=total, left=None if not done else round((time.time() - t0) / done * (total - done)), at=time.strftime('%Y-%m-%dT%H:%M:%S'), errors=errors, runs=N))
    def keep():
        for i in list(fresh): save(i); fresh.discard(i)
    def flush():
        keep()
        for i in list(dirty):
            if 'settings' in D[i] and 'sweep' in D[i]:      # the parts come back in any order
                try: write(RES / f'{i}.json', clean(report.make(S[i], D[i], m))); errors.pop(i, None)
                except Exception: errors[i] = traceback.format_exc()[-1500:]
            dirty.discard(i)
        report.log_only(set(S)); report.board()
    status('running')
    if todo:
        def feed(p):
            nonlocal done, shown, saved, told
            for job, r, err in p.imap_unordered(work, todo):
                kind, k, q = job; done += cost(job)
                if err: errors[q[0] if len(q) == 1 else kind] = err; print(kind, q[:3], err, flush=True)
                elif isinstance(r, dict):
                    for i, v in r.items(): D[i][kind][k] = v; dirty.add(i); fresh.add(i)
                else:
                    i = q[0]; X = D[i].setdefault('_s', {}); X[(kind, k)] = r; rows = same(draws(S[i], N)[1]); keys = [('settings', rows[x:x + 25]) for x in range(0, N, 25)]
                    if kind == 'sweep':
                        D[i]['sweep'] = r; n = 0; sw = [(j, x, r[(n := n + len(x)) - len(x):n]) for j, x, _ in sweep(S[i])]; g = maps(S[i], sw)
                        if g: extra.append(('grid', same(g[4]), [i])); D[i]['gridof'] = np.array([g[0], g[1]])
                    elif kind == 'grid': D[i]['grid'] = r; dirty.add(i); fresh.add(i)
                    if all(x in X for x in keys): D[i]['settings'] = np.concatenate([X.pop(x) for x in keys]); dirty.add(i); fresh.add(i)
                # A report takes seconds and there are many, so they are only written now and then; the raw results often, so that little is lost when it is stopped.
                now = time.time()
                if now - told > 600: flush(); told = saved = time.time()
                elif now - saved > 60: keep(); saved = time.time()
                if now - shown > 2: status('running'); shown = now
        extra = []
        with mp.get_context('spawn').Pool(a.workers, start, (ids,)) as p:
            feed(p); todo = extra; total += sum(map(cost, todo)); extra = []; feed(p)
    flush(); status('done' if not a.report else 'done'); lock.unlink(missing_ok=True); print('finished', len(ids), 'strategies,', len(errors), 'errors,', round(time.time() - t0), 's')
if __name__ == '__main__': main()
