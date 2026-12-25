// The settings of a found choice in words.
import { cutFor, cutText, sizeName, type Plan, type StrategyInfo } from '../app'
import { priceText, twoPays } from '../all-data'
import type { Found } from '../best-core'
import { rulesOf } from '../prop'
import { cash } from '../prop-terms'

/** "6 MNQ, own daily limit $1,000, winners cut at $1,650, standard payouts". plan: as planFor gives it. */
export function words(x: Found, plan: Plan, info: StrategyInfo): string {
  const c = x.choice, $ = cash(plan), keys = Object.keys(plan.rules ?? {})
  const fee = plan.rules ? (new Set(keys.map((k) => k[0])).size > 1 ? priceText(rulesOf(plan, c.pay, c.fee)!) : '') : plan.inst ? '' : c.fee === 's' ? '$49 a month' : '$95 a month'
  return [
    sizeName(c.sz, info.inst.micro, info.inst.code),
    c.stop !== '0' && `own daily limit ${$(Number(c.stop))}`,
    c.cut === '1' && !cutFor(plan, info).why && `winners cut at ${cutText(cutFor(plan, info).levels)}`,
    twoPays(plan) && `${c.pay === 'c' ? 'consistency' : 'standard'} payouts`,
    fee,
  ].filter(Boolean).join(', ')
}
