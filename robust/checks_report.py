"""Turns finished runs into what the dashboard shows. One verdict per check: holds, mixed or fails. The limits are in RULES and were fixed before any strategy was seen."""
import json, itertools, time
import numpy as np, pandas as pd, base as B
import checks_run as R
RULES = dict(
    settings='Settings moved by up to 25%. Holds: at least 80% of the versions made money in all three stretches of years. Mixed: at least 50%.',
    shuffle='Holds: at most 1% of the shuffled markets did as well. Mixed: at most 5%.',
    noise='Prices moved by up to half a usual one-minute bar. Holds: at least 95% of the runs made money and the middle one kept half of the edge. Mixed: at least 70% made money.',
    late='Entries 2 minutes late, and separately 2 ticks of slippage a side. Holds: both keep at least half of the edge. Mixed: both still make money.',
    regime='Every kind of market in turn becomes two thirds of all days. Holds: the middle outcome makes money every time. Mixed: all but one.',
    walk='Every year with the settings that were best in the three years before. Holds: made money, and at least half as much as the fixed settings. Mixed: made money.')
CHECKS = tuple(RULES); say = lambda holds, mixed: 'holds' if holds else 'mixed' if mixed else 'fails'; FEW = 30
edge = lambda pf, own: None if own is None or own <= 1 or pf is None or not np.isfinite(pf) else (pf - 1) / (own - 1)
def hist(v, lo, hi, n=40): v = v[np.isfinite(v)]; e = np.linspace(lo, hi, n + 1); return dict(lo=lo, hi=hi, n=np.histogram(np.clip(v, lo, hi), e)[0])
def make(s, D, m):
    own = s.run(m, s.own(), 1, 0); o9 = R.nine(own); own_pf = R.factor(o9); reach, P = R.draws(s, R.N); S9 = D['settings'][:, :9]; pf, pf3 = R.factors(S9); n = S9[:, 6:].sum(1); V = {}; L = B.log(s.id); L = L[L.d <= B.REAL_END]
    out = dict(id=s.id, made=time.strftime('%Y-%m-%d'), runs=R.N, note=s.note, parts=s.parts, rules=RULES, thirds=[x[0] for x in R.THIRDS], own=dict(pf=own_pf, pf3=[R.factor(o9, k) for k in range(3)], n=o9[6:], logged=len(L), equal=equal(L, own)),
               params=[dict(key=p.key, label=p.label, unit=p.unit, value=p.value) for p in s.params])
    # other settings
    near = (reach <= .25) & (n >= FEW); all3 = (pf3 > 1).all(1); share = float(all3[near].mean()) if near.any() else 0.; med = float(np.nanmedian(pf[near])) if near.any() else None; V['settings'] = say(share >= .8, share >= .5)
    out['settings'] = dict(reach=reach, pf=pf, worst=np.where(np.isfinite(pf3), pf3, 0).min(1), n=n, values=P, near=int(near.sum()), share=share, money=float((pf[near] > 1).mean()) if near.any() else 0., middle=med, rank=float((pf[near] < own_pf).mean()) if near.any() else None, few=int((n < FEW).sum()))
    k = 0; out['sweep'] = []
    for j, x, _ in R.sweep(s): r = D['sweep'][k:k + len(x)]; k += len(x); a, b = R.factors(r); out['sweep'].append(dict(key=s.params[j].key, x=x, pf=a, pf3=b, n=r[:, 6:].sum(1)))
    if 'grid' in D:
        a, b = map(int, D['gridof']); g = lambda j: sorted({s.params[j].at(u) for u in np.linspace(-R.REACH, R.REACH, 9)} | {s.params[j].value}); X, Y = g(a), g(b); q, q3 = R.factors(D['grid']); shape = lambda v: v.reshape(len(Y), len(X))
        out['map'] = dict(a=s.params[a].key, b=s.params[b].key, x=X, y=Y, pf=shape(q), worst=shape(np.where(np.isfinite(q3), q3, 0).min(1)), n=shape(D['grid'][:, 6:].sum(1)))
    # shuffled prices
    q = D['shuffle']; q = q[~np.isnan(q[:, 0])]; a = R.factors(q)[0]; ok = q[:, 6:].sum(1) >= FEW; a = np.where(ok, a, np.nan); done = int(ok.sum())
    if done >= 200: beat = int((a[ok] >= own_pf).sum()); chance = (beat + 1) / (done + 1); V['shuffle'] = say(chance <= .01, chance <= .05); out['shuffle'] = dict(done=done, beat=beat, chance=chance, pf=np.sort(a[ok]), middle=float(np.median(a[ok])), top=float(np.quantile(a[ok], .95)))
    # noisy prices
    q = D['noise']; ok = ~np.isnan(q[:, 0]); a = R.factors(q)[0]; level = (np.arange(R.N) + .5) / R.N; use = ok & (level <= .5)
    if use.sum() >= 100: money = float((a[use] > 1).mean()); mid = float(np.nanmedian(a[use])); keep = edge(mid, own_pf); V['noise'] = say(money >= .95 and (keep or 0) >= .5, money >= .7); out['noise'] = dict(done=int(ok.sum()), level=level[ok], pf=a[ok], money=money, middle=mid, kept=keep)
    # late and expensive entries
    q = D['late']
    if not np.isnan(q[:, 0]).any():
        a = R.factors(q)[0]; d, c = a[:len(R.LATE)], a[len(R.LATE):]; x, y = d[R.LATE.index(2)], c[R.SLIP.index(2)]; V['late'] = say(min(edge(x, own_pf) or 0, edge(y, own_pf) or 0) >= .5, min(x, y) > 1); out['late'] = dict(minutes=R.LATE, pf=d, ticks=R.SLIP, cost=c)
    out['regime'], V['regime'] = regime(L); W = walk(s, D, m, own)
    if W: out['walk'], V['walk'] = W
    out['pick'] = pick(D['settings'][:, 9 + R.MONTHS:]); out['verdicts'] = V; return out
