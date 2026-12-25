"""Your own trades into the dashboard, as a new strategy in the menu.
Usage: python tools/import_trades.py trades.csv --id my-strategy --name "My strategy" [--fee 3.78] [--limit target]
Columns of the csv (New York time):  date, side, entry_time, entry_price, exit_time, exit_price
Also used when they are there:       exit_date, reason, points (after costs, for one contract), stop, target, mae, mfe (worst and best open result in points)
date: 2024-05-31. side: long or short. times: 09:35. Without points the costs are taken off here: the fee and 1 tick a side.
--limit: the exit reason that is a limit order, so without slippage. Only trades in NQ points are understood."""
import argparse, csv, json, pathlib, re, sys
ROOT = pathlib.Path(__file__).resolve().parents[1]; S = ROOT / 'design/strategies'; one = lambda v: json.dumps(v, separators=(',', ':'), ensure_ascii=False)
js = lambda v: re.sub(r'(?<=[{,])"([A-Za-z]\w*)":', r'\1:', one(v))     # keys without quotes, as the readers look for stops:true
NAMES = dict(date='d', side='s', entry_time='et', entry_price='ep', exit_time='xt', exit_price='xp', exit_date='xd', reason='why', points='p', stop='sl', target='tp', mae='mae', mfe='mfe'); NEED = ('date', 'side', 'entry_time', 'entry_price', 'exit_time', 'exit_price')

def add(id, name):
    """The strategy in the menu. An id that is there already only gets its new name."""
    f = S / 'list.js'; t = f.read_text('utf8'); m = re.search(r'var STRATS=(\[.*?\]);\n', t, re.S); L = [x for x in json.loads(m[1].replace("'", '"')) if x[0] != id] + [[id, name]]; f.write_text(t[:m.start(1)] + one(L) + t[m.end(1):], 'utf8')
def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); a.add_argument('file'); a.add_argument('--id', required=True); a.add_argument('--name', required=True); a.add_argument('--fee', type=float, default=3.78); a.add_argument('--limit', default='target'); a = a.parse_args()
    if not re.fullmatch(r'[a-z0-9][a-z0-9-]*', a.id): sys.exit('--id: small letters, digits and - only')
    with open(a.file, newline='', encoding='utf-8-sig') as f: R = [{k.strip().lower(): (v or '').strip() for k, v in r.items() if k} for r in csv.DictReader(f)]
    if not R or any(k not in R[0] for k in NEED): sys.exit(f'needs the columns {", ".join(NEED)}')
    cols = [k for k in NAMES if any(r.get(k) for r in R)]; rows = []
    for n, r in enumerate(R, 1):
        try:
            if not re.fullmatch(r'\d{4}-\d\d-\d\d', r['date']): raise ValueError(f"date {r['date']!r}")
            side = {'l': 1, 'b': 1, '1': 1, 's': -1, '-': -1}[r['side'][0].lower()]; row = [n]
            for k in cols: v = r[k]; row.append(side if k == 'side' else (f'{int(v.split(":")[0]):02d}:{v.split(":")[1][:2]}' if 'time' in k else v if k in ('date', 'exit_date', 'reason') else float(v)) if v else None)
            rows.append(row)
        except (ValueError, KeyError, IndexError) as e: sys.exit(f'row {n + 1}: {e}')
    last = json.loads((ROOT / 'years.json').read_text('utf8'))['last']; end = max(r['date'] for r in R); info = dict(id=a.id, name=a.name, inst=dict(code='NQ', micro='MNQ', point=20, tick=.25, market='nq'), cost=dict(fee=a.fee, ticks=1, included='points' in cols, limit=a.limit), notes=[]); D = S / a.id; D.mkdir(parents=True, exist_ok=True)
    y = lambda p, q: any(p <= r['date'] <= q for r in R); first = min(r['date'] for r in R); P = [('O', '2023-01-01', last, '2023 to ' + last[:4]), ('B', '2020-01-01', '2022-12-31', '2020–2022'), ('A', '2000-01-01', '2019-12-31', first[:4] + '–2019')]; P = [dict(id=i, **{'from': max(p, first[:4] + '-01-01')}, to=q, name=n) for i, p, q, n in P if y(p, q)]
    if len(P) > 1: P.append(dict(id='T', **{'from': first[:4] + '-01-01'}, to=last, combo=True, name=f'{first[:4]}–{last[:4]}, all years'))
    if P: info |= dict(periods=P, start=P[0]['id'])
    (D / 'info.js').write_text(f'// Made by tools/import_trades.py. What each field means is in CLAUDE.md.\nvar INFO={js(info)};\n', 'utf8'); (D / 'trades.js').write_text(f'var LOG={{cols:{one(["n"] + [NAMES[k] for k in cols])},rows:[{",".join(map(one, rows))}]}};\n', 'utf8'); add(a.id, a.name)
    print(f'{len(rows)} trades, {first} to {end}, in design/strategies/{a.id}. Now run: python tools/update.py')
if __name__ == '__main__': main()
