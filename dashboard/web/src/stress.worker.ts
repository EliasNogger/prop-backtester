// Works through the tests of the Stress test page away from the page, one line at a time.
import type { Plan } from './app'
import { loadFiles } from './finder-core'
import { IDS, openStress, type Late, type StressJob } from './stress-core'

self.onmessage = async ({ data: { plan, job, settings } }: MessageEvent<{ plan: Plan; job: StressJob; settings: { per: string; slip: string } }>) => {
  try {
    const [files, r] = await Promise.all([loadFiles(job.s), fetch(`/api/late?s=${job.s}`)])
    if (!r.ok && r.status !== 404) throw new Error('The late exits of this strategy could not be read.')
    const one = openStress(files, plan, job, settings, r.ok ? ((await r.json()) as Late) : null)
    for (const id of IDS) {
      const row = one(id)
      if (id === 'base' && row.no) throw new Error('At this size almost no trade fits the account. Choose a larger size or risk.')
      postMessage({ row })
    }
    postMessage({ done: true })
  } catch (e) {
    postMessage({ error: e instanceof Error ? e.message : String(e) })
  }
}
