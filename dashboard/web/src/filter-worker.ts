// The filter tester's prop numbers, one rule after the other, away from the page. A newer request drops the rest of an older one.
import type { Plan } from './app'
import { market, propOf, type AtEntry, type Features, type Filter, type PropSet } from './filter-core'
import { loadFiles, type Files, type Job } from './finder-core'

export type Ask = { key: string; plan: Plan; job: Job; set: PropSet; rules: [string, Filter | null][]; features: Features; tags: Map<string, AtEntry> }
const files = new Map<string, Promise<Files>>()
let now = ''

self.onmessage = async ({ data: { key, plan, job, set, rules, features, tags } }: MessageEvent<Ask>) => {
  now = key
  try {
    const k = `${job.s}|${job.news}`
    if (!files.has(k)) files.set(k, loadFiles(job.s).catch((e) => { files.delete(k); throw e }))
    const got = await files.get(k)!, m = market(features)
    for (const [name, rule] of rules) {
      // Lets a newer request in between two rules.
      await new Promise((ok) => setTimeout(ok))
      if (now !== key) return
      postMessage({ key, name, prop: propOf(got, plan, job, set, rule, m, tags) })
    }
  } catch (e) {
    postMessage({ key, error: e instanceof Error ? e.message : String(e) })
  }
}
