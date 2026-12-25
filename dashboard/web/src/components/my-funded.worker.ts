// Runs every start day of a funded account away from the page.
import type { Plan, Settings } from '../app'
import { calcSet } from '../calc'
import { loadFiles, openCalc } from '../finder-core'
import { RUN, type Ahead, type Stand, nowOf } from '../my-funded'

export type FundedChances = { few: true } | { few: false; from: Ahead; flip: number }

self.onmessage = async ({ data: { plan, set, st } }: MessageEvent<{ plan: Plan; set: Settings; st: Stand }>) => {
  try {
    const files = await loadFiles(set.s), ask = openCalc(files, set.s, plan, { s: set.s, per: [], slip: set.slip, keep: set.keep, deal: set.deal, news: set.news, cut: '0' })
    // The take-a-payout-whenever-allowed choice, as the other pages use it.
    const s = JSON.stringify({ ...calcSet(set), when: 'a', cut: '0' }), now = JSON.stringify(nowOf(st)), run = (ne: number) => ask(`(${RUN})(${s},${now},${ne})`) as Ahead | null
    const from = run(0)
    postMessage(from ? { few: false, from, flip: run(1)?.paid ?? NaN } : { few: true })
  } catch (e) {
    postMessage({ error: e instanceof Error ? e.message : String(e) })
  }
}
