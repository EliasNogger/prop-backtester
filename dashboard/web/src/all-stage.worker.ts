// Runs stage plans away from the page. Topstep 50K and Vest: the project's own calculations (design/stages.js), the way design/build_plans.js runs them.
// Every other plan: stage-rules.ts.
import type { Ask, Check, Opts, Run, StagePlan } from './all-stage'
import type { Plan } from './app'
import { loadFiles, type Files } from './finder-core'
import { openStages } from './stage-rules'

type Old = {
  stageRun: (P: StagePlan, a: string, b: string, flip?: boolean) => Promise<Run & { E?: unknown; A?: unknown; D?: unknown }>
  stageCheck: (P: StagePlan, a: string, b: string, others: string[][], tick: (n: number) => Promise<void>) => Promise<Check>
  STARTPLAN: StagePlan; VSTART: StagePlan
}
const send = (m: unknown) => (self as unknown as Worker).postMessage(m)
const get = (f: string) => fetch(`/old/design/${f}`)
const text = async (f: string) => {
  const r = await get(f)
  if (!r.ok) throw new Error(`The file design/${f} is missing.`)
  return r.text()
}
const loaded = new Map<boolean, Promise<Old>>()
const load = (vest: boolean) => {
  if (!loaded.has(vest)) {
    const p = Promise.all(['strategies/list.js', 'markets/nq.js', 'funded.js', 'stages.js'].map(text)).then(([list, market, funded, stages]) =>
      new Function('fetch', 'location', `${list}\n${market}\nvar TR=[],CODE='NQ';\n${funded}\n${stages}\nreturn{stageRun,stageCheck,STARTPLAN,VSTART}`)(get, { search: `?plan=${vest ? 'vest50000' : 'ts50'}` }) as Old)
    loaded.set(vest, p)
    p.catch(() => loaded.delete(vest))
  }
  return loaded.get(vest)!
}

let days: Promise<string[]> | null = null
const market = () => (days ??= text('markets/nq.js').then((t) => new Function(`${t}\nreturn MARKET.map(m=>m[0])`)() as string[]))
const files = new Map<string, Files>()
const desks = new Map<string, ReturnType<typeof openStages>>()
/** The rules of one plan with these strategies' logs loaded. */
async function desk(plan: Plan, opts: Opts, ids: string[]) {
  await Promise.all(ids.filter((id) => !files.has(id)).map(async (id) => files.set(id, await loadFiles(id))))
  const key = `${plan.id}|${opts.keep}${opts.deal}${opts.news}`
  let d = desks.get(key)
  if (!d) {
    // Only the last plan is kept: every strategy has its own copy of the calculations.
    desks.clear()
    desks.set(key, (d = openStages(plan, opts, (id) => files.get(id)!, await market())))
  }
  return d
}
const old = (plan: Plan) => plan.id === 'ts50' || !!plan.inst

let check = 0
const step = (id: number) => async (done: number) => {
  send({ id, done })
  await new Promise((go) => setTimeout(go, 0))
  if (check !== id) throw new Error('stopped')
}
self.onmessage = async ({ data }: MessageEvent<Ask & { id: number }>) => {
  const { id } = data
  try {
    if (data.kind === 'base') {
      const o = await load(data.vest)
      return send({ id, data: data.vest ? o.VSTART : o.STARTPLAN })
    }
    if (data.kind === 'search') {
      const d = await desk(data.plan, data.opts, data.strategies.map((s) => s.id)), tick = (done: number) => send({ id, done })
      const found = d.search(data.slip, data.w, data.win, data.strategies, tick)
      return send({ id, data: await d.judge(found, data.slip, data.w, data.win, tick) })
    }
    if (data.kind === 'check') check = id
    if (old(data.plan)) {
      const o = await load(!!data.P.v)
      if (data.kind === 'run') {
        const { E: _e, A: _a, D: _d, ...r } = await o.stageRun(data.P, data.a, data.b, data.flip)
        return send({ id, data: r })
      }
      return send({ id, data: await o.stageCheck(data.P, data.a, data.b, data.others, step(id)) })
    }
    const d = await desk(data.plan, data.opts, data.P.st.map((s) => s.id))
    send({ id, data: data.kind === 'run' ? d.run(data.P, data.a, data.b, data.flip) : await d.check(data.P, data.a, data.b, data.others, step(id)) })
  } catch (e) {
    send({ id, error: e instanceof Error ? e.message : String(e) })
  }
}
