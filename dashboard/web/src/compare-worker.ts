// Works out strategies for the Compare page one after the other, away from the page.
import type { Plan } from './app'
import { compareOne, MARKET, marketDays, type Ask } from './compare-core'
import { loadFiles } from './finder-core'

let market: Promise<string[]> | null = null
const days = () =>
  (market ??= fetch(`/old/design/${MARKET}`).then(async (r) => {
    if (!r.ok) throw new Error(`The file design/${MARKET} is missing.`)
    return marketDays(await r.text())
  }))
self.onmessage = async ({ data: { plan, job } }: MessageEvent<{ plan: Plan; job: Ask }>) => {
  try {
    postMessage({ id: job.s, data: compareOne(await loadFiles(job.s), await days(), plan, job) })
  } catch (e) {
    postMessage({ id: job.s, error: e instanceof Error ? e.message : String(e) })
  }
}
