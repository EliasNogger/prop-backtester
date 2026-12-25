// Numbers as text. What is missing or not finite becomes a dash; a minus is a real minus sign, and nothing that rounds to zero gets one.
type Maybe = number | null | undefined
export const DASH = '—'
const show = (v: Maybe, write: (v: number) => string) => (v == null || !Number.isFinite(v) ? DASH : write(v))
const sign = (v: number, body: (size: string) => string, digits: number, plus = '') => {
  const size = Math.abs(v).toFixed(digits), zero = !/[1-9]/.test(size)
  return (zero ? '' : v < 0 ? '−' : plus) + body(size)
}

export const fmtNum = (v: Maybe, digits = 2) => show(v, (x) => sign(x, (s) => s, digits))
export const fmtPct = (v: Maybe, digits = 1) => show(v, (x) => sign(x * 100, (s) => s + '%', digits))
/** With a plus in front of a gain. */
export const fmtSignedPct = (v: Maybe, digits = 1) => show(v, (x) => sign(x * 100, (s) => s + '%', digits, '+'))
/** A setting: no zeros behind it. 0.125 is 12.5%. */
export const fmtRate = (v: Maybe) => show(v, (x) => sign(x * 100, (s) => `${+s}%`, 2))
export const fmtMultiple = (v: Maybe, digits = 2) => show(v, (x) => sign(x, (s) => s + '×', digits))
export const fmtInt = (v: Maybe) => show(v, (x) => sign(x, (s) => Number(s).toLocaleString('en-US'), 0))
/** Whole dollars, or short for an axis: $123.5K. */
export function fmtMoney(v: Maybe, compact = false) {
  return show(v, (x) => {
    const text = new Intl.NumberFormat('en-US', compact ? { notation: 'compact', maximumFractionDigits: 1 } : { maximumFractionDigits: 0 }).format(Math.abs(x))
    return (x < 0 && text !== '0' ? '−$' : '$') + text
  })
}

export const fmtDayCount = (n: number) => (n === 1 ? '1 day' : `${n} days`)
export const fmtDays = (v: Maybe, digits = 1) => show(v, (x) => sign(x, (s) => s + ' d', digits))
export const fmtPerYear = (v: Maybe) => show(v, (x) => fmtPct(x, 2) + '/yr')
export const fmtTurnover = (v: Maybe) => show(v, (x) => fmtMultiple(x, 1) + '/yr')
export const fmtMs = (v: Maybe) => show(v, (x) => (x >= 1000 ? `${(x / 1000).toFixed(2)} s` : `${x.toFixed(0)} ms`))
export const fmtTicks = (v: Maybe) => show(v, (x) => `${+x.toFixed(1)} ${x === 1 ? 'tick' : 'ticks'}`)
