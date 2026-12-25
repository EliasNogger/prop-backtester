// Works out the plans of the plan finder one after the other, away from the page.
import type { Plan } from './app'
import { loadFiles, scan, type Files, type Job } from './finder-core'

const files = new Map<string, Promise<Files>>()
self.onmessage = async ({ data: { plan, micro, job } }: MessageEvent<{ plan: Plan; micro: boolean; job: Job }>) => {
  try {
    if (!files.has(job.s)) files.set(job.s, loadFiles(job.s))
    postMessage({ id: plan.id, data: scan(await files.get(job.s)!, plan, micro, job) })
  } catch (e) {
    postMessage({ id: plan.id, error: e instanceof Error ? e.message : String(e) })
  }
}
