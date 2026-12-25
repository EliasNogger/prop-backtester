"""The researched prop plans (plans/*.json) as the app uses them: only plans whose rules are known from the firm's own pages."""
import json, pathlib, re
HERE = pathlib.Path(__file__).parent / 'plans'
# Commission for buying and selling one NQ and one MNQ, everything included. Third value: what is not from the firm's own page.
FEES = {'Topstep': (3.78, 1.22, None), 'MyFundedFutures': (4.68, 1.90, None), 'TradeDay': (5.76, 1.90, None), 'Alpha Futures': (4.78, 1.32, None), 'Take Profit Trader': (4.50, 1.50, 'its page does not say whether exchange fees are included'),
        'FundedNext Futures': (5.76, 1.90, 'MNQ commission not published; $1.90 is what firms with the same NQ price charge'),
        'FTMO Futures': (3.78, 1.12, 'exchange fees are not on its page; those of Topstep are added'),
        'Lucid Trading': (3.50, 1.00, 'its page does not say whether exchange fees are included')}
OUT = {'Bulenox'}   # left out of the menu; its rules are in popular_b.json
SHORT = {'MyFundedFutures': 'MFFU', 'Lucid Trading': 'Lucid', 'FundedNext Futures': 'FundedNext', 'FTMO Futures': 'FTMO'}
CLASH = {'Topstep': {'topstep-combine-50k-std-standard', 'topstep-combine-50k-std-consistency', 'topstep-combine-50k-noact-standard', 'topstep-combine-50k-noact-consistency'}}   # Topstep 50K comes from design/funded.js

def _limit(x): return x and {'amount': x['amount'], 'hard': x['type'] == 'hard', **({'above': True} if x.get('soft_at_or_above_start') else {})}
def _loss(x): return {'amount': x['amount'], 'type': x['type'], 'lock': x['locks_at']}
def rules(p):
    """One plan's rules for account.ts."""
    f = p.get('funded') or {}; y = f.get('payout') or {}; fee = p['fees']; mc = p['max_contracts']; floor = y.get('floor_after_value')
    text = (y.get('floor_after') or '').lower()
    if floor is None and re.search(r'(start \+ \$?|\+\$)100', text): floor = 100
    if floor is None and 'moves the floor to the starting balance' in text: floor = 0
    basis = y.get('consistency_basis') or ''
    out = dict(steps=[dict(target=s['target'], days=s.get('min_days') or 1, cons=s.get('consistency'), max=s.get('max_calendar_days')) for s in p['steps']],
        loss=_loss(p['loss']), daily=_limit(p.get('daily_loss')), nq=mc['nq'], mnq=mc['mnq'],
        price=fee['price'], sale=fee.get('sale'), monthly=fee['billing'] == 'monthly', act=fee.get('activation') or 0, reset=fee.get('reset'), fixed=f.get('fixed_payout'), funded=None)
    if isinstance(fee.get('max_resets'), int): out['resets'] = fee['max_resets']      # elsewhere no limit, or one of 10 a month that is never reached
    out['idle'] = None
    if not out['fixed'] and f:
        fc = f.get('max_contracts') or mc; scale = [[s['below_profit'], s['nq'], s['mnq']] for s in f.get('scaling') or []]
        out['funded'] = dict(loss=_loss(f['loss']), daily=_limit(f.get('daily_loss')), scale=scale or [[None, fc['nq'], fc['mnq']]], split=y['split'], tiers=[[t['profit_below'], t['split']] for t in y.get('split_tiers') or []] or None,
            days=y.get('min_days') or 0, dayMin=y.get('day_min_profit'), cons=y.get('consistency_list') or ([y['consistency']] if y.get('consistency') else None),
            basis='bestlife' if 'whole life' in basis else 'life' if 'gross' in basis else 'cycle', min=y.get('min') or (y.get('small_withdrawal_fee') or {}).get('up_to', 0) + 1, cap=y.get('cap_list') or ([y['cap']] if y.get('cap') else None),
            share=y.get('share_of_profit') or 1, buffer=y.get('buffer') or 0, wait=y.get('wait_days') or 0, first=y.get('cycle_profit_first') or y.get('cycle_profit_min') or 0, later=y.get('cycle_profit_later') or y.get('cycle_profit_min') or 0,
            fresh=y.get('new_profit_share_min'), floor=floor, gross='gross profit' in text, most=y.get('max_payouts'), total=y.get('total_cap'), fee=y.get('processing_fee') or 0,
            live=f.get('daily_profit_to_live'), dayCap=f.get('daily_profit_cap'), endGross=f.get('ends_at_gross_profit'))
    return out

