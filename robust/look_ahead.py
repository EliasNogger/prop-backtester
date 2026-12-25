"""Look-ahead test: does a strategy use anything it could not have known yet? Its rules run again on the real prices up to a moment T and made-up prices after it. Whatever it did up to T must stay
exactly the same. The moments are chosen where cheating would show: at entries, at exits, and at the usual entry times of days without a trade. When a trade was entered or left at the open of a minute, only
that open stays real and the rest of the minute is made up too. As a control, every strategy gets a cheating twin that skips trades going wrong in the next minute; if the test does not catch
the twin, it says nothing about the strategy. Started by run_all.py; only redoes what has changed. Usage: look_ahead.py [--only id,id] [--workers 3]"""
import hashlib, argparse, pathlib, importlib, traceback
import numpy as np, pandas as pd, base as B, checks_run as C, entries_run as E, other_market as O

OUT = B.H / 'results/ahead'
# Fixed before any result was seen. Never loosen them. One changed trade in any try: "ahead". No verdict under FEW trades or when the cheating twin was not caught in at least CAUGHT tries.
TRIES = dict(entry=80, exit=60, quiet=60); TWIN = 40; FEW = 30; CAUGHT = 3
AFTER = 30 * 1380      # minutes of made-up prices: about 30 trading days, the rest of the history is cut off

def fake(m, j, rng, only_open):
    """Real up to and with bar j (only its open when only_open), a random walk after it. Contract switches after it get other jumps, volume comes from other days."""
    n = min(len(m.t), j + 1 + AFTER); a = j if only_open else j + 1; q = n - a; move = rng.normal(0, .0006, q); step = np.ones(q); con = np.asarray(m.con[a - 1:n]); i = np.flatnonzero(con[1:] != con[:-1])
    if only_open: i = i[i > 0]      # the open of bar j is real, with its jump
    step[i] = 1 + rng.normal(0, .006, len(i)); last = m.o[j] if only_open else m.c[j]
    c = last * np.cumprod(step * np.exp(move)); o = np.r_[last, c[:-1]] * step; e = np.abs(rng.normal(0, .0004, (2, q))); r = lambda x: np.round(x * 4) / 4
    o, c = r(o), r(c); h = np.maximum(r(np.maximum(o, c) * (1 + e[0])), np.maximum(o, c)); l = np.minimum(r(np.minimum(o, c) * (1 - e[1])), np.minimum(o, c))
    if only_open: o[0] = m.o[j]; h[0] = max(h[0], o[0]); l[0] = min(l[0], o[0])
    v = np.asarray(m.v)[(np.arange(a, n) + 1380 * int(rng.integers(200, 2000))) % len(m.v)]; put = lambda real, new: np.r_[np.asarray(real[:a]), new]
    O_, H, L, C_ = put(m.o, o), put(m.h, h), put(m.l, l), put(m.c, c); rk, rj = np.array(m.rk[:n]), np.array(m.rj[:n]); k = a + i; rk[k] = O_[k] / C_[k - 1]; rj[k] = O_[k] - C_[k - 1]
    rk.flags.writeable = False; return B.Market(m.t[:n], O_, H, L, C_, put(m.v, v), m.con[:n], rk, rj)

class Other:
    """For rules that read more than the prices they are given (another market, a daily figure): a rules file can have a function other(T, rng, only_open) that makes that data up
    after minute T, and other(None) that puts the real data back. Without it only the prices are tested."""
    def __init__(s): s.f = [f for n in C.MODULES if (f := getattr(importlib.import_module(n), 'other', None))]
    def after(s, T, rng, only_open): [f(T, rng, only_open) for f in s.f]
    def real(s): [f(None) for f in s.f]

def rows(T): return list(zip(np.asarray(T.entry).tolist(), np.asarray(T.exit).tolist(), np.asarray(T.side).tolist(), np.round(np.asarray(T.pts, float), 4).tolist()))
def differs(real, got, T, only_open, chosen, kind):
    """What a strategy did up to T, once on real and once on made-up later prices: the trades that are not the same."""
    past = (lambda x: x < T) if only_open else (lambda x: x <= T)
    def known(R): return {r if past(r[1]) else (r[0], None, r[2], None) for r in R if past(r[0])}      # still open: only its entry is known
    bad = known(real) ^ known(got)
    if only_open and chosen is not None:      # decided at this open: it must be there again
        if kind == 'entry' and not any(r[0] == chosen[0] and r[2] == chosen[2] for r in got): bad.add((chosen[0], None, chosen[2], None))
        if kind == 'exit' and chosen not in got: bad.add(chosen)
    return bad

