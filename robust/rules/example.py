"""The rules of the three made-up examples, and the pattern for your own: a list STRATS of Strat, each with its settings and a function that gives its trades.
These rules have no value. They look at a moving average, and they only make money because tools/make_example.py puts trends into its made-up prices."""
import numpy as np
from base import P, Strat, Trades, cached, TICK

@cached
def _run(t, o, h, l, c, clock, look, stop, trail, target, flat, slip, delay, path):
    """At `clock` the last close against its average of `look` minutes gives the side. stop and trail: percent of the price. target: times the stop, 0 for none.
    slip: ticks a side on market and stop orders. delay: minutes the entry comes late. path: (trade, 5-minute step, stop) for the chart, may be empty."""
    n = len(t); out = np.empty((n // 300 + 10, 8)); k = 0; w = 0; s = 0.; add = np.empty(n + 1); add[0] = 0; r = lambda x: np.round(x / TICK) * TICK
    for i in range(n): add[i + 1] = add[i] + c[i]
    i = look
    while i < n - delay:
        if t[i] % 1440 != clock: i += 1; continue
        side = 1 if c[i - 1] > (add[i] - add[i - look]) / look else -1; j = i + delay; ep = o[j]; ep_ = ep + side * slip * TICK; first = s = r(ep * (1 - side * stop / 100)); tp = r(ep + side * target * abs(ep - first)); best = ep; why = 0; x = j
        while True:
            if path.shape[0] and (x - j) % 5 == 0 and w < path.shape[0]: path[w, 0] = k; path[w, 1] = (t[x] - t[j]) // 5; path[w, 2] = s; w += 1
            if t[x] % 1440 >= flat or t[x] - t[j] > 600 or x == n - 1: xp = o[x]; cost = slip * TICK; break
            if side * (l[x] if side > 0 else h[x]) <= side * s: xp = min(s, o[x]) if side > 0 else max(s, o[x]); why = 1; cost = slip * TICK; break
            # A target only counts as filled when the price goes one tick past it.
            if target > 0 and side * (h[x] if side > 0 else l[x]) >= side * tp + TICK: xp = tp; why = 2; cost = 0.; break
            best = max(best, h[x]) if side > 0 else min(best, l[x]); x += 1
            if trail > 0 and (t[x] - t[j]) % 5 == 0: s = side * max(side * s, side * r(best * (1 - side * trail / 100)))
        out[k, 0], out[k, 1], out[k, 2], out[k, 3], out[k, 4], out[k, 5], out[k, 6], out[k, 7] = t[j], t[x], side, side * (xp - ep_) - cost, ep, xp, why, tp if target > 0 else np.nan; k += 1; i = max(x, i + 1)
    return out[:k], w
def table(m, s, slip=1, delay=0, path=np.empty((0, 3))):
    g = lambda k, d=0.: s.get(k, d); return _run(m.t, m.o, m.h, m.l, m.c, int(g('clock')), int(g('look')), g('stop'), g('trail'), g('target'), int(g('flat')), slip, delay, path)
def run(m, s, slip=1, delay=0): R = table(m, s, slip, delay)[0]; return Trades(R[:, 0].astype(np.int64), R[:, 1].astype(np.int64), R[:, 2].astype(np.int64), R[:, 3])

clock = lambda v: P('clock', 'Time of the entry', v, span=60, step=5, lo=575, hi=900, unit='min of day'); look = lambda v: P('look', 'Length of the average', v, step=1, lo=10, unit='bars'); stop = lambda v: P('stop', 'Stop', v, lo=.05, unit='%'); flat = lambda v: P('flat', 'Time of the last exit', v, span=60, step=5, lo=640, hi=1000, unit='min of day')
trail = lambda v: P('trail', 'Trailing stop', v, lo=.05, unit='%'); target = lambda v: P('target', 'Target, times the stop', v, lo=.3, unit='x')
STRATS = [Strat('placeholder-a', [clock(600), look(400), stop(.6), trail(.9), flat(955)], run), Strat('placeholder-b', [clock(690), look(240), stop(.45), target(1.5), flat(930)], run), Strat('placeholder-c', [clock(810), look(600), stop(.5), flat(950)], run)]