def tidy(n, firm):
    """Without the firm, the size and the choices the app offers itself."""
    if firm == 'Alpha Futures': n = n.replace(' (OPS 003)', '').replace(' without daily limit', ', no daily limit').replace(' without funded consistency rule', ', no payout consistency')
    if firm == 'Lucid Trading':
        for a, b in {', evaluation intraday, funded intraday': ', intraday', ', evaluation eod, funded intraday': ', end of day then intraday', ', evaluation eod, funded eod': ', end of day', ', no daily loss limit': ', no daily limit', ', daily loss limit': ', daily limit'}.items(): n = n.replace(a, b)
    if 'Challenge' in n: return 'Starter Challenge' if 'Starter' in n else 'Challenge'
    for x in (r'\(.*?drop.*?\)', r',? ?(standard|consistency) payouts', r',? ?(Standard|No activation( fee)?) price', r',? ?no activation( fee)?', r'\b\d+K\b', r'^Topstep Labs|^Lucid(?=Pro|Flex|Daily|Direct)|^Topstep'): n = re.sub(x, '', n, flags=re.I if 'price' in x else 0)
    n = re.sub(r'\s+,', ',', re.sub(r'\s{2,}', ' ', n)).strip(' ,').replace(' without daily loss limit', ', no daily limit').replace(' with daily loss limit', ', daily limit').replace(', with daily loss limit', ', daily limit').replace(',,', ',')
    return n

DRAW = {'intraday-intraday': 'intraday', 'eod-intraday': 'end of day, funded intraday', 'eod-eod': 'end of day'}
def choices(p, firm, name):
    """Lucid's and Vest's checkouts: one account type with switches. What each of our plans has switched on, by the name of the switch."""
    if firm == 'Vest': return dict(family=name, opts=p['options'])
    if firm != 'Lucid Trading' or not p['steps']: return {}
    o = {}; draw = next((v for k, v in DRAW.items() if f'-{k}-' in p['id']), None); cons = p['steps'][0].get('consistency')
    if draw: o['Drawdown'] = draw
    o["Firm's daily limit"] = 'off' if '-no-dll' in p['id'] else 'on'
    if cons: o['Consistency'] = f'{round(cons * 100)}%'
    return dict(family=name.split(',')[0], opts=o)

PLAIN = {' (news_limit)': '', '; locks_at is therefore null': ', so it keeps trailing here', ' (cycle_profit_first, then cycle_profit_later)': ', less after the first one', 'Last entry of cap_list applies': 'The last payout limit applies',
         'Set to true as the strict reading.': 'Counted here as a breach, the strict reading.', 'the product catalogue inside the source of the firm\'s public home page': 'the firm\'s own product list on its home page', 'catalogue': 'product list'}
def plain(n):
    for a, b in PLAIN.items(): n = n.replace(a, b)
    return n

def corrected(p):
    """MFFU Pro: ten micros for each mini once funded too. Its guide and sales page print "3 mini / 3 micro", which is read as a misprint."""
    if not p['id'].startswith('mffu-pro-'): return p
    n = p['max_contracts']['nq']; same = dict(nq=n, mnq=10 * n)
    return p | dict(max_contracts=same, funded=p['funded'] | dict(max_contracts=same), flags=[f for f in p['flags'] if 'micros' not in f] + [f'Funded limit of {n} NQ or {10 * n} MNQ is an assumption. The MFFU guide prints {n} micros; ask its support before trading micros there.'])

