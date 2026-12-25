// The job that works out what usually came next for a funded account.
import type { Plan, Settings } from '../app'
import { nowOf, type Stand } from '../my-funded'
import type { Job } from './my-data'
import type { FundedChances } from './my-funded.worker'

export type { FundedChances }
export const fundedJob = (plan: Plan, set: Settings, st: Stand): Job<FundedChances> => ({
  key: JSON.stringify(['funded', set.s, set.plan, set.per, set.sz, set.stop, set.keep, set.news, set.pay, set.fee, nowOf(st)]),
  run: () => new Promise((ok, bad) => {
    const w = new Worker(new URL('./my-funded.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = ({ data }: MessageEvent<FundedChances | { error: string }>) => { w.terminate(); if ('error' in data) bad(new Error(data.error)); else ok(data) }
    w.onerror = (e) => { e.preventDefault(); w.terminate(); bad(new Error(e.message || 'The calculation stopped.')) }
    w.postMessage({ plan, set, st })
  }),
})