def equal(L, T):
    a = set(zip(L.e, L.s)); b = set(zip(T.entry.tolist(), T.side.tolist())); return len(a & b) / max(len(a | b), 1)

# ---- a different mix of markets. Needs only the log, so it works for every strategy ----
def regime(L):
    F = json.loads((B.LOGS / 'features.json').read_text('utf8')); d = np.array(F['d']); L = L[(L.est == 0) & (L.d <= B.REAL_END)]; i = np.searchsorted(d, L.d.to_numpy(str)); L, i = L[i < len(d)], i[i < len(d)]
    a, z = i.min(), i.max() + 1; w = np.bincount(i, L.p.clip(lower=0), len(d))[a:z]; l = np.bincount(i, (-L.p).clip(lower=0), len(d))[a:z]; n = np.bincount(i, minlength=len(d))[a:z]; f = {k: np.array([np.nan if v is None else v for v in F[k]], float)[a:z] for k in ('adx', 'atrRank', 'ma50')}
    G = [('Trend strength', 'Weak, ADX under 20', f['adx'] < 20), ('Trend strength', 'Medium, 20 to 25', (f['adx'] >= 20) & (f['adx'] <= 25)), ('Trend strength', 'Trending, over 25', f['adx'] > 25),
         ('Volatility', 'Calm', f['atrRank'] < 100 / 3), ('Volatility', 'Normal', (f['atrRank'] >= 100 / 3) & (f['atrRank'] < 200 / 3)), ('Volatility', 'Wild', f['atrRank'] >= 200 / 3), ('Direction', 'Above the 50-day average', f['ma50'] > 0), ('Direction', 'Below the 50-day average', f['ma50'] <= 0)]
    rng = np.random.default_rng(5); N = len(w); shares = np.linspace(0, 1, 11); rows = []; bad = 0
    for kind, name, g in G:
        known = np.isfinite(f[{'Trend strength': 'adx', 'Volatility': 'atrRank', 'Direction': 'ma50'}[kind]]); I, O = np.flatnonzero(g & known), np.flatnonzero(~g & known); band = []
        if len(I) < 60 or len(O) < 60: continue
        for s in (*shares, 2 / 3):
            k = int(round(s * N)); W, X = np.zeros(400), np.zeros(400)
            for pool, c in ((I, k), (O, N - k)):
                if c: q = pool[rng.integers(0, len(pool), (400, c))]; W += w[q].sum(1); X += l[q].sum(1)
            v = W / np.maximum(X, 1e-9); band.append([*np.quantile(v, (.05, .5, .95)), (v > 1).mean()])
        few = int(n[I].sum()) < FEW; bad += band[-1][1] <= 1
        rows.append(dict(kind=kind, name=name, days=len(I), share=len(I) / (len(I) + len(O)), trades=int(n[I].sum()), few=few, pf=w[I].sum() / l[I].sum() if l[I].sum() else None, band=band[:-1], two=band[-1]))
    return dict(shares=shares, groups=rows, trades=int(n.sum()), pf=w.sum() / l.sum()), say(not bad, bad == 1)