# Firms whose help pages block the check: a part of the rules is only known from search results. Said on every plan.
EXTRACTS = {'Take Profit Trader'}
def notes_of(p, firm, est):
    n = p.get('notes'); n = [n] if isinstance(n, str) else list(n or [])
    if firm in EXTRACTS:
        seen = (p.get('evidence') or {}).get('search_extract') or []
        n = [f'Prices, days, drawdown types, buffer, daily limits and the news rule checked with screenshots of its own pages. Please still check at the firm, only known from search results of its help pages: {", ".join(seen)}.'] + n + [f for f in p.get('flags') or [] if 'search_extract' not in f and 'search extracts' not in f and "'hard'" not in f and 'commission page' not in f]
        if (p['funded']['payout'].get('small_withdrawal_fee')): n.append('Payouts of $250 or less cost $50, so here money is only taken out above that.')
    else: n += p.get('flags') or []
    if firm == 'Lucid Trading' and any((x or {}).get('later') for x in (p.get('daily_loss'), p['funded'].get('daily_loss'))): n.append('Once the floor has stopped, Lucid lets the daily limit grow to 60% of the best profit. Here it stays at its first amount, which is a little stricter.')
    if firm == 'Alpha Futures': n = ['Bots are not allowed at this firm. Signals are, when every trade is placed and managed by hand. Not allowed either: many trades under 2 minutes and 10 ticks, 100 trades a day, and the daily limit used as the stop.'] + n
    return [re.sub(r' \(https?://[^)]*\)', '', plain(x)) for x in n] + ([f'Commission: {est}'] if est else [])
# How long an account may go without a trade: (evaluation, funded). Read from the firms' own pages, except Take Profit Trader's.
def idle_of(p, firm):
    d = lambda n, unit='days': dict(max=n, unit=unit)
    if firm == 'Topstep': return (None if '-combine-' in p['id'] else d(30), d(30))
    if firm == 'Lucid Trading': return d(30), d(30)
    if firm == 'MyFundedFutures': return d(7), d(7)
    if firm == 'FundedNext Futures': return (d(7),) * 2 if '-direct-' in p['id'] else (d(30),) * 2
    if firm == 'FTMO Futures': return None, d(30)
    if firm == 'Alpha Futures': return (d(10, 'tradingDays'),) * 2
    if firm == 'Take Profit Trader': return None, d(1, 'months')
    return None, None
def idle_text(p, firm):
    a, b = idle_of(p, firm); say = lambda x: 'no rule found' if not x else f"at least one trade every calendar {x['unit'][:-1]}" if x['unit'] in ('weeks', 'months') else f"closed after more than {x['max']} {'trading' if x['unit'] == 'tradingDays' else 'calendar'} days without a trade"
    if not a and not b: return 'No rule found on its pages. Please check with the firm'
    text = say(b).capitalize() if a == b or not p['steps'] else f'Evaluation: {say(a)}. Funded: {say(b)}'
    return text + {'Topstep': '. A monthly evaluation stays open while it is paid' if '-combine-' in p['id'] else '', 'FundedNext Futures': '. Paused from 22 December 2026 to 4 January 2027, which is not counted here', 'FTMO Futures': '. The firm may close it, counted here as closed', 'MyFundedFutures': '. The firm can close it, counted here as closed', 'Take Profit Trader': '. Only read on other websites: the newer ones say a month, older ones a week. Please check with the firm', 'Alpha Futures': '. Holidays count as trading days here'}.get(firm, '')
# The releases each firm names. Lucid and Alpha only say high-impact US news: every kind in news/events.json.
FED, DATA = ['fomc', 'presser', 'minutes'], ['jobs', 'cpi']; ALL = FED + DATA + ['ppi', 'gdp', 'pce', 'retail', 'ism_mfg', 'ism_serv', 'jolts', 'confidence']
def news_rule(p, firm):
    """(evaluation, funded): minutes on both sides, which releases, and the most micros for a new trade. No number of micros: no position at all."""
    flat = lambda m, kinds: dict(min=m, kinds=kinds, cap=None)
    if firm == 'Topstep':
        c = p.get('news_limit'); kinds = ['cpi', 'ppi', 'jobs', 'fomc', 'presser']; late = [x['mnq'] for x in (p.get('funded') or {}).get('news_limit') or []]
        return (dict(min=5, kinds=kinds, cap=c['mnq']), dict(min=5, kinds=kinds, cap=late or [c['mnq']])) if c else (None, None)
    if firm == 'Lucid Trading': return None, flat(1, ALL) if 'news_hard_breach' in (p.get('funded') or {}) else None
    if firm == 'MyFundedFutures': return None, flat(2, FED + DATA) if (p.get('funded') or {}).get('news') else None
    if firm == 'TradeDay': return (flat(2, ['fomc', 'minutes'] + DATA),) * 2
    if firm == 'Alpha Futures': return None, flat(2, ALL) if re.match('alpha-(zero|standard|.*direct)', p['id']) else None
    if firm == 'Take Profit Trader': return None, flat(1, ['fomc'] + DATA)
    return None, None
