// The balance an evaluation needs as it goes: the target, raised by the consistency rule when one day is too big a part of the profit.
import type { Start } from './prop'
import type { Terms } from './prop-terms'

/** One round of an account. Days are places in `path`: 0 is the start, i the close of the account's i-th trading day. */
export type Stage = {
  /** The round starts after `from` and ends at `to`. */
  from: number; to: number
  goal: number; minDays: number; share: number | null
  /** The first day the plain target was there at the close, and the day the round was passed. */
  reached: number | null; passed: number | null
  /** What kept the round open after the target was first there. */
  held: 'consistency' | 'minimum' | 'both' | null
  /** The best day of the round and what it made. */
  best: { at: number; size: number } | null
}

/** `target[i]` is the balance needed after day i, as known at that close. It never falls within a round. `cap` is the account size. */
export function goalLine(start: Start, rounds: Terms['rounds'], cap: number): { target: number[]; stages: Stage[] } {
  const { path } = start, last = path.length - 1, eps = cap * 1e-9
  const ends = start.rounds ?? (start.end === 'pass' ? [last] : [])
  // The day a loss limit was hit holds the balance at that moment, not the day's result.
  const broke = start.why === 'floor' || start.why === 'daily' ? last : -1
  const target = [rounds[0].goal], stages: Stage[] = []
  for (let k = 0, from = 0; k < rounds.length && k <= ends.length; k++) {
    const { goal, minDays, share } = rounds[k], to = ends[k] ?? last
    let best: Stage['best'] = null, reached: number | null = null, need = goal, was = 0, slow = false, young = false
    for (let i = from + 1; i <= to; i++) {
      const gain = path[i] - was
      was = path[i]
      if (i !== broke) {
        if (gain > (best?.size ?? 0)) best = { at: i, size: gain }
        if (share && best) need = Math.max(goal, best.size / share)
        if (reached === null && path[i] >= goal - eps) reached = i
        if (reached !== null && (i < to || ends[k] === undefined) && path[i] >= goal - eps) {
          if (share && best && best.size > share * path[i] + eps) slow = true
          else if (i - from < minDays) young = true
        }
      }
      target[i] = need
    }
    stages.push({ from, to, goal, minDays, share, reached, passed: ends[k] ?? null, held: slow && young ? 'both' : slow ? 'consistency' : young ? 'minimum' : null, best })
    from = to
  }
  return { target, stages }
}
