"""Your own 1-minute prices into data/prices.parquet, and the list of trading days into design/markets/nq.js.
Usage: python tools/import_prices.py prices.csv [--tz America/New_York] [--contract NQ] [--es]
The csv needs a time column (time, date, datetime, timestamp or ts) with the START of each minute, and open, high, low, close. volume and contract are used when they are there.
--tz: the clock of the file. --es: S&P 500 future prices for the S&P test, saved as data/es.parquet.
Prices are often licensed: data/ is in .gitignore, keep it that way."""
import argparse, json, pathlib, sys
import numpy as np, pandas as pd
ROOT = pathlib.Path(__file__).resolve().parents[1]; sys.path.insert(0, str(ROOT / 'dashboard')); NY = 'America/New_York'

def market(d, name='Nasdaq 100 futures'):
    """One row per New York session: day, open, close, the last close when the contract is the same (else null), minutes."""
    from features import NYSE
    t = d.ts_et.dt.tz_localize(None); k = t.dt.hour * 60 + t.dt.minute; x = d.assign(day=t.dt.normalize(), con=d.contract.astype(str))[(k >= 570) & (k < 960)]; x = x[(x.day.dt.weekday < 5) & ~x.day.isin(NYSE().holidays(x.day.min(), x.day.max()))]
    g = x.groupby('day'); D = pd.DataFrame(dict(o=g.open.first(), c=g.close.last(), con=g.con.last(), n=g.size())); D = D[D.n >= 170]; same = D.con == D.con.shift(); before = D.c.shift(); num = lambda v: int(v) if v == int(v) else float(v)
    rows = [[str(i.date()), num(o), num(c), num(b) if s else None, int(n)] for i, o, c, b, s, n in zip(D.index, D.o, D.c, before, same, D.n)]; f = ROOT / 'design/markets/nq.js'; f.parent.mkdir(exist_ok=True)
    f.write_text(f"// Made by tools/import_prices.py. One row per session: day, open, close, last close of the same contract, minutes.\nvar MKT={json.dumps(dict(name=name, bars=None, **{'from': rows[0][0], 'to': rows[-1][0]}))};\nvar MARKET={json.dumps(rows, separators=(',', ':'))};\n", 'utf8')

def read(file, tz, contract):
    d = pd.read_csv(file); d.columns = [c.strip().lower() for c in d.columns]; when = next((c for c in ('ts_et', 'time', 'datetime', 'date', 'timestamp', 'ts') if c in d), None)
    if when is None or not {'open', 'high', 'low', 'close'} <= set(d.columns): sys.exit(f'needs a time column and open, high, low, close; found {list(d.columns)}')
    t = pd.to_datetime(d[when], unit='s' if pd.api.types.is_numeric_dtype(d[when]) else None); t = t.dt.tz_localize('UTC' if pd.api.types.is_numeric_dtype(d[when]) else tz, **({} if pd.api.types.is_numeric_dtype(d[when]) else dict(ambiguous='NaT', nonexistent='NaT'))) if t.dt.tz is None else t
    d = d.assign(ts_et=t.dt.tz_convert(NY)).dropna(subset=['ts_et']).sort_values('ts_et', kind='stable').drop_duplicates('ts_et'); local = d.ts_et.dt.tz_localize(None); day = (local + pd.Timedelta(hours=6)).dt.normalize()      # a trading day starts at 18:00 the evening before
    return pd.DataFrame(dict(ts_et=d.ts_et, tday=day.astype('datetime64[ms]'), contract=pd.Categorical(d.contract.astype(str) if 'contract' in d else [contract] * len(d)), open=d.open.astype(float), high=d.high.astype(float), low=d.low.astype(float), close=d.close.astype(float), volume=d.volume.fillna(0).astype('int64') if 'volume' in d else np.ones(len(d), 'int64'), real=True)).reset_index(drop=True)

if __name__ == '__main__':
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); a.add_argument('file'); a.add_argument('--tz', default=NY); a.add_argument('--contract', default='NQ'); a.add_argument('--es', action='store_true'); a = a.parse_args()
    d = read(a.file, a.tz, a.contract); (ROOT / 'data').mkdir(exist_ok=True); d.to_parquet(ROOT / 'data' / ('es.parquet' if a.es else 'prices.parquet'))
    if not a.es: (ROOT / 'data/made-up').unlink(missing_ok=True); market(d)
    print(f'{len(d):,} minutes, {d.ts_et.iloc[0]} to {d.ts_et.iloc[-1]}')
    if not a.es: print('Set the first and last day in years.json, then run: python tools/update.py')
