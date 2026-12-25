// Runs the versions of one strategy through one plan, away from the page, and sends what is ready every few hundred milliseconds.
import { risesInTrade, type Plan } from './app'
import { loadFiles } from './finder-core'
import { openRange, type RangeJob, type Result, type Versions } from './range-core'

self.onmessage = async ({ data: { plan, job } }: MessageEvent<{ plan: Plan; job: RangeJob }>) => {
  try {
    const [files, r] = await Promise.all([loadFiles(job.s), fetch(`/api/versions/${job.s}`)])
    if (r.status === 404) return postMessage({ missing: true })
    if (!r.ok) throw new Error('The versions of this strategy could not be read.')
    const v = (await r.json()) as Versions
    if (risesInTrade(plan)) { const q = await fetch(`/api/versions/${job.s}?dips=1`); if (q.ok) v.dips = (await q.json()) as number[] }
    const x = openRange(files, v, plan, job)
    // Late entries first, they are only a few.
    let rows: Result[] = [], t = Date.now(), done = 0
    for (const key of x.keys) {
      const one = x.one(key)
      if (one) rows.push(one)
      done++
      if (Date.now() - t > 300 || done === x.keys.length) { postMessage({ sz: x.sz, end: v.end, near: v.near, log: x.log, rows, done, total: x.keys.length }); rows = []; t = Date.now() }
    }
  } catch (e) {
    postMessage({ error: e instanceof Error ? e.message : String(e) })
  }
}
