// The choices of the Stage plan page, recounted for every researched plan from its rules and from the research files.
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import type { Plan, Settings, StrategyInfo } from './app'
import type { Compare } from './all-data'
import type { StagePlan } from './all-stage'
import { choices, context, contracts, dayStops, fitted, froms, mosts, noRobots, risks } from './components/stage-words'
import plans from './plans.test.json'

const all = plans as unknown as Plan[]
const info = (id: string, hasStop: boolean, micro: string) => ({ id, facts: { hasStop }, inst: { code: 'NQ', micro } }) as unknown as StrategyInfo
const S = [info('a', true, 'MNQ'), info('b', false, 'MNQ'), info('c', true, '')]
const of = (plan: Plan) => context(plan, { keep: '0', deal: '0', news: '1' } as Settings, S, {} as Compare, 'e', { st: [], from: plan.loss } as StagePlan)

it('offers only sizes and contract limits the plan allows, for every plan', () => {
  expect(all.length).toBeGreaterThan(150)
  for (const p of all) {
    const c = of(p)
    for (const id of ['a', 'c']) {
      const sizes = contracts(c, 'R100', id)
      expect(sizes.length > 0 || (id === 'c' && !p.nq), p.id).toBe(true)
      for (const z of sizes) expect(z[0] === 'N' ? Number(z.slice(1)) <= p.nq : id === 'a' && Number(z) <= p.mnq, `${p.id} ${id} ${z}`).toBe(true)
    }
    expect(contracts(c, 'N1', 'b')).toContain(fitted(c, 'R100', 'b'))
    expect(fitted(c, 'R100', 'b')[0]).not.toBe('R')
    for (const v of mosts(c, p.mnq)) {
      expect(v, p.id).toBeGreaterThan(0)
      expect(v).toBeLessThanOrEqual(Math.max(p.mnq, 10 * p.nq))
      const [n, unit] = c.most(v).split(' ')
      expect(unit === 'NQ' ? 10 * Number(n) : Number(n), `${p.id} ${v}`).toBe(v)
      expect(unit === 'NQ' ? Number(n) <= p.nq : v <= p.mnq, `${p.id} ${c.most(v)}`).toBe(true)
    }
    for (const sz of risks(c, 'N1')) expect(Number(sz.slice(1))).toBeLessThanOrEqual(p.loss)
    expect(Math.min(...froms(c, p.loss))).toBeGreaterThan(0)
  }
})

it('gives a $2,000 account the steps Topstep 50K always had', () => {
  const c = of(all.find((p) => p.loss === 2000 && !p.instant)!)
  expect(risks(c, 'R100').map((v) => Number(v.slice(1)))).toEqual([100, 150, 200, 250, 300, 400, 500, 600, 750, 1000, 1250, 1500, 2000])
  expect(dayStops(c, 0)).toEqual([0, 150, 200, 300, 500, 750, 1000, 1250, 1500, 1650, 2000, 3000])
})

it('asks for a payout or fee choice only where the rules hold more than one', () => {
  for (const p of all) {
    const keys = Object.keys(p.rules!), rules = Object.values(p.rules!), got = choices(of(p))
    const count = (i: number) => new Set(keys.map((k) => k[i])).size
    expect(got.find((x) => x.key === 'fee')?.options.length ?? 1, p.id).toBe(count(0))
    expect(got.find((x) => x.key === 'path')?.options.length ?? 1, p.id).toBe(count(1))
    expect(got.some((x) => x.key === 'when'), p.id).toBe(rules.some((r) => !!r.funded?.cap))
    expect(of(p).n, p.id).toBe(p.instant ? 2 : rules[0].funded ? 3 : 1)
  }
})

it('says "placed by hand" for exactly the firms whose pages ban robots', () => {
  const banned = new Set<string>()
  for (const f of ['topstep', 'lucid_mffu', 'popular_b', 'alpha', 'tpt'])
    for (const F of (JSON.parse(readFileSync(`../plans/${f}.json`, 'utf8')) as { firms: { firm: string; automation: { eval: boolean } }[] }).firms) if (!F.automation.eval) banned.add(F.firm)
  expect(banned.size).toBeGreaterThan(0)
  for (const p of all) expect(noRobots(p), p.id).toBe(banned.has(p.firm))
})
