// The way of an open trade, for plans whose loss floor rises with the best open profit: [best so far, lowest after it, best a limit order could surely have got after costs] in dollars, in the order it happened.
// Runs inside the calculation page, before cut-rules.js and plan-rules.js. t.way comes from dashboard/ways.py; without it only the trade's worst and best are known, and the worst is taken to come first.
function setWays(N) { for (const t of TR) t.way = N[t.n] }
var NOWAY = []
function wayOf(x) {
  // Kept with the trade, but a copy that was closed earlier or at another price works it out again.
  if (x.way && x.wp === x.p && x.wm === x.m && x.wn === x.t.mins) return x.way
  const t = x.t, k = x.q * UP
  x.wp = x.p; x.wm = x.m; x.wn = t.mins
  // Several trades open at once: the account's own way is not known.
  if (!t.way || JOINT) return (x.way = NOWAY)
  const off = x.dll || x.cut ? 0 : x.m - t.al * k, out = []
  for (const [h, l, min] of t.way) {
    const best = h * t.w * k, net = ((h - TICK) * t.w - costOf(t)) * k
    // Closed before big news, or as a winner: what came later did not happen.
    if (t.mins != null && min >= t.mins || x.cut && net >= x.p) break
    // Never below the worst the log gives: it knows the price the trade really had.
    const low = Math.max(x.m, l * t.w * k + off)
    // A daily limit closed the trade here, half a point for costs.
    if (x.dll && low <= x.p + k / 2) { out.push([best, x.p, net]); break }
    out.push([best, low, net])
  }
  return (x.way = out)
}
/** The best open result of a sized trade while it was open. */
function highOf(x) {
  if (x.cut) return x.p
  const v = wayOf(x), end = v[v.length - 1]
  return x.dll && end && end[1] === x.p ? Math.max(0, end[0]) : Math.max(0, x.p, (x.t.mfe ?? 0) * x.q * UP)
}
/** A sized trade for prop.ts: result, worst, best, then what "Cut winners" needs, then its way where it can matter. */
function tradeOf(x) {
  const r = [x.p, Math.min(x.m, x.p, 0), highOf(x)], v = PLAN.rules ? wayOf(x) : NOWAY
  if (CUT || v.length) r.push(CUT ? bestOpen(x) : null, CUT ? ownLow(x) : null)
  if (v.length) r.push(v)
  return r
}