# ---- settings chosen again every year ----
def walk(s, D, m, own):
    X = D['settings'][:, 9:]; pts, ret = X[:, :R.MONTHS], X[:, R.MONTHS:]; o = R.months(own, m)[:R.MONTHS]; traded = np.flatnonzero((ret != 0).any(0))
    if not len(traded): return None
    first = R.M0 + traded[0]; years = []; at = lambda y: (y * 12 - R.M0, min(y * 12 + 12 - R.M0, traded[-1] + 1))
    for y in range(-(-first // 12) + 3, int(B.REAL_END[:4]) + 1):
        a = at(y - 3)[0]; b, c = at(y); t = ret[:, a:b]; sd = t.std(1); sh = np.where((sd > 0) & ((t != 0).sum(1) >= 18), t.mean(1) / np.maximum(sd, 1e-9), -9)
        if c <= b or sh.max() <= -9: continue
        i = int(sh.argmax()); years.append((y, i, b, c))
    if len(years) < 5: return None
    J = np.concatenate([np.arange(b, c) for _, _, b, c in years]); w = np.concatenate([pts[i, b:c] for _, i, b, c in years]); f = o[J]; mid = pts[:, J].mean(0)
    k = 2; q = [dict(year=y, own=o[b:c].sum() * k, walk=pts[i, b:c].sum() * k, average=pts[:, b:c].mean(0).sum() * k, place=float((pts[:, b:c].sum(1) < pts[i, b:c].sum()).mean()), values=R.draws(s, R.N)[1][i]) for y, i, b, c in years]
    net, base = float(w.sum()), float(f.sum()); months = [f'{(R.M0 + j) // 12}-{(R.M0 + j) % 12 + 1:02d}' for j in J]
    return dict(months=months, own=np.cumsum(f) * k, walk=np.cumsum(w) * k, average=np.cumsum(mid) * k, years=q), say(net > 0 and net >= .5 * base, net > 0)

# ---- probability of backtest overfitting (Bailey, Borwein, Lopez de Prado, Zhu) ----
def pick(ret, S=16):
    """All 12,870 ways to split 16 pieces of history in two halves: the best version of one half, judged on the other."""
    t = np.flatnonzero((ret != 0).any(0))
    if not len(t): return None
    X = ret[:, t[0]:t[-1] + 1].astype(float); X = X[(X != 0).sum(1) >= 24]; n = X.shape[1] // S
    if len(X) < 100 or n < 4: return None
    X = X[:, X.shape[1] - n * S:].reshape(len(X), S, n); a, b = X.sum(2), (X ** 2).sum(2); C = np.zeros((12870, S)); C[np.arange(12870)[:, None], np.array(list(itertools.combinations(range(S), S // 2)))] = 1; T = n * S // 2
    def sharpe(C): u = C @ a.T / T; return u / np.sqrt(np.maximum((C @ b.T / T - u ** 2) * T / (T - 1), 1e-12))
    i, o = sharpe(C), sharpe(1 - C); j = i.argmax(1); k = np.arange(len(C)); got = o[k, j]; place = ((o < got[:, None]).sum(1) + 1) / (len(X) + 1)
    return dict(versions=len(X), worse=float((place <= .5).mean()), loses=float((got <= 0).mean()), place=float(np.median(place)), hist=np.histogram(place, 20, (0, 1))[0], before=float(np.median(i[k, j]) * 12 ** .5), after=float(np.median(got) * 12 ** .5), usual=float(np.median(o) * 12 ** .5))

def log_only(known):
    """Strategies without rules here: only the check that needs nothing but the log."""
    for i in [s['id'] for s in json.loads((B.LOGS / 'catalog.json').read_text('utf8'))['strategies']]:
        f = R.RES / f'{i}.json'
        if i in known: continue
        try: g, v = regime(B.log(i)); R.write(f, R.clean(dict(id=i, made=time.strftime('%Y-%m-%d'), logonly=True, rules=RULES, regime=g, verdicts=dict(regime=v))))
        except Exception as e: print(i, e)
def board():
    rows = []
    for f in sorted(R.RES.glob('*.json')):
        if f.stem in ('status', 'board'): continue
        d = json.loads(f.read_text('utf8')); g = lambda *k: (lambda x: x)(d.get(k[0], {}).get(k[1])) if d.get(k[0]) else None
        rows.append(dict(id=d['id'], logonly=d.get('logonly', False), verdicts=d['verdicts'], pf=g('own', 'pf'), lost=[t for t, v in zip(d.get('thirds', []), (d.get('own') or {}).get('pf3', [])) if v is not None and v <= 1], equal=g('own', 'equal'), share=g('settings', 'share'), middle=g('settings', 'middle'), chance=g('shuffle', 'chance'), shuffled=g('shuffle', 'done'), kept=g('noise', 'kept'), money=g('noise', 'money'),
                         late=(d['late']['pf'][2] if d.get('late') else None), slip=(d['late']['cost'][2] if d.get('late') else None), worst=min((x['two'][1] for x in d['regime']['groups']), default=None), walk=(d['walk']['walk'][-1] if d.get('walk') else None), fixed=(d['walk']['own'][-1] if d.get('walk') else None), pick=g('pick', 'worse')))
    R.write(R.RES / 'board.json', dict(rules=RULES, runs=R.N, rows=rows))
