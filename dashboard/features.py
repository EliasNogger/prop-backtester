"""Market readings per trading day, each known before an entry of that day, into cache/features.json. Made from data/prices.parquet; started by the server (tags.py).
A session is 09:30 to 16:00 New York (or until 13:00) on a day the stock market is open. Prices are chained over contract switches.
adx, er10, er20, atr, atrRank, ma50, ret, grow: from sessions finished before the day. gap: known from 09:30. vix: the last close of the VIX index before the day, None without vix/VIX_History.csv.
`between`: the same for weekdays without a full session. `next`: for the first day that has no prices yet, without its gap."""
import json, pathlib
import numpy as np, pandas as pd
from pandas.tseries.holiday import AbstractHolidayCalendar, GoodFriday, Holiday, USLaborDay, USMartinLutherKingJr, USMemorialDay, USPresidentsDay, USThanksgivingDay, nearest_workday, sunday_to_monday

HERE = pathlib.Path(__file__).resolve().parent; ROOT = HERE.parent
class NYSE(AbstractHolidayCalendar):
    rules = [Holiday('New Year', month=1, day=1, observance=sunday_to_monday), USMartinLutherKingJr, USPresidentsDay, GoodFriday, USMemorialDay, Holiday('Juneteenth', month=6, day=19, start_date='2022-01-01', observance=nearest_workday),
             Holiday('Independence Day', month=7, day=4, observance=nearest_workday), USLaborDay, USThanksgivingDay, Holiday('Christmas', month=12, day=25, observance=nearest_workday)]
def smooth(s, n): return s.ewm(alpha=1 / n, adjust=False, min_periods=n).mean()                      # Wilder's average
def er(c, n): return (c - c.shift(n)).abs() / c.diff().abs().rolling(n).sum()                         # Kaufman's efficiency ratio
def adx(h, l, c, n=14):
    up, dn = h.diff(), -l.diff(); tr = smooth(pd.concat([h, c.shift()], axis=1).max(axis=1) - pd.concat([l, c.shift()], axis=1).min(axis=1), n); p, m = smooth(up.where((up > dn) & (up > 0), 0.), n) / tr, smooth(dn.where((dn > up) & (dn > 0), 0.), n) / tr; return smooth(100 * (p - m).abs() / (p + m), n)

def build():
    R = pd.read_parquet(ROOT / 'data/prices.parquet', columns=['ts_et', 'contract', 'open', 'high', 'low', 'close', 'real']); t = R.ts_et.dt.tz_localize(None); k = t.dt.hour * 60 + t.dt.minute; R = R.assign(k=k, date=t.dt.normalize(), contract=R.contract.astype(str))[(k >= 570) & (k < 960)]
    off = NYSE().holidays(f'{R.date.min().year}-01-01', f'{R.date.max().year + 1}-12-31'); g = R[(R.date.dt.weekday < 5) & ~R.date.isin(off)].sort_values('ts_et').groupby('date')
    D = pd.DataFrame(dict(o=g.open.first(), h=g.high.max(), l=g.low.min(), c=g.close.last(), con=g.contract.last(), n=g.k.size(), end=g.k.max(), real=g.real.all())); D = D[D.n >= np.where(D.end < 830, 170, 330)]; ds = D.index
    if len(ds) < 60: raise SystemExit('at least 60 trading days of prices are needed')
    same = D.con == D.con.shift(); before = D.c.shift(); jump = (D.o / before).where(~same, 1.).fillna(1.)            # at a switch the step between the contracts is taken out
    ret = (D.c / (before * jump) - 1).fillna(0); adj = (1 + ret).cumprod(); f = adj / D.c; dc, dh, dl = adj, D.h * f, D.l * f
    tr = pd.concat([dh, dc.shift()], axis=1).max(axis=1) - pd.concat([dl, dc.shift()], axis=1).min(axis=1); atr = smooth(tr, 14) / dc * 100; v = atr.to_numpy(); rank = np.full(len(v), np.nan)
    for i in range(250, len(v)):
        b = v[i - 250:i]
        if not np.isnan(b).any(): rank[i] = (b < v[i]).mean() * 100
    rng = (dh - dl) / dc; first = np.arange(len(ds)) == 0
    cols = dict(adx=adx(dh, dl, dc), er10=er(dc, 10), er20=er(dc, 20), atr=atr, atrRank=pd.Series(rank, ds), ret=ret.mask(first) * 100, ma50=(dc / dc.rolling(50).mean() - 1) * 100, grow=rng.rolling(5).mean() / rng.rolling(20).mean())
    V = HERE / 'vix/VIX_History.csv'; V = pd.read_csv(V) if V.exists() else None; V = pd.Series(V.CLOSE.to_numpy(float), pd.to_datetime(V.DATE, format='%m/%d/%Y')).sort_index() if V is not None else pd.Series(dtype=float, index=pd.DatetimeIndex([]))
    def vix(d):
        i = V.index.searchsorted(d) - 1; return (float(V.iloc[i]), V.index[i]) if i >= 0 and (d - V.index[i]).days <= 7 else (np.nan, None)
    after = pd.date_range(ds[-1] + pd.Timedelta(days=1), periods=12, freq='B').difference(off)[0]; fut = {n: s.iloc[-1] for n, s in cols.items()} | dict(vix=vix(after)[0]); cols = {n: s.shift(1) for n, s in cols.items()}
    cols['vix'] = pd.Series([vix(d)[0] for d in ds], ds); cols['gap'] = ((D.o / before - 1) * 100).where(same); clean = lambda x: round(float(x), 6) if np.isfinite(x) else None
    out = dict(d=[str(x.date()) for x in ds], oldEnd=str(ds[-1].date()), estimated=[str(x.date()) for x in ds[~D.real.astype(bool)]]) | {n: [clean(x) for x in s] for n, s in cols.items()}
    gaps = [x for x in pd.date_range(ds[0], ds[-1], freq='B') if x not in ds]
    out['between'] = {str(x.date()): {n: clean(s.iloc[ds.searchsorted(x)]) for n, s in cols.items() if n not in ('gap', 'vix')} | dict(vix=clean(vix(x)[0])) for x in gaps}; out['holidays'] = [str(x.date()) for x in off]; z = D.iloc[-1]; last = vix(after)[1]
    out['next'] = dict(d=str(after.date()), last=str(ds[-1].date()), vixDay=str(last.date()) if last is not None else None, high=float(z.h), low=float(z.l), close=float(z.c), contract=z.con) | {n: clean(x) for n, x in fut.items()}
    (HERE / 'cache').mkdir(exist_ok=True); (HERE / 'cache/features.json').write_text(json.dumps(out, separators=(',', ':')), 'utf8'); print(len(ds), 'days', out['d'][0], out['d'][-1])
if __name__ == '__main__': build()