def news_of(F, p):
    """The news rule of this plan only. The firm's own text lists all of its plans."""
    if F['firm'] == 'Lucid Trading': return 'allowed' if re.match('lucid-(pro|flex|direct)', p['id']) else F['news']
    if F['firm'] == 'Alpha Futures':
        if 'direct' in p['id']: return 'no order may fill from 2 minutes before to 2 minutes after high-impact news'
        return 'Evaluation: allowed. Funded: no order may fill from 2 minutes before to 2 minutes after high-impact news' if re.match('alpha-(zero|standard)', p['id']) else 'allowed'
    if F['firm'] == 'MyFundedFutures':
        late = (p.get('funded') or {}).get('news'); return f'Evaluation: allowed. Funded: {late[0].lower()}{late[1:]}' if late else 'allowed'
    return plain(F.get('news') or '')

def load():
    out = {}
    for file in ('topstep', 'lucid_mffu', 'popular_b', 'alpha', 'tpt', 'vest'):
        for F in json.loads((HERE / f'{file}.json').read_text('utf8'))['firms']:
            if F['firm'] in OUT: continue
            firm = F['firm']; fq, fm, est = (0, 0, None) if F.get('taker') else FEES.get(firm, (3.78, 1.22, 'commission not published')); short = SHORT.get(firm, firm)
            for p in map(corrected, F['plans']):
                if not (p.get('ready') or p.get('rules_ready') or firm in EXTRACTS and p.get('complete')) or p['id'] in CLASH.get(firm, ()): continue
                o = p.get('options') if isinstance(p.get('options'), dict) else {}; two = 'payout_path' in o; key = ('n' if o.get('price_path') == 'noactivation' else 's') + ('c' if o.get('payout_path') == 'consistency' else 's')
                ident = re.sub(r'-(standard|consistency)$', '', p['id']) if two else p['id']; ident = re.sub(r'-(std|noact)(?=-|$)', '', ident) if 'price_path' in o else ident
                size = p['size'] or 0; name = tidy(p['plan'], firm); r = rules(p); r['idle'], late = idle_of(p, firm); r['news'], soon = news_rule(p, firm)
                if not p['steps']: r['idle'], r['news'] = late, soon
                if r['funded']: r['funded'] |= dict(idle=late, news=soon)
                if ident in out: out[ident]['rules'][key] = r; continue
                goal = sum(s['target'] for s in p['steps']); inst = not p['steps']; lab = f"${size // 1000}K" if size >= 1000 else f"${p['steps'][0]['target']:,}" if p['steps'] else ''
                lock = r['loss']
                out[ident] = dict(id=ident, firm=short, plan=name, size=lab, name=f'{short} {name} {lab}'.strip() + (', target {Target}, loss {Max loss}, you keep {You keep}'.format(**o) if firm == 'Vest' else ''), cap=size or 50000, nq=r['nq'], mnq=r['mnq'], flat=F.get('flat_by'), k=r['loss']['amount'] / 2000,
                    goal=round(r['price'] / r['funded']['split'], 2) if inst else goal, loss=lock['amount'], cons=p['steps'][0].get('consistency') if p['steps'] else None, split=(r['funded'] or {}).get('split', 1), fee=r['price'] if inst else None,
                    instant=inst, rounds=max(1, len(p['steps'])), comm=None if F.get('taker') else [fq, fm], lev=F.get('lev'), wlev=F.get('wlev'), taker=F.get('taker'), priced=r['price'] is not None, news=news_of(F, p), idle=idle_text(p, firm), notes=notes_of(p, firm, est), **choices(p, firm, name), sources=sorted({u for v in (p.get('sources') or {}).values() for u in (v if isinstance(v, list) else [v])}), rules={key: r})
    return [{k: v for k, v in p.items() if v is not None} for p in out.values()]
if __name__ == '__main__':
    for p in load(): print(p['id'], '|', p['name'], '|', p['goal'], p['loss'], p['nq'], p['mnq'], list(p['rules']), p['priced'], [(r['funded'] or {}).get('floor') for r in p['rules'].values()][:1])
