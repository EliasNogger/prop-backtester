/** Whether the candles show what was asked for, both in the same unit. The ends snap to candles and weekends, so a few days of slack. */
export function arrived(got: { from: number; to: number } | null, a: number, b: number, day = 86400) {
  if (!got) return false
  const slack = Math.max(4 * day, (b - a) / 10)
  return got.from <= a + slack && got.to >= b - slack && got.to - got.from <= b - a + 2 * slack
}
