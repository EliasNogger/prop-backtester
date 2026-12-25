// FTMO Pro: reaching the daily loss limit ends the account, in the evaluation and once funded. Recounted by hand from the trades, and no search may suggest a risk above the own limit below it.
import { existsSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { openStages } from './stage-rules'
import type { Plan, StrategyInfo } from './app'
import { openOne } from './best-core'
import { filesOf, openCalc, scan, type Files } from './finder-core'
import { PLANNED, riskTop } from './own-limit'
import plans from './plans.test.json'

const D = '../../design/', all = plans as unknown as Plan[], pro = all.filter((p) => p.id.startsWith('ftmo-futures-pro'))
const files = (s: string) => {
  const out: Files = {}
  for (const f of [...filesOf(s), `strategies/${s}/stops.js`]) if (existsSync(D + f)) out[f] = readFileSync(D + f, 'utf8')
  out['ways.json'] = existsSync(`../cache/ways/${s}.json`) ? readFileSync(`../cache/ways/${s}.json`, 'utf8') : '{}'
  out['news.json'] = '{}'
  return out
}
const OPTS = { keep: '0' as const, deal: '0' as const, news: '0' as const }, info = (id: string) => ({ id, inst: { micro: 'MNQ' }, facts: {}, first: '2010-06-28', end: '2026-12-22' }) as unknown as StrategyInfo
type X = { p: number; m: number }

it('the evaluation ends at the daily limit, and an own limit below it prevents that', () => {
  for (const p of pro) for (const s of ['placeholder-b', 'placeholder-a']) {
    const r = Object.values(p.rules!)[0], day = r.daily!.amount, ask = openCalc(files(s), s, p, { s, per: [], slip: '0', cut: '0', ...OPTS })
    ask("inPer=d=>d>='2020-01-01'&&d<='2026-08-06'")
    let limits = 0
    for (const stop of [0, riskTop(p)]) {
      const set = `{per:'x',sz:'${p.mnq}',slip:'0',stop:'${stop}',rk:'0',fz:'same',when:'a',path:'s',fee:'s'}`
      const raw = ask(`daysOf({...${set},stop:'0'}).map(([d,x])=>[d,x.map(t=>({p:t.p,m:t.m}))])`) as [string, X[]][]
      const got = ask(`(D=>D.map((_,i)=>{const a=run(D,i);return[a.end,a.path.length-1]}))(daysOf(${set}))`) as [string, number][]
      const mine = raw.map((_, i): [string, number] => {
        let b = 0, floor = -r.loss.amount, best = 0
        for (let j = i; j < raw.length; j++) {
          const from = b
          for (const x of raw[j][1]) {
            let { p: v, m } = x
            const out = stop > 0 && b - from + Math.min(v, m) <= -stop + 1e-6
            if (out) v = m = -stop - (b - from)
            const low = b + Math.min(m, v)
            if (low <= floor + 1e-6) return ['fail', j - i + 1]
            if (low <= from - day + 1e-6) { limits++; return ['fail', j - i + 1] }
            b += v
            if (out) break
          }
          best = Math.max(best, b - from)
          floor = Math.min(0, Math.max(floor, b - r.loss.amount))
          if (b >= p.goal - 1e-6 && best <= 0.5 * b + 1e-6) return ['pass', j - i + 1]
        }
        return ['open', raw.length - i]
      })
      expect(got.map((x) => x.join()), `${p.id} ${s} ${stop}`).toEqual(mine.map((x) => x.join()))
      if (stop) expect(limits, 'with an own limit the daily limit is never reached').toBe(0)
      else { expect(limits).toBeGreaterThan(0); limits = 0 }
    }
  }
}, 60000)

it('a funded account ends at the daily limit too, and never with the own limit below it', () => {
  for (const p of pro) {
    const loose = { ...p, rules: Object.fromEntries(Object.entries(p.rules!).map(([k, r]) => [k, { ...r, funded: { ...r.funded!, daily: null } }])) } as Plan
    const ends = (plan: Plan, stop: number) => {
      const ask = openCalc(files('placeholder-b'), 'placeholder-b', plan, { s: 'placeholder-b', per: [], slip: '0', cut: '0', ...OPTS })
      ask("inPer=d=>d>='2020-01-01'&&d<='2026-08-06'")
      return ask(`(s=>{const D=points(s),L=PARTS.fundDays(D,s.sz,s,0);return D.map((_,i)=>funded(L,i,s).end)})({per:'x',sz:'${p.mnq}',slip:'0',stop:'${stop}',rk:'0',fz:'same',when:'a',path:'s',fee:'s'})`) as unknown[]
    }
    const hard = ends(p, 0), soft = ends(loose, 0)
    expect(hard.length).toBeGreaterThan(1000)
    expect(hard, p.id).not.toEqual(soft)
    // With the own limit in place the firm's is never reached, so it changes nothing.
    expect(ends(p, riskTop(p)), p.id).toEqual(ends(loose, riskTop(p)))
  }
}, 60000)

it('no search suggests a trade that risks more than the own limit', () => {
  const p = pro[0], top = riskTop(p), F = files('placeholder-b'), worth = (z: string) => (z[0] === 'N' ? 10 * Number(z.slice(1)) : Number(z))
  const ask = openCalc(F, 'placeholder-b', p, { s: 'placeholder-b', per: ['T'], slip: '0', cut: '0', ...OPTS }), planned = (ask(PLANNED) as (s: object) => number)({ per: 'T', slip: '0' })
  expect(planned).toBeGreaterThan(0)
  const rows = scan(F, p, true, { s: 'placeholder-b', per: ['T'], slip: '0', cut: '0', ...OPTS } as never).rows
  expect(rows.length).toBeGreaterThan(0)
  for (const r of rows) expect(worth(r.sz) === 1 || worth(r.sz) * planned <= top + 1e-6).toBe(true)
  const one = openOne(F, info('placeholder-b'), p, { plan: p, slip: '0', ...OPTS, strategies: [] })
  expect(new Set(one.choices.map((c) => c.stop))).toEqual(new Set(['750']))
  expect(one.sizes.length).toBeLessThan(17)
}, 60000)

it('Smart settings on Payouts and Stage plan stay under it too', async () => {
  const p = pro[0], top = riskTop(p), F = files('placeholder-b'), ask = openCalc(F, 'placeholder-b', p, { s: 'placeholder-b', per: [], slip: '0', cut: '0', ...OPTS })
  ask("inPer=d=>d>='2020-01-01'&&d<='2023-12-31'")
  const r = await (ask('search') as (per: string, slip: string) => Promise<{ out: { sz: number | string; fz: number | string; stop: string }[] }>)('x', '0')
  const risks = r.out.flatMap((o) => [o.sz, o.fz]).filter((z) => String(z)[0] === 'R').map((z) => Number(String(z).slice(1)))
  expect(Math.max(...risks)).toBeLessThanOrEqual(top)
  expect(new Set(r.out.map((o) => o.stop))).toEqual(new Set([String(top)]))
  const market = new Function(`${readFileSync(D + 'markets/nq.js', 'utf8')}\nreturn MARKET.map(m=>m[0])`)() as string[], w = { r: ['2024-01-01', '2026-08-06', ''], e: ['2020-01-01', '2023-12-31', ''], n: ['2023-01-01', '2026-08-06', ''], m: ['2020-01-01', '2022-12-31', ''], o: ['2010-06-28', '2019-12-31', ''], t: ['2010-06-28', '2026-08-06', ''] } as never
  const list = ['placeholder-b', 'placeholder-b', 'placeholder-c'].map((id) => ({ ...info(id), facts: { hasStop: true, prop: [], noClock: [] } }) as unknown as StrategyInfo)
  const found = openStages(p, OPTS, files, market).search(0, 'e', w, list, () => {}, 8000)
  expect(found.best.length).toBeGreaterThan(0)
  for (const b of found.best) for (const s of b.P.st) expect(Number(s.sz.slice(1)), JSON.stringify(b.P)).toBeLessThanOrEqual(top)
}, 120000)
