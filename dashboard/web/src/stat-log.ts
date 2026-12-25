// The trades of the $100,000 account as objects, and the small sums the Statistics and Trades pages share.
import { usd as dollars, type Backtest } from './app'
import { niceTicks } from './transform'

export type LogTrade = {
  n: number; d: string; xd: string; et: string; xt: string; s: number; ep: number; xp: number; q: number; pnl: number; before: number
  why: string; est: number; loss: number | null
  /** Minutes held, best and worst open result in dollars, and the entry as minutes after midnight (evening trades are negative). */
  held: number; best: number | null; worst: number | null; at: number
}
/** Minutes after midnight, New York. The trading day starts at 18:00 the evening before. */
export const minutes = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5)) - (h >= '18:00' ? 1440 : 0)
export const clock = (m: number) => { const v = (m + 1440) % 1440; return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}` }

/** `up`: dollars per point of one micro. The open results are null when the log does not have them. */
export function logTrades({ cols, rows }: Backtest['log'], up: number, facts: { hasMae: boolean; hasMfe: boolean }): LogTrade[] {
  const c = Object.fromEntries(cols.map((k, i) => [k, i])), w = c.w
  return rows.map((r) => {
    const v = (k: string) => r[c[k]] as number, t = (k: string) => (r[c[k]] ?? '') as string, days = Math.round((Date.parse(t('xd')) - Date.parse(t('d'))) / 864e5)
    return {
      n: v('n'), d: t('d'), xd: t('xd'), et: t('et'), xt: t('xt'), s: v('s'), ep: v('ep'), xp: v('xp'), q: v('q') * (w === undefined ? 1 : (r[w] as number)), pnl: v('pnl'), before: v('before'),
      why: t('why') || 'not in the log', est: v('est'), loss: r[c.loss] as number | null,
      held: minutes(t('xt')) - minutes(t('et')) + days * 1440, at: minutes(t('et')),
      best: facts.hasMfe && r[c.mfe] != null ? v('mfe') * v('q') * up : null, worst: facts.hasMae && r[c.low] != null ? v('low') * v('q') * up : null,
    }
  })
}

/** Whole dollars; a few cents of loss are $0, not −$0. */
export const usd = (v: number | null | undefined, sign = false) => dollars(v == null ? v : Math.round(v) || 0, sign)
export const sum = (a: readonly number[]) => a.reduce((s, v) => s + v, 0)
export const avg = (a: readonly number[]) => (a.length ? sum(a) / a.length : null)
export const middle = (a: readonly number[]) => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : null)
export type Totals = { n: number; won: number; net: number; mean: number; pf: number | null }
export function totals(a: readonly number[]): Totals {
  const up = sum(a.filter((v) => v > 0)), down = -sum(a.filter((v) => v <= 0))
  return { n: a.length, won: a.filter((v) => v > 0).length / a.length, net: up - down, mean: (up - down) / a.length, pf: down ? up / down : null }
}
export const span = (m: number | null) => (m === null ? '—' : m < 1 ? 'under 1 min' : m < 60 ? `${Math.round(m)} min` : m < 1440 ? `${(m / 60).toFixed(1)} h` : `${(m / 1440).toFixed(1)} days`)
export const num = (v: number | null | undefined, d = 2) => (v == null || !Number.isFinite(v) ? '—' : `${v < 0 && Number(v.toFixed(d)) !== 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`)
/** Numbers and percentages on an axis: no more digits than they need. */
export const plain = (v: number) => `${v < 0 ? '−' : ''}${Number(Math.abs(v).toFixed(2))}`
export const plainPc = (v: number) => `${plain(v * 100)}%`
export const count = (v: number) => v.toLocaleString('en-US')

export function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })), a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
export type Tick = { v: number; label: string }
/** Axis ends that leave out the few most extreme values, with round ticks. */
export const reach = (a: number[], share = 0.997) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * share))] || 1 }
export const ticks = (lo: number, hi: number, label: (v: number) => string, n = 5): Tick[] => niceTicks(lo, hi, n).map((v) => ({ v, label: label(v) }))