def moments(id, real, m, rng):
    """(kind, bar, only its open is real, the trade): spread at random over the strategy's entries, exits and days without a trade."""
    L = B.log(id); known = {(int(e), int(s)): (int(x), ep, xp, w) for e, x, s, ep, xp, w in zip(L.e, L.x, L.s, L.ep, L.xp, L.why)}; t = m.t; bar = lambda x: int(np.searchsorted(t, x)); out = []
    tick = lambda a, b: abs(a - b) < .01      # the log's prices are before slippage
    # A target is an order waiting in the market. It fills one tick past its price, so inside the minute, also when the minute happens to open on that very price.
    pick = lambda n: [real[k] for k in rng.permutation(len(real))[:n]]
    for r in pick(TRIES['entry']):
        j = bar(r[0])
        if 0 < j < len(t) and t[j] == r[0]: k = known.get((r[0], r[2])); out.append(('entry', j, bool(k and tick(k[1], m.o[j])), r))
    for r in pick(TRIES['exit']):
        j = bar(r[1]); k = known.get((r[0], r[2]))
        if 0 < j < len(t) and t[j] == r[1]: out.append(('exit', j, bool(k and k[3] != 'target' and k[0] == r[1] > r[0] and tick(k[2], m.o[j])), r))
    ses = lambda x: (x + 360) // B.DAY; days = np.unique(ses(np.asarray(t))); first = ses(real[0][0]); quiet = np.setdiff1d(days[days > first], [ses(r[0]) for r in real]); pool = quiet if len(quiet) >= TRIES['quiet'] else days[days > first]
    for d in rng.choice(pool, min(TRIES['quiet'], len(pool)), replace=False):
        x = int(d) * B.DAY - 360 + (real[int(rng.integers(len(real)))][0] + 360) % B.DAY + int(rng.integers(0, 6)); j = min(int(np.searchsorted(t, x, 'right')) - 1, len(t) - 2); out.append(('quiet', j, False, None))
    return out

def twin(R, m):
    """The same strategy, cheating: it leaves out every trade that is behind at the close of the minute after its entry."""
    out = []
    for r in R:
        j = int(np.searchsorted(m.t, r[0])) + 1
        if j < len(m.t) and (m.c[j] - m.o[j]) * r[2] >= 0: out.append(r)
    return out

def judge(run, id, m, seed=5):
    """run(market): the strategy's trades. id: whose log tells at which price it entered."""
    rng = np.random.default_rng(seed); other = Other(); other.real(); real = rows(run(m)); n = len(real)
    if n < FEW: return dict(verdict='cannot', why=f'Only {n} trades.', tries={}, hits={}, examples=[], n=n, twin=[0, 0], opens=0)
    tries = dict.fromkeys(TRIES, 0); hits = dict.fromkeys(TRIES, 0); examples = []; caught = asked = opens = 0; cheat = twin(real, m)
    try:
        for kind, j, only_open, r in moments(id, real, m, rng):
            T = int(m.t[j]); M = fake(m, j, rng, only_open); other.after(T, rng, only_open); got = rows(run(M)); bad = differs(real, got, T, only_open, r, kind); tries[kind] += 1; opens += only_open
            if bad:
                hits[kind] += 1
                if len(examples) < 8: b = min(bad, key=lambda x: (-x[0], x[1] or 0)); examples.append(dict(kind=kind, at=T, open=only_open, entry=b[0], exit=b[1], side=b[2], changed=len(bad)))
            if kind == 'entry' and asked < TWIN and r in cheat: asked += 1; caught += bool(differs(cheat, twin(got, M), T, only_open, r, kind))
    finally: other.real()
    v = 'ahead' if any(hits.values()) else 'cannot' if caught < CAUGHT else 'clean'
    return dict(verdict=v, why='The cheating twin was not caught, so this says nothing.' if v == 'cannot' else None, tries=tries, hits=hits, examples=examples, n=n, twin=[caught, asked], opens=opens)

def stamp_of(id, S):
    h = hashlib.sha256(pathlib.Path(__file__).read_bytes().replace(b'\r', b'')); h.update((C.print_of(S[id], S) if id in S else 'no rules').encode()); return h.hexdigest()[:16]
G = {}
def start(): E.start(); G['S'] = C.strats()
def one(id):
    try:
        S = G['S']
        if id not in S: r = dict(verdict='no', why='Its rules are not in the robustness engine yet, so it cannot be run again.', tries={}, hits={}, examples=[], n=None, twin=[0, 0], opens=0)
        else: r = judge(lambda m: O.trades(S, id, m, 1), id, E.M['m'])
        row = dict(id=id, verdict=r['verdict'], tries=sum(r['tries'].values()), hits=sum(r['hits'].values()), twin=r['twin'], n=r['n'])
        E.write(OUT / f'{id}.json', dict(print=stamp_of(id, S), id=id, row=row, **r)); return id, None
    except Exception: return id, traceback.format_exc()[-1500:]

def main():
    a = argparse.ArgumentParser(); a.add_argument('--only', default=''); a.add_argument('--workers', type=int, default=3); a = a.parse_args()
    B.checked(B.prices()); S = C.strats(); ids = [i for i in E.catalog() if not a.only or i in a.only.split(',')]
    E.run(OUT, ids, lambda i: not E.done(OUT / f'{i}.json', stamp_of(i, S)), one, start, a.workers)
if __name__ == '__main__': main()
