// Works out several accounts at once, away from the page.
import type { Plan } from './app'
import { against, group, MARKET, marketDays, openLine, type AccountsJob, type Line } from './accounts-core'
import { loadFiles } from './finder-core'

/** pick: the strategies of the accounts, the first one is that of the page. sz: its size; the others get the size with the same usual day, unless the page sends one. */
export type Ask = { plan: Plan; job: AccountsJob; pick: { s: string; sz?: string }[]; gap: number }
let market: Promise<string[]> | null = null
const days = () => (market ??= fetch(`/old/design/${MARKET}`).then(async (r) => { if (!r.ok) throw new Error(`The file design/${MARKET} is missing.`); return marketDays(await r.text()) }))
const opened = new Map<string, Promise<ReturnType<typeof openLine>>>(), lines = new Map<string, Line | null>()

self.onmessage = async ({ data: { plan, job, pick, gap } }: MessageEvent<Ask>) => {
  try {
    const key = JSON.stringify([plan.id, job]), M = await days()
    const open = (s: string) => { const k = key + s; if (!opened.has(k)) opened.set(k, loadFiles(s).then((f) => openLine(f, M, plan, s, job))); return opened.get(k)! }
    const X = await Promise.all(pick.map((p) => open(p.s))), main = X[0]
    // A risk size has no fixed number of contracts to match, so the others then take their usual size.
    const first = pick[0].sz ?? '', micros = first[0] === 'N' ? 10 * Number(first.slice(1)) : first[0] === 'R' ? null : Number(first), like = micros && main.usual ? { usual: main.usual, micros } : undefined
    const L = pick.map((p, i) => {
      const sz = p.sz ?? X[i].size(like), k = `${key}|${p.s}|${sz}`
      if (sz === null) return null
      if (!lines.has(k)) lines.set(k, X[i].line(sz))
      postMessage({ done: i + 1, total: pick.length })
      return lines.get(k)!
    })
    if (!L[0]) return postMessage({ data: null })
    const bad = pick.filter((_, i) => !L[i]).map((p) => p.s), ok = L.filter((l): l is Line => !!l), same = pick.map(() => L[0]!), T = X.map((x) => x.trades())
    const pairs = pick.flatMap((a, i) => pick.slice(0, i).flatMap((b, j) => (a.s === b.s ? [] : [{ a: b.s, b: a.s, ...against(T[j], T[i]) }])))
    const other = new Set(pick.map((p) => p.s)).size > 1 && !bad.length
    postMessage({ data: { sizes: L.map((l) => l?.sz ?? null), bad, one: group([L[0]], 0, ok), same: group(same, 0, ok), apart: group(same, gap, ok), other: other ? group(ok, 0) : null, pairs } })
  } catch (e) {
    postMessage({ error: e instanceof Error ? e.message : String(e) })
  }
}
