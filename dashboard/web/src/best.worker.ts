// Searches one strategy after the other on a prop plan, away from the page.
import type { Plan, StrategyInfo } from './app'
import { scanOne, type Ask, type How } from './best-core'
import { loadFiles, type Files } from './finder-core'

export type Order = { info: StrategyInfo; plan: Plan; ask: Pick<Ask, 'slip' | 'keep' | 'deal' | 'news' | 'years'>; how: How }
const files = new Map<string, Promise<Files>>()
self.onmessage = async ({ data: { info, plan, ask, how } }: MessageEvent<Order>) => {
  try {
    if (!files.has(info.id)) files.set(info.id, loadFiles(info.id))
    postMessage({ id: info.id, data: scanOne(await files.get(info.id)!, info, plan, ask, how) })
  } catch (e) {
    postMessage({ id: info.id, error: e instanceof Error ? e.message : String(e) })
  }
}
